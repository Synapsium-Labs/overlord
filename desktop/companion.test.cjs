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

test('the companion is transparent, draggable and clickable', { timeout: 45000 }, async t => {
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
  const bundle = path.join(__dirname, 'out', 'Overlord-' + process.platform + '-' + process.arch);
  app = await _electron.launch({
    executablePath: packaged ? path.join(bundle, executable[process.platform]) : require('electron'),
    args: [...(packaged ? [] : [__dirname]), '--user-data-dir=' + profile],
    env: { ...process.env, OVERLORD_URL: 'http://127.0.0.1:' + server.address().port + '/fleet' },
  });
  const page = await app.firstWindow();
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
  const position = () => app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).getPosition());
  const before = await position();
  const box = await avatar.boundingBox();
  await pip.mouse.move(box.x + 30, box.y + 30);
  await pip.mouse.down();
  await pip.mouse.move(box.x - 60, box.y - 50);
  await pip.mouse.up();
  assert.notDeepEqual(await position(), before);
  assert.equal(await pip.locator('.companion-task').count(), 1);
  await avatar.click();
  await pip.locator('.companion-tasks').waitFor({ state: 'detached' });
  await avatar.click();
  await pip.locator('.companion-task').click();
  await page.waitForURL('**/s/alpha');
  await avatar.hover();
  await Promise.all([pip.waitForEvent('close'), pip.locator('.companion-close').click()]);
});
