// Resolve only pure desktop helpers. Never import Electron entry points in a unit test.
// Eager imports expose broken dependencies during collection, even for expected failures.
const helpers = import.meta.glob('../../desktop/{platform,installation,guided-setup}.cjs', {
  eager: true,
  import: 'default',
});

export function desktopModule(name) {
  const key = `../../desktop/${name}.cjs`;
  if (!Object.hasOwn(helpers, key)) throw new Error(`Missing desktop module: ${name}`);
  return helpers[key];
}
