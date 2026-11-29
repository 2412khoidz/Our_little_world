import assert from 'node:assert/strict';
import { open, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createDevLanHandler } from './devLanServerPlugin.mjs';
import { V015_CATALOG } from './devLanV015Handlers.mjs';

const root = path.resolve(import.meta.dirname, '..');
const name = process.argv[2] ?? '.dev-lan-state-inv2-m02-qa-ready.json';
assert(/^\.dev-lan-state-inv2-m02(?:-[a-z0-9-]+)?\.json$/i.test(name), 'Chọn tên save riêng cho M0.2.');
const filename = path.join(root, name);
const withLivingWorld = process.argv.includes('--with-living-world');
await (await open(filename, 'wx')).close();

const realNow = Date.now;
let vite;
let server;
let handler;
let completed = false;
try {
  vite = await createViteServer({
    root, configFile: false, appType: 'custom',
    server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true },
  });
  const { tryHandleFarmDevLan } = await vite.ssrLoadModule('/src/server/devLanFarmRoute.ts');
  const { farmPlotTileForIndex } = await vite.ssrLoadModule('/src/shared/farming/farmPlotIndex.ts');
  const { loadPhysicalGameplayState } = await vite.ssrLoadModule('/src/server/devLanPhysicalInventoryRoute.ts');
  const { getPhysicalCatalog, PhysicalInventoryEdit } = await vite.ssrLoadModule('/src/shared/inventory/physicalInventory.ts');
  let farmTarget = null;
  handler = createDevLanHandler({
    stateFilePath: filename,
    getTryHandleFarmDevLan: () => tryHandleFarmDevLan,
    farmAuthority: { nowMs: () => Date.now(), playerPosition: () => farmTarget },
  });
  server = createServer((req, res) => { void handler(req, res, () => res.writeHead(404).end()); });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}/api/dev-lan`;
  const headers = { 'content-type': 'application/json', 'x-dev-user-id': '11111111-1111-4111-8111-111111111111' };
  async function request(route, data) {
    const response = await fetch(base + route, data === undefined ? { headers } : {
      method: 'POST', headers, body: JSON.stringify(data),
    });
    const result = await response.json();
    assert(response.ok && result.ok !== false, `${route}: ${result.code ?? response.status} ${result.message ?? ''}`);
    return result.data;
  }

  const { world } = await request('/seed-couple', {});
  let serial = 0;
  const act = (plotIndex, action, extra = {}) => {
    const tile = farmPlotTileForIndex(plotIndex);
    assert(tile, `Ô trồng không hợp lệ: ${plotIndex}`);
    farmTarget = { mapId: 'farm', x: (tile.tileX + 0.5) * 16, y: (tile.tileY + 0.5) * 16 };
    return request('/farm/apply', {
      worldId: world.id, plotIndex, action, idempotencyKey: `m02-fixture-${++serial}`, ...extra,
    });
  };
  await request('/dev-console/spawn-item', { worldId: world.id, itemSku: 'seed_cabbage', qty: 1, scope: 'shared' });
  const now = realNow();
  Date.now = () => now - 8 * 60 * 60_000;
  await act(113, 'till');
  await act(113, 'plant', { seedSku: 'seed_wheat' });
  await act(113, 'water');
  Date.now = realNow;
  for (const index of [110, 111, 112]) await act(index, 'till');
  await act(112, 'plant', { seedSku: 'seed_cabbage' });

  if (withLivingWorld) {
    await request('/pet/adopt-or-rename', { worldId: world.id, name: 'Quýt', idempotencyKey: 'integration-qa-pet' });
    await request('/dev-console/spawn-item', { worldId: world.id, itemSku: 'strawberry', qty: 60, scope: 'shared' });
    await request('/farm/sell', { worldId: world.id, sku: 'strawberry', qty: 60, idempotencyKey: 'integration-qa-funds' });
    for (const [speciesId, nickname] of [['chicken', 'Lúa'], ['duck', 'Bắp']]) {
      await request('/farm/deep/apply', {
        worldId: world.id, kind: 'adopt_livestock', speciesId, nickname, idempotencyKey: 'integration-qa-' + speciesId,
      });
    }
  }

  const snapshot = await request('/farm?worldId=' + world.id);
  assert.deepEqual(snapshot.plots.slice(108, 114).map((plot) => plot.soil),
    ['empty', 'empty', 'tilled', 'tilled', 'planted', 'planted']);
  assert.equal(snapshot.plots[112].waterCount, 0);
  assert.equal(snapshot.plots[113].ready, true);

  const save = JSON.parse(await readFile(filename, 'utf8'));
  const catalog = getPhysicalCatalog(V015_CATALOG);
  let physical = loadPhysicalGameplayState(save, world.id, V015_CATALOG);
  for (const { userId } of save.memberships[world.id]) {
    const edit = new PhysicalInventoryEdit(physical, userId, catalog, true);
    const bag = edit.edit('backpack');
    for (const [index, [itemSku, qty]] of [
      ['tool_hoe', 1], ['tool_watering_can', 1], ['seed_wheat', 20], ['fert_compost', 16],
    ].entries()) {
      assert(!bag.slots[index], 'Ô QA đã có vật phẩm.');
      const id = edit.newId();
      bag.slots[index] = { id, itemSku, qty, quality: 'normal',
        ...(catalog.get(itemSku)?.individual ? { metadata: { instanceId: 'qa-' + id } } : {}),
      };
    }
    physical = edit.finish();
  }
  save.v015.physicalInventory ??= {};
  save.v015.physicalInventory[world.id] = physical;
  await writeFile(filename, JSON.stringify(save, null, 2));
  completed = true;
  console.log(filename);
} finally {
  Date.now = realNow;
  handler?.closeAll();
  if (server) await new Promise((resolve) => server.close(resolve));
  await vite?.close();
  if (!completed) await unlink(filename);
}
