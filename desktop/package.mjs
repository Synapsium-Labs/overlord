import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packager } from '@electron/packager';

const dir = import.meta.dirname;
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

const files = new Set(['', '/main.cjs', '/preload.cjs', '/setup.cjs', '/setup.html', '/platform.cjs', '/package.json']);
const [bundle] = await packager({
  dir, out, name: 'Overlord', platform, arch, overwrite: true,
  appBundleId: 'com.synapsiumlabs.overlord', icon: await bundleIcon(),
  asar: true, prune: false, ignore: file => !files.has(file),
  extraResource: [path.join(dir, '../LICENSE'), path.join(dir, 'README.md'), appIcon],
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
