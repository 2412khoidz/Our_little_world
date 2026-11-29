import { expect, test, type APIRequestContext } from '@playwright/test';
import WebSocket from 'ws';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { DEFAULT_WEATHER_WEIGHTS } from '../../src/shared/world/worldRules';
import type { ClientWsFrame, ServerWsFrame } from '../../src/shared/netcode/protocol';
import { applyLivingWorldDelta } from '../../src/shared/world/livingWorldDelta';
import type { LivingWorldFrame } from '../../src/shared/world/livingWorldState';
import type { MapId } from '../../src/shared/types';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { devLanServerPlugin } from '../../scripts/devLanServerPlugin.mjs';
import type { AvatarConfig } from '../../src/shared/types';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const MAY = '11111111-1111-4111-8111-111111111111';
const NANG = '22222222-2222-4222-8222-222222222222';
const api = '/api/dev-lan';

class Client {
  private sequence = 0;
  private connection = 0;
  private ws?: WebSocket;
  private latest?: LivingWorldFrame;
  readonly frames = new Map<number, LivingWorldFrame>();
  deltas = 0;
  welcome?: LivingWorldFrame;

  constructor(readonly url: string, readonly worldId: string, readonly userId: string, readonly sessionId: string) {}

  connect(mapId: MapId, x: number, y: number) {
    const { worldId, userId, sessionId } = this;
    const url = new URL(api + '/ws', this.url.replace(/^http/, 'ws'));
    url.search = new URLSearchParams({ worldId, userId, sessionId }).toString();
    this.latest = undefined;
    this.welcome = undefined;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.on('open', () => {
      this.send({
        type: 'hello', worldId, userId, sessionId, connectionSeq: ++this.connection,
        presence: {
          mapId, userId, sessionId, x, y, tileX: Math.floor(x / 16), tileY: Math.floor(y / 16),
          facing: 'down', updatedAtMs: Date.now(), nickname: 'QA', avatarConfig: {} as AvatarConfig,
        },
      });
    });
    ws.on('message', (data) => {
      const received = JSON.parse(String(data)) as ServerWsFrame;
      let next: LivingWorldFrame | undefined | null;
      if (received.type === 'welcome') {
        this.welcome = received.livingWorld;
        next = received.livingWorld;
      } else if (received.type === 'living_world') {
        next = received.snapshot;
      } else if (received.type === 'living_world_delta') {
        next = applyLivingWorldDelta(this.latest ?? null, received.delta);
        if (!next) throw new Error('Invalid delta chain received over WebSocket');
        this.deltas++;
      }
      if (!next) return;
      this.latest = next;
      this.frames.set(next.sequence, next);
    });
  }

  send(frame: ClientWsFrame) {
    this.ws?.send(JSON.stringify(frame));
  }

  move(mapId: MapId, x: number, y: number, running = false, heldItemSku?: string, duplicate = false) {
    const { worldId, userId, sessionId } = this;
    const movement: ClientWsFrame = { type: 'movement', packet: {
      worldId, userId, sessionId, mapId, x, y, seq: duplicate ? this.sequence : ++this.sequence, timestampMs: Date.now(),
      facing: 'right', anim: 'walk', running, ...(heldItemSku ? { heldItemSku } : {}),
    } };
    this.send(movement);
  }

  async wait(predicate: (frame: LivingWorldFrame) => boolean): Promise<LivingWorldFrame> {
    await expect.poll(() => this.latest && predicate(this.latest), { timeout: 15_000 }).toBe(true);
    return this.latest!;
  }

  async close() {
    const ws = this.ws;
    if (ws && ws.readyState !== WebSocket.CLOSED) {
      await new Promise<void>(resolve => {
        ws.once('close', () => resolve());
        ws.close();
      });
    }
  }
}

async function post(request: APIRequestContext, route: string, data: object) {
  const response = await request.post(api + route, { headers: { 'x-dev-user-id': MAY }, data });
  const body = await response.json();
  expect(response.ok(), JSON.stringify(body)).toBe(true);
  return body.data;
}

function cat(frame: LivingWorldFrame) {
  return frame.entities.find(e => e.kind === 'pet');
}

function animalReaction(frame: LivingWorldFrame, id: string) {
  return frame.events.find(event => event.type === 'entity_reaction' && event.entityId === id && event.reaction.kind === 'pet');
}

async function compare(a: Client, b: Client, observed: LivingWorldFrame) {
  await expect.poll(() => b.frames.has(observed.sequence)).toBe(true);
  const peer = b.frames.get(observed.sequence)!;
  expect(peer.environment).toEqual(observed.environment);
  expect(peer.events).toEqual(observed.events);
  expect([...peer.entities].sort(byId)).toEqual([...observed.entities].sort(byId));
  expect(a.frames.get(observed.sequence)?.epoch).toBe(peer.epoch);
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id.localeCompare(b.id);
}

test('one authority across late join, movement, both players reacting, split maps, background and reconnect', async ({ request, baseURL }) => {
  test.setTimeout(60_000);
  await post(request, '/reset', {});
  const { world } = await post(request, '/seed-couple', {});
  const worldId = String(world.id);
  const pet = await post(request, '/pet/adopt-or-rename', { worldId, name: 'Quýt', idempotencyKey: 'net2-adopt' });
  await post(request, '/dev-console/spawn-item', { worldId, itemSku: 'strawberry', qty: 25, scope: 'shared' });
  await post(request, '/farm/sell', { worldId, sku: 'strawberry', qty: 25, idempotencyKey: 'net2-funds' });
  const farm = await post(request, '/farm/deep/apply', {
    kind: 'adopt_livestock', worldId, speciesId: 'chicken', nickname: 'Lúa', idempotencyKey: 'net2-adopt-lua',
  });
  const ownedId = farm.snapshot.livestock.animals[0].animalId as string;
  const a = new Client(baseURL!, worldId, MAY, 'net2-may');
  const b = new Client(baseURL!, worldId, NANG, 'net2-nang');

  try {
    a.connect('home', 218, 168);
    const solo = await a.wait(f => cat(f)?.id === pet.id && cat(f)?.targetId === MAY);
    b.connect('home', 130, 147);
    await b.wait(f => f.sequence > solo.sequence && cat(f)?.id === pet.id);
    expect(b.welcome?.epoch).toBe(solo.epoch);
    expect(b.welcome?.entities.filter(e => e.kind === 'pet')).toHaveLength(1);

    a.move('home', 220, 165);
    b.move('home', 188, 169);
    a.send({ type: 'living_interaction', interaction: { kind: 'pet_care', active: true } });
    await a.wait(f => f.careReady && f.caregiverId === MAY);
    b.send({ type: 'living_interaction', interaction: { kind: 'pet_care', active: true } });
    b.move('garden', 186, 140, true);
    const split = await b.wait(f => f.mapId === 'garden' && f.caregiverId === MAY);
    expect(cat(split)).toBeUndefined();
    const care = await a.wait(f => f.sequence >= split.sequence);
    expect(care.catMapId).toBe('home');
    expect(cat(care)?.targetId).toBe(MAY);
    expect(Math.hypot(cat(care)!.x - 220, cat(care)!.y - 165)).toBeLessThanOrEqual(29);

    a.send({ type: 'living_interaction', interaction: { kind: 'pet_care', active: false } });
    await a.wait(f => f.caregiverId === null);
    const home = JSON.parse(readFileSync(new URL('../../src/assets/maps/home.json', import.meta.url), 'utf8'));
    const door = home.layers.flatMap((layer: { objects?: unknown[] }) => layer.objects ?? [])
      .find((entry: { name: string }) => entry.name === 'door-to-garden');
    a.move('home', door.x + door.width / 2, door.y + door.height / 2);
    const atDoor = await a.wait(f => cat(f)?.destination !== undefined);
    const spawnX = door.properties.find((prop: { name: string }) => prop.name === 'spawnX').value;
    const spawnY = door.properties.find((prop: { name: string }) => prop.name === 'spawnY').value;
    a.move('garden', (spawnX + 0.5) * 16, (spawnY + 0.85) * 16);
    const crossed = await a.wait(f => f.mapId === 'garden' && cat(f)?.id === pet.id && f.sequence > atDoor.sequence);
    expect(crossed.catMapId).toBe('garden');
    await compare(a, b, crossed);

    a.move('farm', 155, 226);
    b.move('farm', 193, 250);
    const ranch = await a.wait(f => f.mapId === 'farm' && f.entities.some(e => e.id === ownedId));
    const chicken = ranch.entities.find(e => e.id === 'farm_chicken_0')!;
    a.move('farm', chicken.x + 5, chicken.y);
    a.send({ type: 'living_interaction', interaction: { kind: 'wildlife_pet', entityId: chicken.id } });
    const aPet = await a.wait(f => Boolean(animalReaction(f, chicken.id)) && f.entities.find(e => e.id === chicken.id)?.targetId === MAY);
    await compare(a, b, aPet);
    const afterPet = await b.wait(f => !animalReaction(f, chicken.id) && f.sequence > aPet.sequence);
    const movedChicken = afterPet.entities.find(e => e.id === chicken.id)!;
    b.move('farm', movedChicken.x - 5, movedChicken.y);
    b.send({ type: 'living_interaction', interaction: { kind: 'wildlife_pet', entityId: chicken.id } });
    const bPet = await b.wait(f => Boolean(animalReaction(f, chicken.id)) && f.entities.find(e => e.id === chicken.id)?.targetId === NANG);
    await compare(a, b, bPet);

    const owned = bPet.entities.find(e => e.id === ownedId)!;
    a.move('farm', owned.x, owned.y - 8);
    await post(request, '/farm/deep/apply', { kind: 'pet_livestock', worldId, animalId: ownedId, idempotencyKey: 'net2-pet-lua' });
    const pettedOwned = await a.wait(f => Boolean(animalReaction(f, ownedId)));
    await compare(a, b, pettedOwned);

    const deep = await request.get(api + '/farm/deep', { params: { worldId }, headers: { 'x-dev-user-id': MAY } });
    const farmClock = (await deep.json()).data;
    expect(pettedOwned.environment.season).toBe(farmClock.calendar.season);
    expect(pettedOwned.environment.calendarDay).toBe(farmClock.calendar.totalDay);
    expect(pettedOwned.environment.weatherId).toBe(farmClock.weather.id);

    a.move('village', 320, 380);
    b.move('village', 530, 390);
    const village = await a.wait(f => f.mapId === 'village' && f.entities.some(e => e.kind === 'npc'));
    const npc = village.entities.find(e => e.kind === 'npc')!;
    b.move('village', npc.x + 8, npc.y);
    b.send({ type: 'living_interaction', interaction: { kind: 'dialogue', entityId: npc.id } });
    const conversation = await a.wait(f => f.entities.some(e => e.id === npc.id && e.activity === 'talking' && e.targetId === NANG));
    await compare(a, b, conversation);

    b.send({ type: 'living_visibility', hidden: true });
    const later = await a.wait(f => f.sequence >= conversation.sequence + 5);
    expect(b.frames.has(later.sequence)).toBe(false);
    b.send({ type: 'living_visibility', hidden: false });
    const resumed = await b.wait(f => f.sequence > later.sequence);
    await compare(b, a, resumed);

    await b.close();
    a.move('farm', 710, 258);
    const beforeReconnect = await a.wait(f => f.mapId === 'farm');
    b.connect('farm', 739, 262);
    const reconnected = await b.wait(f => f.mapId === 'farm' && f.sequence >= beforeReconnect.sequence);
    expect(b.welcome?.epoch).toBe(beforeReconnect.epoch);
    expect(b.welcome?.entities.some(e => e.id === ownedId)).toBe(true);
    await compare(b, a, reconnected);
    expect(a.deltas).toBeGreaterThan(5);
    expect(b.deltas).toBeGreaterThan(5);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});


test('companion travel keeps its target through simultaneous moves, duplicate packets, care and reconnect', async ({ request, baseURL }) => {
  await post(request, '/reset', {});
  const { world } = await post(request, '/seed-couple', {});
  const pet = await post(request, '/pet/adopt-or-rename', { worldId: world.id, name: 'Quýt', idempotencyKey: 'net21-travel' });
  const a = new Client(baseURL!, world.id, MAY, 'net21-travel-may');
  const b = new Client(baseURL!, world.id, NANG, 'net21-travel-nang');

  try {
    b.connect('farm', 155, 226);
    await b.wait(f => f.catMapId === 'home' && f.followTargetPlayerId === null);
    b.move('garden', 186, 140);
    const resting = await b.wait(f => f.mapId === 'garden');
    expect(resting.catMapId).toBe('home');
    expect(resting.followTargetPlayerId).toBeNull();
    a.connect('home', 218, 168);
    await a.wait(f => cat(f)?.id === pet.id);
    a.send({ type: 'living_interaction', interaction: { kind: 'call_pet' } });
    await a.wait(f => f.followTargetPlayerId === MAY);
    b.send({ type: 'living_interaction', interaction: { kind: 'call_pet' } });
    a.move('village', 320, 380);
    b.move('farm', 155, 226);
    a.move('home', 218, 168, false, undefined, true);
    const arrived = await a.wait(f => f.mapId === 'village' && cat(f)?.id === pet.id);
    expect(arrived.followTargetPlayerId).toBe(MAY);
    expect(Math.hypot(cat(arrived)!.x - 320, cat(arrived)!.y - 380)).toBeLessThan(64);
    const remote = await b.wait(f => f.sequence >= arrived.sequence && f.mapId === 'farm');
    expect(remote.catMapId).toBe('village');
    expect(cat(remote)).toBeUndefined();

    a.move('shop_seed', 140, 170);
    a.move('village', 320, 380);
    a.move('shop_seed', 140, 170);
    const shop = await a.wait(f => f.mapId === 'shop_seed' && cat(f)?.id === pet.id);
    expect(shop.followTargetPlayerId).toBe(MAY);

    await a.close();
    await b.wait(f => f.sequence > shop.sequence + 2);
    expect((await b.wait(f => f.catMapId === 'shop_seed')).followTargetPlayerId).toBe(MAY);
    a.connect('home', 218, 168);
    const rejoined = await a.wait(f => f.mapId === 'home' && f.sequence > remote.sequence);
    expect(rejoined.catMapId).toBe('shop_seed');
    expect(cat(rejoined)).toBeUndefined();

    await b.wait(f => f.environment.serverNowMs >= (f.recallReadyAtMs ?? 0));
    b.send({ type: 'living_interaction', interaction: { kind: 'call_pet' } });
    const recalled = await b.wait(f => cat(f)?.id === pet.id && f.followTargetPlayerId === NANG);
    expect(recalled.catMapId).toBe('farm');
    b.send({ type: 'living_interaction', interaction: { kind: 'pet_care', active: true } });
    await b.wait(f => f.careReady && f.caregiverId === NANG);
    a.send({ type: 'living_interaction', interaction: { kind: 'call_pet' } });
    b.move('village', 320, 380);
    const duringCareTravel = await b.wait(f => f.mapId === 'village');
    expect(duringCareTravel.catMapId).toBe('farm');
    expect(duringCareTravel.followTargetPlayerId).toBe(NANG);

    for (const client of [a, b]) {
      client.send({ type: 'living_interaction', interaction: { kind: 'world_light', mode: 'day' } } as unknown as ClientWsFrame);
    }
    const next = await a.wait(f => f.sequence > duringCareTravel.sequence + 2);
    await b.wait(f => f.sequence >= next.sequence);
    expect(b.frames.get(next.sequence)?.environment).toEqual(next.environment);
    expect(next.environment.lightMode).toBe('auto');
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

test('both players see owned livestock after farm re-entry and restarting the LAN server', async ({ playwright }) => {
  const dir = await mkdtemp(join(tmpdir(), 'olw-net21-'));
  const stateFilePath = join(dir, '.dev-lan-state-inv2-net21-persistence.json');
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  let a: Client | undefined;
  let b: Client | undefined;
  let request: APIRequestContext | undefined;
  const start = async () => {
    server = await createServer({
      configFile: false, appType: 'custom', plugins: [devLanServerPlugin({ stateFilePath })],
      server: { host: '127.0.0.1', port: 0, ws: false }, optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
    const address = server.httpServer!.address() as { port: number };
    return 'http://127.0.0.1:' + address.port;
  };

  try {
    let baseURL = await start();
    request = await playwright.request.newContext({ baseURL });
    const { world } = await post(request, '/seed-couple', {});
    const worldId = world.id;
    await post(request, '/dev-console/spawn-item', { worldId, itemSku: 'strawberry', qty: 25, scope: 'shared' });
    await post(request, '/farm/sell', { worldId, sku: 'strawberry', qty: 25, idempotencyKey: 'net21-persistence-funds' });
    const ranch = await post(request, '/farm/deep/apply', {
      kind: 'adopt_livestock', worldId, speciesId: 'chicken', nickname: 'Lúa', idempotencyKey: 'net21-persistence-adopt',
    });
    const id = ranch.snapshot.livestock.animals[0].animalId as string;
    const findAnimal = (frame: LivingWorldFrame) => frame.entities.find(entity => entity.id === id);
    const connect = () => {
      a = new Client(baseURL, worldId, MAY, 'net21-ranch-may');
      b = new Client(baseURL, worldId, NANG, 'net21-ranch-nang');
      a.connect('farm', 710, 258);
      b.connect('farm', 739, 262);
      return [a, b] as const;
    };
    const [first, other] = connect();
    const original = await first.wait(f => Boolean(findAnimal(f)));
    first.move('garden', 186, 140);
    await first.wait(f => f.mapId === 'garden');
    first.move('farm', 710, 258);
    const reentered = await first.wait(f => Boolean(findAnimal(f)) && f.sequence > original.sequence);
    await compare(first, other, reentered);
    await Promise.all([first.close(), other.close()]);
    const readCheckpointAnimal = () => findAnimal(JSON.parse(readFileSync(stateFilePath, 'utf8')).livingWorldCheckpoints?.[worldId]
      ?? { entities: [] });
    await expect.poll(readCheckpointAnimal).toBeTruthy();
    const saved = readCheckpointAnimal()!;

    await request.dispose();
    await server!.close();
    baseURL = await start();
    request = await playwright.request.newContext({ baseURL });
    const [restoredA, restoredB] = connect();
    const restored = await restoredA.wait(f => Boolean(findAnimal(f)));
    await compare(restoredA, restoredB, restored);
    expect(restored.epoch).not.toBe(original.epoch);
    const restoredAnimal = findAnimal(restored)!;
    expect(restoredAnimal.status).toBe(findAnimal(reentered)?.status);
    expect(Math.hypot(restoredAnimal.x - saved.x, restoredAnimal.y - saved.y)).toBeLessThanOrEqual(3);
    const snapshot = await request.get(api + '/farm/deep', { params: { worldId }, headers: { 'x-dev-user-id': MAY } });
    expect((await snapshot.json()).data.livestock.animals).toEqual([
      expect.objectContaining({ animalId: id, nickname: 'Lúa' }),
    ]);
  } finally {
    await Promise.all([a?.close(), b?.close()]);
    await request?.dispose();
    await server?.close();
    await rm(stateFilePath, { force: true });
    await rm(stateFilePath + '.tmp', { force: true });
    await rmdir(dir);
  }
});

test('two clients and farming advance through the same season boundary', async ({ playwright }) => {
  const dir = await mkdtemp(join(tmpdir(), 'olw-net2-env-'));
  const stateFilePath = join(dir, '.dev-lan-state-inv2-net2-boundary.json');
  const dayMs = 15 * 60_000;
  let nowMs = Date.UTC(2026, 0, 1);
  const server = await createServer({
    configFile: false, appType: 'custom',
    plugins: [devLanServerPlugin({ stateFilePath, farmAuthority: { nowMs: () => nowMs } })],
    server: { host: '127.0.0.1', port: 0, ws: false }, optimizeDeps: { noDiscovery: true },
  });
  let request: APIRequestContext | undefined;
  let a: Client | undefined;
  let b: Client | undefined;
  try {
    await server.listen();
    const address = server.httpServer!.address() as { port: number };
    const url = 'http://127.0.0.1:' + address.port;
    request = await playwright.request.newContext({ baseURL: url });
    const { world } = await post(request, '/seed-couple', {});
    const worldId = world.id;
    nowMs += 28 * dayMs - 250;
    a = new Client(url, worldId, MAY, 'boundary-may');
    b = new Client(url, worldId, NANG, 'boundary-nang');
    a.connect('farm', 155, 226);
    b.connect('farm', 193, 250);
    const late = await a.wait(f => f.environment.season === 'spring' && f.environment.dayOfSeason === 28);
    expect(late.environment.hour).toBeGreaterThan(23.99);
    nowMs += 250;
    const next = await a.wait(f => f.environment.season === 'summer' && f.environment.dayOfSeason === 1);
    await compare(a, b, next);
    expect(next.environment.hour).toBe(0);
    expect(next.environment.night).toBe(true);
    a.send({ type: 'living_interaction', interaction: { kind: 'world_light', mode: 'day' } } as unknown as ClientWsFrame);
    const afterLegacyCommand = await a.wait(f => f.sequence > next.sequence + 2);
    expect(afterLegacyCommand.environment).toEqual(next.environment);
    await compare(a, b, afterLegacyCommand);
    const response = await request.get(api + '/farm/deep', { params: { worldId }, headers: { 'x-dev-user-id': MAY } });
    expect(response.ok()).toBe(true);
    const { data } = await response.json();
    expect(data.serverNowMs).toBe(next.environment.serverNowMs);
    expect(data.calendar).toMatchObject({ season: 'summer', dayOfSeason: 1, totalDay: 29 });
    expect(data.weather.id).toBe(next.environment.weatherId);
    b.move('garden', 186, 140);
    expect((await b.wait(f => f.mapId === 'garden')).environment).toEqual(next.environment);
  } finally {
    await Promise.all([a?.close(), b?.close()]);
    await request?.dispose();
    await server.close();
    await rm(dir, { recursive: true, force: true });
  }
});


test('admin changes reach both clients, preserve farming and inventory, and survive restart', async ({ playwright }) => {
  test.setTimeout(60_000);
  const dir = await mkdtemp(join(tmpdir(), 'olw-world-admin-'));
  const stateFilePath = join(dir, '.dev-lan-state-inv2-admin-test.json');
  const salt = '61'.repeat(16);
  const password = 'one-time-test-admin-secret';
  const { scryptSync } = await import('node:crypto');
  const hash = scryptSync(password, salt, 64, { N: 65536, maxmem: 96 * 1024 * 1024 });
  const dayMs = 15 * 60_000;
  let nowMs = Date.now();
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  let request: APIRequestContext | undefined;
  let a: Client | undefined;
  let b: Client | undefined;
  let url = '';

  async function start(warm = true) {
    const { createServer: createHttpServer } = await import('node:net');
    const socket = createHttpServer();
    const port = await new Promise<number>((resolve, reject) => {
      socket.once('error', reject);
      socket.listen(0, '127.0.0.1', () => {
        const address = socket.address() as { port: number };
        socket.close(() => resolve(address.port));
      });
    });
    url = 'http://127.0.0.1:' + port;
    server = await createServer({
      configFile: false, appType: 'spa', cacheDir: join(dir, 'vite-cache'),
      plugins: [react(), VitePWA(), devLanServerPlugin({
        stateFilePath, farmAuthority: { nowMs: () => nowMs },
        adminEnvironment: {
          OLW_ADMIN_ORIGIN: url, OLW_ADMIN_USERNAME: 'test-director',
          OLW_ADMIN_PASSWORD_HASH: salt + ':' + hash.toString('hex'),
        },
      })],
      server: { host: '127.0.0.1', port, strictPort: true, ws: false }, optimizeDeps: { include: ['page-flip', 'react-pageflip', 'phaser'] },
    });
    await server.listen();
    if (warm) await server.ssrLoadModule('/src/server/devLanLivingWorld.ts');
    request = await playwright.request.newContext({ baseURL: url });
  }

  async function stop() {
    await Promise.all([a?.close(), b?.close()]);
    await request?.dispose();
    await server?.close();
    a = b = undefined;
    request = server = undefined;
  }

  async function login() {
    const result = await request!.post('/api/world-admin/login', {
      headers: { Origin: url }, data: { username: 'test-director', password },
    });
    expect(result.ok(), await result.text()).toBe(true);
    return { Authorization: 'Bearer ' + (await result.json()).data.token, Origin: url };
  }

  try {
    await start();
    const { world } = await post(request!, '/seed-couple', {});
    const worldId = world.id;
    const route = '/api/world-admin/environment?worldId=' + worldId;
    const player = { 'x-dev-user-id': MAY };
    const farmRoute = api + '/farm?worldId=' + worldId;
    const inventoryRoute = api + '/inventory?worldId=' + worldId;
    const farm = async () => {
      const response = await request!.get(farmRoute, { headers: player });
      expect(response.ok(), await response.text()).toBe(true);
      return (await response.json()).data;
    };
    await farm();
    expect((await request!.get(inventoryRoute, { headers: player })).ok()).toBe(true);
    await stop();

    const { writeFile } = await import('node:fs/promises');
    const persisted = JSON.parse(readFileSync(stateFilePath, 'utf8'));
    delete persisted.worlds[worldId].calendarStartMs;
    persisted.worlds[worldId].createdAt = new Date(nowMs - 2 * dayMs).toISOString();
    persisted.livingWorldCheckpoints = { [worldId]: { version: 1, entities: [], lightMode: 'day' } };
    Object.assign(persisted.v015.farms[worldId].farm.plots[0], {
      soil: 'planted',
      crop: { cropSku: 'wheat', plantedAtMs: nowMs - 120_000, waterCount: 0, regrowRemaining: 0,
        growth: { version: 1, atMs: nowMs, progress: 0.37 } },
    });
    const physical = persisted.v015.physicalInventory[worldId];
    physical.containers['backpack:' + MAY] = {
      capacity: 18, locked: {}, slots: { 0: { id: 'test-wheat', itemSku: 'wheat', qty: 12, quality: 'normal' } },
    };
    await writeFile(stateFilePath, JSON.stringify(persisted));
    await start();
    expect((await request!.post(route, { headers: { Origin: url, ...player }, data: {} })).status()).toBe(401);
    expect((await request!.get(route, { headers: { ...player, Authorization: 'Bearer player-token' } })).status()).toBe(401);
    expect((await request!.post('/api/world-admin/login', {
      headers: { Origin: url }, data: { username: MAY, password },
    })).status()).toBe(401);
    const headers = await login();
    expect((await request!.post(route, { headers: { ...headers, Origin: 'https://example.invalid' }, data: {} })).status()).toBe(403);
    const getState = async () => (await (await request!.get(route, { headers })).json()).data;
    const state = await getState();
    expect(state.conditions.calendar.totalDay).toBe(3);
    expect(state.conditions.progressionDay).toBeGreaterThan(1_000_000);
    const migration = JSON.parse(readFileSync(stateFilePath, 'utf8')).worldCalendar[worldId];
    expect(migration).toMatchObject({ version: 1, legacyEpochMs: 0, epochMs: nowMs - 2 * dayMs });
    const before = await farm();
    expect(before.plots[0].growthPermille).toBe(370);
    const savedBefore = JSON.parse(readFileSync(stateFilePath, 'utf8')).v015;
    const inventory = async () => {
      const response = await request!.get(inventoryRoute, { headers: player });
      expect(response.ok()).toBe(true);
      const { data } = await response.json();
      type Item = { itemSku: string; qty: number; ownerScope: string; quality: string };
      const items = (data.items as Item[]).map(({ itemSku, qty, ownerScope, quality }) => ({ itemSku, qty, ownerScope, quality }));
      return { items, version: data.physicalVersion };
    };
    const originalInventory = await inventory();
    expect(originalInventory.items).toEqual(expect.arrayContaining([expect.objectContaining({ itemSku: 'wheat', qty: 12 })]));
    a = new Client(url, worldId, MAY, 'admin-may');
    b = new Client(url, worldId, NANG, 'admin-nang');
    a.connect('farm', 155, 226);
    b.connect('farm', 193, 250);
    await a.wait(f => f.environment.calendarDay === state.conditions.calendar.totalDay);
    const verifyAdminPreview = process.env.OLW_NET2_AUTHORITY_ONLY === '1' ? test.step.skip : test.step;
    await verifyAdminPreview('authenticated admin browser preview', async () => {
      const browser = await playwright.chromium.launch();
      try {
        const adminPage = await browser.newPage();
        const errors: string[] = [];
        adminPage.on('pageerror', (error) => errors.push(error.message));
        adminPage.on('response', (response) => {
          if (response.status() >= 400) errors.push(String(response.status()) + ' ' + new URL(response.url()).pathname);
        });
        expect((await adminPage.goto(url + '/?admin=1'))?.ok()).toBe(true);
        try {
          await expect(adminPage.getByRole('heading', { name: 'Bảng điều hành thế giới' })).toBeVisible({ timeout: 15_000 });
        } catch (error) {
          throw new Error('Admin page load: ' + errors.join(' | '), { cause: error });
        }
        await expect(adminPage.getByRole('button', { name: 'Điều hành trực tiếp' })).toHaveCount(0);
        await adminPage.getByLabel('Tài khoản điều hành').fill('test-director');
        await adminPage.getByLabel('Mật khẩu').fill(password);
        await adminPage.getByRole('button', { name: 'Đăng nhập' }).click();
        const preview = adminPage.getByTestId('env-preview');
        await preview.locator('summary').click();
        await preview.getByLabel('Thời tiết').selectOption('storm');
        await expect(preview).toHaveAttribute('data-weather', 'storm');
        expect((await getState()).revision).toBe(0);
        const playerPage = await browser.newPage();
        try {
          await playerPage.goto(url);
          await expect(playerPage.getByRole('heading', { name: 'Bảng điều hành thế giới' })).toHaveCount(0);
          await expect(playerPage.getByTestId('env-preview')).toHaveCount(0);
        } finally { await playerPage.close(); }
      } finally { await browser.close(); }
    });
    const nextWeights = structuredClone(DEFAULT_WEATHER_WEIGHTS);
    nextWeights.winter = { sunny: 0, cloudy: 0, rain: 0, storm: 0, windy: 0, snow: 100, rainbow: 0 };
    const update = { action: 'configure', expectedVersion: 0, hour: 22, season: 'winter',
      rules: { ...state.rules, dayDurationMs: 2 * dayMs, daysPerSeason: 16, speed: 0, weatherWeights: nextWeights },
      weather: { id: 'rain', intensity: 0.45, durationMinutes: 1 } };
    const saved = await request!.post(route, { headers, data: update });
    expect(saved.ok(), await saved.text()).toBe(true);
    expect((await request!.post(route, { headers, data: update })).status()).toBe(409);

    const frame = await a.wait(f => f.environment.night && f.environment.weatherIntensity === 0.45);
    await compare(a, b, frame);
    expect(frame.environment).toMatchObject({ hour: 22, lightMode: 'auto', season: 'winter', weatherId: 'rain',
      calendar: { dayDurationMs: 2 * dayMs, dayOfSeason: 1 } });
    const after = await farm();
    expect(after.plots[0].growthPermille).toBe(370);
    expect(after.weather.id).toBe('rain');
    expect(after.calendar).toEqual(frame.environment.calendar);
    expect(await inventory()).toEqual(originalInventory);
    const savedAfter = JSON.parse(readFileSync(stateFilePath, 'utf8')).v015;
    expect(savedAfter.wallets).toEqual(savedBefore.wallets);
    expect(savedAfter.physicalInventory).toEqual(savedBefore.physicalInventory);
    const backupPath = '/api/world-admin/environment/backup?worldId=' + worldId;
    expect((await request!.get(backupPath, { headers: player })).status()).toBe(401);
    const exported = await (await request!.get(backupPath, { headers })).json();
    expect(exported.data).toMatchObject({ schemaVersion: 1, worldId, revisions: [{ version: 1, actor: 'test-director' }] });
    expect(exported.data.calendarMigration).toEqual(migration);
    await stop();

    nowMs += 60_001;
    await start(false);
    a = new Client(url, worldId, MAY, 'admin-reconnect-may');
    b = new Client(url, worldId, NANG, 'admin-reconnect-nang');
    a.connect('farm', 155, 226);
    b.connect('farm', 193, 250);
    expect((await request!.get(route, { headers })).status()).toBe(401);
    const resumed = await login();
    const restored = await (await request!.get(route, { headers: resumed })).json();
    expect(restored.data).toMatchObject({ revision: 1, override: null,
      history: [{ version: 1, actor: 'test-director' }] });
    expect(JSON.parse(readFileSync(stateFilePath, 'utf8')).worldCalendar[worldId]).toEqual(migration);
    const natural = await a.wait(f => f.environment.season === 'winter');
    await compare(a, b, natural);
    expect(a.frames.values().next().value?.environment.rulesVersion).toBe(1);
    expect(b.frames.values().next().value?.environment.rulesVersion).toBe(1);
    expect(natural.environment.weatherId).toBe('snow');
    expect(natural.environment.hour).toBe(22);
    const backup = await request!.post(route, { headers: resumed, data: { action: 'restore', version: 0, expectedVersion: 1 } });
    expect(backup.ok(), await backup.text()).toBe(true);
    expect((await backup.json()).data.history[0]).toMatchObject({ version: 2, restoredFrom: 0 });
    expect((await farm()).plots[0].growthPermille).toBeGreaterThan(370);
  } finally {
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
