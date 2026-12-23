import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packager } from '@electron/packager';

import { identity, installationPlan } from './installation.cjs';
import { buildInstallers } from './build-installers.mjs';

const dir = import.meta.dirname;
const native = process.argv.includes('--installers');
const version = native ? process.env.OVERLORD_DESKTOP_VERSION : undefined;
if (native) installationPlan({ platform: process.platform, arch: process.arch, version });
const out = path.join(dir, 'out', process.argv.includes('--portable') ? 'portable' : '');
const { platform, arch } = process;
if (!['win32', 'linux', 'darwin'].includes(platform)) throw new Error('Unsupported desktop OS');
await mkdir(out, { recursive: true });

// ICO and ICNS both accept PNG entries. Keep the console artwork intact.
// Prefer the launcher's own artwork. Keep builds without desktop assets on the PWA icon set.
const desktopIcon = path.join(dir, 'icons/caret-512.png');
const icon = existsSync(desktopIcon) ? 'icons/caret' : '../pwa/public/icons/icon';
const appIcon = path.join(dir, icon + '-512.png');
const png = await readFile(platform === 'win32' ? path.join(dir, icon + '-192.png') : appIcon);
async function bundleIcon() {
  const file = path.join(out, platform === 'win32' ? 'Overlord.ico' : 'Overlord.icns');
  if (platform === 'linux') return undefined;
  const header = Buffer.alloc(platform === 'win32' ? 22 : 16);
  if (platform === 'win32') {
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(1, 4);
    header[6] = header[7] = 192;
    header.writeUInt16LE(1, 10);
    header.writeUInt16LE(32, 12);
    header.writeUInt32LE(png.length, 14);
    header.writeUInt32LE(header.length, 18);
  } else {
    header.write('icns');
    header.writeUInt32BE(png.length + 16, 4);
    header.write('ic09', 8);
    header.writeUInt32BE(png.length + 8, 12);
  }
  await writeFile(file, Buffer.concat([header, png]));
  return file;
}

const files = new Set([
  '', '/main.cjs', '/preload.cjs', '/setup.cjs', '/setup.html', '/platform.cjs', '/package.json',
  '/guided-setup.cjs', '/setup-host.cjs', '/console-address.cjs', '/access-choice.cjs',
]);
const [bundle] = await packager({
  dir, out, name: identity.appName, platform, arch, overwrite: true,
  appBundleId: identity.bundleId, icon: await bundleIcon(), appVersion: version,
  afterCopy: native ? [async ({ buildPath }) => {
    const manifest = path.join(buildPath, 'package.json');
    const data = JSON.parse(await readFile(manifest, 'utf8'));
    await writeFile(manifest, JSON.stringify({ ...data, version }));
  }] : [],
  asar: true, prune: false, ignore: file => !files.has(file),
  extraResource: [path.join(dir, '../install.sh'), path.join(dir, '../LICENSE'), path.join(dir, 'README.md'), appIcon],
});
const archive = path.join(out, path.basename(bundle) + (platform === 'linux' ? '.tar.gz' : '.zip'));
if (platform === 'darwin') {
  execFileSync('ditto', ['-c', '-k', '--keepParent', path.join(bundle, 'Overlord.app'), archive]);
} else {
  // Git Bash's GNU tar treats a Windows drive letter as a remote host.
  // Use the OS-provided bsdtar, which also supports creating ZIP archives.
  const tar = platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, [platform === 'linux' ? '-czf' : '-acf', archive, '-C', out, path.basename(bundle)]);
}
console.log(archive);
if (native) await buildInstallers({ bundle, out, icon: appIcon, version });
