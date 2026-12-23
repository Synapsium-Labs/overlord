const assert = require('node:assert/strict');
const { test } = require('node:test');
const { positionFor, inputShape, serverAddress } = require('./platform.cjs');

test('a removed monitor cannot strand the companion off screen', () => {
  const area = { x: -1600, y: 25, width: 1600, height: 875 };
  assert.deepEqual(positionFor(area), { x: -376, y: 464 });
  assert.deepEqual(positionFor(area, { x: 3200, y: -100 }), { x: -360, y: 25 });
  assert.deepEqual(positionFor(area, { x: -780.2, y: 98.9 }), { x: -780, y: 99 });
});

test('Linux keeps task and character targets bounded and rounds outwards', () => {
  const controls = { x: 224, y: 336, width: 124, height: 72 };
  assert.deepEqual(inputShape([controls]), [controls]);
  assert.deepEqual(inputShape([{ x: -1, y: 12.3, width: 370, height: 150 }, controls]), [
    { x: 0, y: 12, width: 360, height: 151 }, controls,
  ]);
  for (const invalid of [null, [null], [{}], [controls, controls, controls],
    [{ ...controls, width: Infinity }], [{ ...controls, x: 360 }]]) {
    assert.deepEqual(inputShape(invalid), []);
  }
});

test('only HTTPS and loopback HTTP servers are eligible for the desktop profile', () => {
  assert.equal(serverAddress('https://example.org/path').origin, 'https://example.org');
  assert.equal(serverAddress('http://localhost:7788').port, '7788');
  for (const bad of ['http://example.org', 'file:///path', 'https://user:pw@example.org', 'invalid']) {
    assert.throws(() => serverAddress(bad));
  }
});
