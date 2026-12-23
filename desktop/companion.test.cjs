const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { _electron } = require('../pwa/node_modules/playwright-core');
const { WebSocketServer } = require('../server/node_modules/ws');

const root = path.resolve(__dirname, '../server/dist-pwa');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const answers = {
  '/api/waiting': { ok: true, waiting: { items: [], cleared: [], goals: [] } },
  '/api/accounts': { accounts: [], roster: [] },
  '/api/runs': [], '/api/projects': { roots: [], projects: [] }, '/api/claims': [], '/api/feed': { events: [] },
};

test('the companion is transparent, draggable and clickable', { timeout: process.env.OVERLORD_TEST_INSTALL ? 240000 : 45000 }, async t => {
  assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Build the PWA first');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    if (url.startsWith('/api/') || url === '/health') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(answers[url] ?? {}));
    }
    const file = path.resolve(root, '.' + url);
    if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
      return fs.createReadStream(file).pipe(res);
    }
    res.setHeader('Content-Type', 'text/html');
    fs.createReadStream(path.join(root, 'index.html')).pipe(res);
  });
  const sockets = new WebSocketServer({ server });
  sockets.on('connection', ws => {
    const session = {
      id: 'alpha', project: 'Overlord', workspace: 'workspace', name: 'Desktop companion', status: 'busy',
      bucket: 'working', role: 'coordinator', tasks: { total: 5, done: 2, running: 1, active: 'Checking window transparency' },
      started: true, branch: 'ws/desktop', wrapper: 'lane', home: 'lane', child: { kind: 'none' }, unmeasured: [],
      limits: null, archivedAt: null, held: null, pr: null, background: null, hookState: null, withCoordinator: null,
    };
    ws.send(JSON.stringify({ type: 'fleet', sessions: [session] }));
    ws.send(JSON.stringify({ type: 'runs', runs: [] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'overlord-test-'));
  let app;
  t.after(async () => {
    if (app) await app.close();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
    server.closeAllConnections();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  });
  const packaged = process.env.OVERLORD_TEST_PACKAGED === '1';
  const executable = { win32: 'Overlord.exe', darwin: 'Overlord.app/Contents/MacOS/Overlord', linux: 'Overlord' };
  const bundle = path.join(__dirname, 'out', ...(process.env.OVERLORD_TEST_PORTABLE ? ['portable'] : []), 'Overlord-' + process.platform + '-' + process.arch);
  const lifecycle = process.env.OVERLORD_TEST_INSTALL === '1'
    ? (await import('./installer-smoke.mjs')).lifecycle() : null;
  const launch = async version => {
    app = await _electron.launch({
      executablePath: lifecycle ? lifecycle.install(version) : packaged ? path.join(bundle, executable[process.platform]) : require('electron'),
      args: [...(packaged ? [] : [__dirname]), '--user-data-dir=' + profile],
      env: { ...process.env, OVERLORD_URL: '' },
    });
    if (version) assert.equal(await app.evaluate(({ app }) => app.getVersion()), version);
  };
  await launch(lifecycle ? '0.0.1' : process.env.OVERLORD_DESKTOP_VERSION);
  const setup = await app.firstWindow();
  if (!packaged || process.env.OVERLORD_TEST_SETUP === '1') {
    await setup.locator('#start').click();
    const local = process.platform === 'linux' || (process.platform === 'darwin' && process.arch === 'arm64');
    assert.equal(await setup.locator('#here').isEnabled(), local);
    await setup.locator('#transport').selectOption('ssh');
    await setup.locator('#host').fill('server.example.org');
    await setup.locator('#user').fill('operator');
    await setup.locator('#open-access').click();
    assert.equal(await setup.locator('#method').inputValue(), 'private');
    assert.equal(await setup.locator('#method option[value=local]').isDisabled(), true);
    await setup.locator('#help-access').click();
    await setup.locator('[data-audience="this-device"]').press('Enter');
    assert.equal(await setup.locator('#method').inputValue(), 'tailscale');
    assert.match(await setup.locator('#reason').innerText(), /loopback/i);
    await setup.locator('#help-access').click();
    await setup.locator('[data-audience="public"]').click();
    assert.equal(await setup.locator('#method').inputValue(), 'duckdns');
    assert.equal(await setup.locator('#approve-access').isChecked(), false);
    await setup.locator('#later').click();
    await setup.locator('#open-access').click();
    assert.equal(await setup.locator('#method').inputValue(), 'duckdns');
    assert.equal(await setup.locator('#instructions').isVisible(), false);
    await setup.locator('#leave-access').click();
    await setup.locator('#back').click();
    await setup.locator('#server').waitFor();
    assert.equal(fs.existsSync(path.join(profile, 'server.txt')), false);
  }
  const address = 'http://127.0.0.1:' + server.address().port;
  const connected = app.waitForEvent('window');
  await setup.getByLabel('Server address').fill(address + '/fleet?test=ignored');
  await setup.getByRole('button', { name: 'Continue to sign in' }).click();
  let page = await connected;
  assert.equal(fs.readFileSync(path.join(profile, 'server.txt'), 'utf8'), address);
  if (lifecycle) {
    await app.close();
    app = null;
    await launch('0.0.2');
    page = await app.firstWindow();
    assert.equal(fs.readFileSync(path.join(profile, 'server.txt'), 'utf8'), address);
  }
  await page.getByRole('button', { name: 'Ongoing tasks' }).click();
  const opened = app.waitForEvent('window');
  await page.getByText('Float on desktop').click();
  const pip = await opened;
  const avatar = pip.locator('.companion-drag');
  await avatar.waitFor();
  assert.deepEqual(await pip.evaluate(() => [document.body, document.documentElement]
    .map(el => getComputedStyle(el).backgroundColor)), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  if (process.platform === 'linux') {
    assert.equal(await page.evaluate(() => typeof window.overlordDesktop.shape), 'function');
  }
  assert.deepEqual(await pip.evaluate(() => ['.companion-window', '.companion-content', '.companion-tasks', '.companion-controls']
    .map(selector => getComputedStyle(document.querySelector(selector)).backgroundColor)), Array(4).fill('rgba(0, 0, 0, 0)'));
  assert.equal(await pip.locator('.companion-progress').count(), 0);
  const position = () => app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).getPosition());
  const widths = () => pip.evaluate(() => [innerWidth, innerHeight, document.querySelector('.companion-task').getBoundingClientRect().width]);
  const initial = await widths();
  for (let i = 0; i < 6; i++) {
    const before = await position();
    const box = await avatar.boundingBox();
    const delta = i % 2 ? 48 : -48;
    await pip.mouse.move(box.x + 30, box.y + 30);
    await pip.mouse.down();
    await pip.mouse.move(box.x + 30 + delta, box.y + 30 + delta, { steps: 4 });
    await pip.mouse.up();
    if (i === 0) assert.notDeepEqual(await position(), before);
    assert.deepEqual(await widths(), initial, 'drag must not grow the overlay on scaled displays');
  }
  assert.equal(await pip.locator('.companion-task').count(), 1);
  await avatar.click();
  await pip.locator('.companion-tasks').waitFor({ state: 'detached' });
  await avatar.click();
  await pip.locator('.companion-task').click();
  await page.waitForURL('**/s/alpha');
  await avatar.hover();
  const close = pip.locator('.companion-close');
  await close.waitFor({ state: 'visible' });
  // Closing the native window can destroy Playwright's click target before
  // the input acknowledgement returns on macOS. Still require the close event.
  await Promise.all([
    pip.waitForEvent('close'),
    close.click().catch(error => {
      if (!pip.isClosed() || !error.message.includes('Target page, context or browser has been closed')) throw error;
    }),
  ]);
  if (lifecycle) {
    await app.close();
    app = null;
    lifecycle.remove();
    assert.equal(fs.readFileSync(path.join(profile, 'server.txt'), 'utf8'), address);
    assert.equal((await fetch(address + '/health')).status, 200);
  }
});
