'use strict';

const identity = { appName: 'Overlord', bundleId: 'com.synapsiumlabs.overlord' };
const registration = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Overlord';

function windowsSetup(version, output, files) {
  // Compile the removal list into the uninstaller. Never recursively remove
  // an installation directory or trust a runtime file list as deletion input.
  const directories = new Set();
  const remove = files.map(file => {
    if (file.split('/').some(part => !/^[a-zA-Z0-9_. +()-]+$/.test(part) || /^\.{1,2}$/.test(part))) {
      throw new Error('Unsafe installer path: ' + file);
    }
    const parts = file.split('/');
    while (parts.pop() && parts.length) directories.add(parts.join('\\'));
    return 'Delete "$INSTDIR\\' + file.replaceAll('/', '\\') + '"';
  });
  for (const dir of [...directories].sort().reverse()) remove.push('RMDir "$INSTDIR\\' + dir + '"');
  return String.raw`Unicode true
Name "Overlord"
OutFile "${output}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Overlord"
Icon "Overlord.ico"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
!macro CheckClosed
  IfFileExists "$INSTDIR\Overlord.exe" 0 closed
  ClearErrors
  FileOpen $0 "$INSTDIR\Overlord.exe" a
  IfErrors running
  FileClose $0
  Goto closed
  running:
    MessageBox MB_OK|MB_ICONSTOP "Quit Overlord from the tray and try again." /SD IDOK
    Abort
  closed:
!macroend
Section
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Overlord"
  !insertmacro CheckClosed
  ReadRegStr $1 HKCU "${registration}" "InstallLocation"
  StrCmp $1 "$INSTDIR" install
  IfFileExists "$INSTDIR\*.*" conflict
  IfFileExists "$SMPROGRAMS\Overlord.lnk" conflict install
  conflict:
    MessageBox MB_OK|MB_ICONSTOP "Overlord files already exist. Move the existing copy before installing." /SD IDOK
    Abort
  install:
  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Overlord.lnk" "$INSTDIR\Overlord.exe"
  WriteRegStr HKCU "${registration}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${registration}" "DisplayName" "Overlord"
  WriteRegStr HKCU "${registration}" "DisplayVersion" "${version}"
  WriteRegStr HKCU "${registration}" "DisplayIcon" "$INSTDIR\Overlord.exe"
  WriteRegStr HKCU "${registration}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  IfErrors 0 +2
    Abort
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  StrCmp $INSTDIR "$LOCALAPPDATA\Programs\Overlord" +2
    Abort
  ReadRegStr $1 HKCU "${registration}" "InstallLocation"
  StrCmp $1 "$INSTDIR" +2
    Abort
  !insertmacro CheckClosed
  ${remove.join('\n  ')}
  Delete "$SMPROGRAMS\Overlord.lnk"
  DeleteRegKey HKCU "${registration}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
`;
}

function linuxPackages(version) {
  const checkClosed = `if [ -e /opt/overlord/Overlord ]; then
  for exe in /proc/[0-9]*/exe; do
    if [ "$exe" -ef /opt/overlord/Overlord ]; then
      echo 'Quit Overlord from the tray and try again.' >&2
      exit 1
    fi
  done
fi
`;
  return {
    preInstall: '#!/bin/sh\n' + checkClosed,
    desktopEntry: `[Desktop Entry]
Type=Application
Name=Overlord
Exec=/opt/overlord/Overlord
Icon=overlord
Terminal=false
Categories=Development;
`,
    debianControl: `Package: overlord-desktop
Version: ${version}
Architecture: amd64
Maintainer: Synapsium Labs <104622353+0bLoM@users.noreply.github.com>
Depends: libgtk-3-0t64 | libgtk-3-0, libnss3, libasound2t64 | libasound2, libxss1, libgbm1, libx11-xcb1, libdrm2, libxkbcommon0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0
Description: Overlord desktop companion
`,
    rpmSpec: `Name: overlord-desktop
Version: ${version}
Release: 1
Summary: Overlord desktop companion
License: AGPL-3.0-only
Requires: gtk3, nss, alsa-lib, libXScrnSaver, mesa-libgbm, libX11-xcb
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _build_id_links none
%description
Desktop client for an existing Overlord console.
%pre
${checkClosed}
%install
mkdir -p "%{buildroot}"
cp -a "%{_sourcedir}/payload/." "%{buildroot}/"
%files
/opt/overlord
/usr/share/applications/overlord.desktop
/usr/share/icons/hicolor/512x512/apps/overlord.png
`,
  };
}

// @promise OINS-1
function installationPlan({ platform, arch, version, files = [] }) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
      version.split('.').some(n => Number(n) > 65535)) throw new Error('Invalid desktop version: ' + version);
  const prefix = `Overlord-${version}-${platform}-${arch}-unsigned`;
  const base = { ...identity, version };
  if (platform === 'win32' && arch === 'x64') {
    const output = prefix + '-Setup.exe';
    return { ...base, outputs: [output], script: windowsSetup(version, output, files) };
  }
  if (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) {
    return { ...base, outputs: [prefix + '.dmg'], applicationsLink: { name: 'Applications', target: '/Applications' } };
  }
  if (platform === 'linux' && arch === 'x64') {
    return { ...base, outputs: [prefix + '.deb', prefix + '.rpm'], ...linuxPackages(version) };
  }
  throw new Error(`Unsupported installer target: ${platform}-${arch}`);
}

// Container sanity check only. Signing and OS trust checks belong to release validation.
function validateInstaller(name, bytes) {
  const starts = hex => bytes.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  if (bytes?.length > 512) {
    if (name.endsWith('.exe') && starts('4d5a') && bytes.toString('hex', bytes.readUInt32LE(60), bytes.readUInt32LE(60) + 4) === '50450000') return;
    if (name.endsWith('.deb') && starts('213c617263683e0a') && bytes.toString('ascii', 8, 21) === 'debian-binary') return;
    if (name.endsWith('.rpm') && starts('edabeedb')) return;
    if (name.endsWith('.dmg') && bytes.subarray(-512, -508).toString('ascii') === 'koly') return;
  }
  throw new Error('Missing or invalid installer: ' + name);
}

module.exports = { identity, installationPlan, validateInstaller };
