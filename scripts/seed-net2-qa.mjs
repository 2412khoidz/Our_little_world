import assert from 'node:assert/strict';
import { open, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createDevLanHandler } from './devLanServerPlugin.mjs';

const root = path.resolve(import.meta.dirname, '..');
const name = process.argv[2] ?? '.dev-lan-state-inv2-net2-qa.json';
assert(/^\.dev-lan-state-inv2-net2-[a-z0-9-]+\.json$/i.test(name), 'Chọn tên save NET.2 riêng.');
const filename = path.join(root, name);
await (await open(filename, 'wx')).close();

let vite;
let server;
let handler;
let seeded = false;
try {
  vite = await createViteServer({
    root, configFile: false, appType: 'custom',
    server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true },
  });
  const { tryHandleFarmDevLan } = await vite.ssrLoadModule('/src/server/devLanFarmRoute.ts');
  handler = createDevLanHandler({ stateFilePath: filename, getTryHandleFarmDevLan: () => tryHandleFarmDevLan });
  server = createServer((req, res) => void handler(req, res, () => res.writeHead(404).end()));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api/dev-lan';
  const headers = { 'content-type': 'application/json', 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };
  async function post(route, data) {
    const response = await fetch(base + route, { method: 'POST', headers, body: JSON.stringify(data) });
    const body = await response.json();
    assert(response.ok && body.ok, route + ' ' + JSON.stringify(body));
    return body.data;
  }
  const { world } = await post('/seed-couple', {});
  const worldId = world.id;
  await post('/pet/adopt-or-rename', { worldId, name: 'Quýt', idempotencyKey: 'net2-qa-quyt' });
  await post('/dev-console/spawn-item', { worldId, itemSku: 'strawberry', qty: 40, scope: 'shared' });
  await post('/farm/sell', { worldId, sku: 'strawberry', qty: 40, idempotencyKey: 'net2-qa-wallet' });
  await post('/dev-console/spawn-item', { worldId, itemSku: 'feed_chicken', qty: 4, scope: 'shared' });
  await post('/farm/deep/apply', {
    worldId, kind: 'adopt_livestock', speciesId: 'chicken', nickname: 'Lúa', idempotencyKey: 'net2-qa-lua',
  });
  await post('/farm/deep/apply', {
    worldId, kind: 'adopt_livestock', speciesId: 'duck', nickname: 'Bắp', idempotencyKey: 'net2-qa-bap',
  });
  seeded = true;
  console.log(filename);
} finally {
  handler?.closeAll();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await vite?.close();
  if (!seeded) await unlink(filename);
}
