import { it } from 'vitest';
import { EventEmitter } from 'node:events';
import platform from '../../desktop/platform.cjs';
import assert from 'node:assert/strict';

// @promise OVD-S52
it.fails('closing the console twice hides it without closing its companion', () => {
  const app = new EventEmitter(), owner = new EventEmitter();
  const calls = [];
  Object.assign(owner, {
    isDestroyed: () => false, isMinimized: () => false,
    show: () => calls.push('show'), hide: () => calls.push('hide'), focus: () => calls.push('focus'),
  });
  const { show } = platform.consoleLifecycle(app, owner);
  const close = () => owner.emit('close', { preventDefault: () => calls.push('prevent') });
  close();
  show();
  close();
  assert.deepEqual(calls, ['prevent', 'hide', 'show', 'focus', 'prevent', 'hide']);
});

// @promise OVD-S53
it.fails('task selection and a second launch show the same console before focusing it', () => {
  const app = new EventEmitter(), owner = new EventEmitter();
  const calls = [];
  Object.assign(owner, {
    isDestroyed: () => false, isMinimized: () => true,
    restore: () => calls.push('restore'), show: () => calls.push('show'), focus: () => calls.push('focus'),
  });
  const { show } = platform.consoleLifecycle(app, owner);
  show();
  app.emit('second-instance');
  assert.deepEqual(calls, ['restore', 'show', 'focus', 'restore', 'show', 'focus']);
});

// @promise OVD-S54
it.fails('explicit quit and system session end allow real window destruction', () => {
  for (const stop of ['quit', 'before-quit', 'session-end']) {
    const app = new EventEmitter(), owner = new EventEmitter();
    const calls = [];
    Object.assign(app, { quit: () => calls.push('quit') });
    const { quit } = platform.consoleLifecycle(app, owner);
    if (stop === 'quit') quit();
    else if (stop === 'before-quit') app.emit(stop);
    else owner.emit(stop);
    owner.emit('close', { preventDefault: () => calls.push('prevent') });
    assert.deepEqual(calls, stop === 'quit' ? ['quit'] : []);
  }
});

// @promise OVD-S55
it.fails('a trayless profile with no companion restores on activation and can quit', () => {
  const app = new EventEmitter(), owner = new EventEmitter();
  let visible = true, exited = false;
  Object.assign(owner, {
    isDestroyed: () => false, isMinimized: () => false, hide: () => { visible = false; },
    show: () => { visible = true; }, focus: () => {},
  });
  Object.assign(app, { quit: () => { exited = true; } });
  const { quit } = platform.consoleLifecycle(app, owner);
  owner.emit('close', { preventDefault() {} });
  assert.equal(visible, false);
  app.emit('activate');
  assert.equal(visible, true);
  quit();
  assert.equal(exited, true);
});
