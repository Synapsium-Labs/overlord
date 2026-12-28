import { execFileSync } from 'node:child_process';
import { chmod, copyFile, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { installationPlan, validateInstaller } from './installation.cjs';

async function filesUnder(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries.filter(entry => entry.isFile()).map(entry =>
    relative(root, join(entry.parentPath, entry.name)).split(sep).join('/')).sort();
}

async function buildLinux(plan, bundle, icon, work, run) {
  const root = join(work, 'SOURCES', 'payload');
  const launcher = join(root, 'usr/share/applications/overlord.desktop');
  const artwork = join(root, 'usr/share/icons/hicolor/512x512/apps/overlord.png');
  await mkdir(dirname(launcher), { recursive: true });
  await mkdir(dirname(artwork), { recursive: true });
  await writeFile(launcher, plan.desktopEntry);
  await copyFile(icon, artwork);
  await cp(bundle, join(root, 'opt/overlord'), { recursive: true });
  // Electron Packager stages under a private temporary directory. After
  // ownership transfers to root, desktop users must still traverse the bundle.
  await chmod(join(root, 'opt/overlord'), 0o755);
  await chmod(join(root, 'opt/overlord/Overlord'), 0o755);
  await chmod(join(root, 'opt/overlord/chrome-sandbox'), 0o4755);

  // Build RPM before adding Debian-specific metadata to the staging tree.
  await writeFile(join(work, 'overlord.spec'), plan.rpmSpec);
  run('rpmbuild', ['-bb', '--define', '_topdir ' + work, 'overlord.spec']);
  const rpms = join(work, 'RPMS');
  const packages = (await filesUnder(rpms)).filter(name => name.endsWith('.rpm'));
  if (packages.length !== 1) throw new Error('Expected one desktop RPM');
  await copyFile(join(rpms, packages[0]), join(work, plan.outputs[1]));
  await mkdir(join(root, 'DEBIAN'));
  await writeFile(join(root, 'DEBIAN/control'), plan.debianControl);
  await writeFile(join(root, 'DEBIAN/preinst'), plan.preInstall, { mode: 0o755 });
  run('dpkg-deb', ['--build', '--root-owner-group', root, plan.outputs[0]]);
}

export async function buildInstallers({ bundle, out, icon, version }) {
  const { platform, arch } = process;
  const work = await mkdtemp(join(tmpdir(), 'overlord-pack-'));
  const run = (tool, args) => execFileSync(tool, args, { cwd: work, stdio: 'inherit' });
  try {
    const files = platform === 'win32' ? await filesUnder(bundle) : [];
    const plan = installationPlan({ platform, arch, version, files });
    if (platform === 'win32') {
      await copyFile(join(out, 'Overlord.ico'), join(work, 'Overlord.ico'));
      await cp(bundle, join(work, 'payload'), { recursive: true });
      await writeFile(join(work, 'setup.nsi'), plan.script);
      run('makensis', ['/V2', 'setup.nsi']);
    } else if (platform === 'darwin') {
      const image = join(work, 'image');
      await mkdir(image);
      run('ditto', [join(bundle, 'Overlord.app'), join(image, 'Overlord.app')]);
      await symlink(plan.applicationsLink.target, join(image, plan.applicationsLink.name));
      run('hdiutil', ['create', '-volname', 'Overlord', '-srcfolder', image, '-format', 'UDZO', plan.outputs[0]]);
      run('hdiutil', ['verify', plan.outputs[0]]);
    } else {
      await buildLinux(plan, bundle, icon, work, run);
    }
    for (const name of plan.outputs) validateInstaller(name, await readFile(join(work, name)));
    for (const name of plan.outputs) {
      await copyFile(join(work, name), join(out, name));
      console.log(join(out, name));
    }
  } catch (cause) {
    throw new Error(`Installer build failed for ${platform}-${arch} ${version}`, { cause });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
