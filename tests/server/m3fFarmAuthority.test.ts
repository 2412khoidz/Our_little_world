// @vitest-environment node
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createDevLanHandler } from '../../scripts/devLanServerPlugin.mjs';
import { tryHandleFarmDevLan } from '../../src/server/devLanFarmRoute';
import * as inventory from '../../src/server/devLanPhysicalInventoryRoute';
import { createFarm } from '../../src/shared/farming/crops';
import { farmPlotTileForIndex } from '../../src/shared/farming/farmPlotIndex';
import type { PhysicalStack } from '../../src/shared/inventory/physicalInventory';

const may = '11111111-1111-4111-8111-111111111111';
const nang = '22222222-2222-4222-8222-222222222222';

type Frame = { type: string; packet?: { userId?: string; seq?: number } };

function frame(socket: WebSocket, accept: (packet: Frame) => boolean) {
  return new Promise<Frame>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', read);
      reject(new Error('Dev LAN frame timed out'));
    }, 2500);
    function read(raw: Buffer) {
      const message = JSON.parse(raw.toString()) as Frame;
      if (!accept(message)) return;
      clearTimeout(timer);
      socket.off('message', read);
      resolve(message);
    }
    socket.on('message', read);
  });
}

it('commits a single harvest across two live clients and rolls back full inventory and save failure', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'olw-farm-race-'));
  const file = path.join(dir, 'world.json');
  const tempSave = file + '.tmp';
  let app: ReturnType<typeof createDevLanHandler> | undefined;
  let httpServer: http.Server | undefined;
  let base = '';
  const sockets: WebSocket[] = [];

  async function start() {
    const handler = createDevLanHandler({
      stateFilePath: file, getTryHandleFarmDevLan: () => tryHandleFarmDevLan,
      getTryHandlePhysicalInventory: () => inventory,
    });
    app = handler;
    const server = http.createServer((req, res) => { void handler(req, res); });
    httpServer = server;
    server.on('upgrade', (req, socket, head) => {
      if (!handler.handleUpgrade(req, socket, head)) socket.destroy();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/api/dev-lan';
  }

  async function stop() {
    for (const socket of sockets.splice(0)) socket.terminate();
    app?.closeAll();
    if (httpServer) await new Promise<void>(resolve => httpServer!.close(() => resolve()));
    httpServer = undefined;
  }

  async function call(route: string, actor: string, body?: object) {
    const response = await fetch(base + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-dev-user-id': actor },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json() };
  }

  try {
    await start();
    const seeded = await call('/seed-couple', may, {});
    const worldId = seeded.payload.data.world.id as string;
    await stop();
    const persisted = JSON.parse(fs.readFileSync(file, 'utf8'));
    const now = Date.now();
    const baseFarm = createFarm(1);
    persisted.v015.farms ??= {};
    persisted.v015.farms[worldId] = {
      seed: 1,
      version: 7,
      farm: { ...baseFarm, weatherEpochMs: 0, plots: baseFarm.plots.map((plot, i) =>
        i > 1 ? plot : { ...plot, soil: 'planted', crop: {
          cropSku: i === 0 ? 'wheat' : 'carrot', plantedAtMs: now - 60_000, waterCount: 0,
          regrowRemaining: 0, isRegrowCycle: false, growth: { version: 1, atMs: now, progress: 1 },
        } }) },
    };
    // A can stack wheat of any quality but has no free slot for carrot.
    const full = Object.fromEntries(Array.from({ length: 18 }, (_, i): [number, PhysicalStack] => [
      i, { id: 'fixture-' + i, itemSku: 'apple', qty: 1, quality: 'normal', metadata: { batch: i } },
    ]));
    for (const [i, quality] of (['normal', 'silver', 'gold'] as const).entries()) {
      full[i] = { id: 'wheat-' + i, itemSku: 'wheat', quality, qty: 1 };
    }
    persisted.v015.physicalInventory = { [worldId]: {
      schemaVersion: 1, version: 1, nextId: 100, players: {},
      containers: {
        ['backpack:' + may]: { slots: full, locked: {}, capacity: 18 },
        ['backpack:' + nang]: { slots: {}, locked: {}, capacity: 18 },
      },
    } };
    fs.writeFileSync(file, JSON.stringify(persisted));
    await start();

    async function connect(userId: string, sessionId: string) {
      const url = new URL(base.replace('http:', 'ws:') + '/ws');
      url.search = new URLSearchParams({ worldId, userId, sessionId }).toString();
      const socket = new WebSocket(url);
      sockets.push(socket);
      await once(socket, 'open');
      const ready = frame(socket, message => message.type === 'welcome');
      socket.send(JSON.stringify({ type: 'hello', worldId, userId, sessionId, connectionSeq: 1,
        presence: { userId, sessionId, mapId: 'farm', nickname: 'Test', avatarConfig: {},
          tileX: 4, tileY: 4, facing: 'down', updatedAtMs: Date.now() } }));
      await ready;
      return { socket, userId, sessionId };
    }

    const a = await connect(may, 'farm-a');
    const b = await connect(nang, 'farm-b');
    async function move(actor: typeof a, observer: typeof a, plotId: number, seq: number) {
      const tile = farmPlotTileForIndex(plotId)!;
      const moved = frame(observer.socket, message => message.type === 'movement' && message.packet?.seq === seq &&
        message.packet.userId === actor.userId);
      actor.socket.send(JSON.stringify({ type: 'movement', packet: { worldId, userId: actor.userId,
        sessionId: actor.sessionId, seq, mapId: 'farm', facing: 'down', anim: 'idle',
        x: (tile.tileX + 0.5) * 16, y: (tile.tileY + 0.5) * 16 } }));
      await moved;
    }
    const harvest = (actor: string, plotIndex: number, key: string, version = 7) =>
      call('/farm/apply', actor, { worldId, plotIndex, action: 'harvest', farmVersion: version, idempotencyKey: key });
    const read = () => call('/farm?worldId=' + worldId, nang);
    expect((await harvest(may, 1, 'missing-position')).status).toBe(403);
    await move(a, b, 120, 1);
    expect((await harvest(may, 1, 'too-far')).status).toBe(403);
    await move(a, b, 1, 2);
    await move(b, a, 1, 1);
    expect((await harvest(may, 1, 'full')).payload.message).toContain('Ba lô đầy');
    expect((await read()).payload.data.version).toBe(7);
    expect((await read()).payload.data.plots[1].ready).toBe(true);

    fs.mkdirSync(tempSave);
    expect((await harvest(nang, 1, 'durable')).status).toBe(500);
    fs.rmdirSync(tempSave);
    expect((await read()).payload.data.version).toBe(7);
    expect((await read()).payload.data.plots[1].ready).toBe(true);
    expect((await harvest(nang, 1, 'durable')).status).toBe(200);

    const races = await Promise.all([harvest(nang, 0, 'race-b', 8), harvest(may, 0, 'race-a', 8)]);
    expect(races.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winnerIndex = races.findIndex(({ status }) => status === 200);
    const winner = winnerIndex === 0 ? nang : may;
    const loser = winnerIndex === 0 ? may : nang;
    const key = winnerIndex === 0 ? 'race-b' : 'race-a';
    expect(races[1 - winnerIndex]!.payload.code).toBe('VERSION_CONFLICT');
    expect((await read()).payload.data.version).toBe(9);
    expect((await harvest(winner, 1, key, 9)).payload.code).toBe('IDEMPOTENCY_CONFLICT');
    expect((await harvest(loser, 0, key, 9)).payload.code).toBe('IDEMPOTENCY_CONFLICT');

    await stop();
    await start();
    expect((await read()).payload.data.version).toBe(9);
    expect((await read()).payload.data.plots[0].soil).toBe('empty');
    expect((await harvest(winner, 0, key, 8)).payload).toEqual(races[winnerIndex]!.payload);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bags = saved.v015.physicalInventory[worldId].containers;
    const credited = [...Object.values(bags['backpack:' + may].slots), ...Object.values(bags['backpack:' + nang].slots)] as PhysicalStack[];
    const wheat = credited.filter(stack => stack.itemSku === 'wheat').reduce((sum, stack) => sum + stack.qty, 0);
    expect(wheat - 3).toBe(races[winnerIndex]!.payload.data.harvested[0].qty);
  } finally {
    await stop();
    if (fs.existsSync(tempSave)) {
      if (fs.statSync(tempSave).isDirectory()) fs.rmdirSync(tempSave);
      else fs.unlinkSync(tempSave);
    }
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}, 15_000);
