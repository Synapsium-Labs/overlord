import { it } from 'vitest';
import assert from 'node:assert/strict';
import { desktopModule } from './desktopFixture.js';

it('loads desktop helpers without launching the companion', () => {
  const platform = desktopModule('platform');
  assert.deepEqual(platform.size, { width: 360, height: 420 });
});

it('reports an absent desktop helper without guessing another path', () => {
  assert.throws(() => desktopModule('missing'), /Missing desktop module: missing/);
  assert.throws(() => desktopModule('../desktop/main'), /Missing desktop module/);
});
