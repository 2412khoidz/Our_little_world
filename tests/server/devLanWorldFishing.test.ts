// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { InventoryCatalogItem } from '../../src/shared/inventory/inventoryTypes';
import { fishingEnvironmentAt, resolveFishingSite } from '../../src/server/fishing/devLanFishingSite';
import { nearFishingCounter } from '../../src/server/fishing/fishingTackleService';
import { runDevLanWorldFishing, type FishingWorldRecord } from '../../src/server/fishing/devLanWorldFishing';
import type { WorldFishingSnapshot } from '../../src/server/fishing/worldFishingService';
import { BACKPACK_TIERS, PhysicalInventoryEdit, getPhysicalCatalog, physicalSlots, readPhysicalContainer,
  normalizePhysicalStacks, type PhysicalInventory, type PhysicalStack } from '../../src/shared/inventory/physicalInventory';
import { claimStarterTools } from '../../src/server/devLanStarterTools';
import { editPhysicalInventory } from '../../src/shared/inventory/physicalInventoryLifecycle';
import { WEATHER_DEFS } from '../../src/shared/donor/webfarmville-c420bc2/weatherRules';
import { PROGRESSION_FISH } from '../../src/shared/fishing/progression/catalog';
import { buildFishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { NEUTRAL_CONTROLS, isFishingTerminal, stepFishing } from '../../src/shared/fishing/progression/engine';
import { fishingInputChange, type FishingInputChange } from '../../src/shared/fishing/progression/replay';
import { fishManeuverHold } from '../../src/shared/fishing/progression/fishManeuver';
import { anglerPolicy } from '../unit/fishingAnglerPolicy';
import { createWorldConditionSource } from '../../src/shared/world/worldRules';
import type { FurniturePlacement } from '../../src/shared/types';

const NOW = Date.UTC(2026, 10, 29);
const POS = { mapId: 'farm', x: 51.5 * 16, y: 11.5 * 16, atMs: NOW };
const CONDITIONS = createWorldConditionSource('world', NOW)(NOW);
const ITEMS: InventoryCatalogItem[] = ['rod_basic', 'rod_sturdy', 'line_basic', 'hook_standard', 'hook_small', 'bait_free_worm', 'bait_shrimp', 'bait_lure', 'seed_wheat', 'carp_pond', 'koi_pastel']
  .map((sku) => ({ sku, nameVi: sku, descriptionVi: '', purpose: ['carp_pond', 'koi_pastel'].includes(sku) ? 'fish' : 'ingredient',
    tradeable: false, stackLimit: sku === 'bait_lure' ? 1 : 99 }));
const CATALOG = getPhysicalCatalog(ITEMS);
const GEAR = ['rod_basic', 'line_basic', 'hook_standard', 'bait_shrimp'] as const;
function backpack(actor: string, full: boolean, paid: boolean) {
  const slots: Record<number, PhysicalStack> = {};
  for (let index = 0; index < (full ? BACKPACK_TIERS[0] : 4); index++) {
    slots[index] = { id: actor + '-' + index, itemSku: index === 3 && !paid ? 'bait_free_worm' : GEAR[index] ?? 'seed_wheat',
      quality: 'normal', qty: index === 3 ? 2 : 1,
      ...(index === 0 ? { metadata: { instanceId: actor + '-rod', durability: 77 } } : {}) };
  }
  return { capacity: BACKPACK_TIERS[0], slots, locked: {} };
}
function newInventory(full = false, paid = false): PhysicalInventory {
  return { schemaVersion: 1, version: 1, nextId: 1000, players: {}, containers: {
    'backpack:a': backpack('a', full, paid), 'backpack:b': backpack('b', false, false),
  } };
}
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
function cast(actor = 'a', castId = ids[0]) {
  const slot = (index: number) => ({ index, stackId: actor + '-' + index });
  return { kind: 'cast', castId, location: 'meadow_pond', depth: 1,
    gear: { rod: slot(0), line: slot(1), hook: slot(2), bait: slot(3) } };
}
function call(body: unknown, options: { userId?: string; record?: FishingWorldRecord; inventory?: PhysicalInventory;
    nowMs?: number; conditions?: () => typeof CONDITIONS } = {}) {
  return runDevLanWorldFishing({ worldId: 'world', userId: 'a', nowMs: NOW, inventory: newInventory(),
    entries: ITEMS, position: { ...POS, atMs: options.nowMs ?? NOW }, placements: [], conditions: () => CONDITIONS, ...options, body });
}
const snapshot = (response: { data: unknown }) => response.data as WorldFishingSnapshot;

describe('M3g-C Dev LAN fishing', () => {
  it('retrieves a stored rod into an occupied backpack without sending bound gear to shared storage', async () => {
    const inventory = newInventory();
    const edit = new PhysicalInventoryEdit(inventory, 'a', CATALOG, true);
    const bag = edit.edit('backpack');
    const starter = { ...bag.slots[0]!, metadata: { instanceId: 'a-rod', starterOwner: 'a' } };
    const savedRod = { id: 'old-rod', itemSku: 'rod_basic', qty: 1, quality: 'silver' as const,
      metadata: { instanceId: 'owner-owned-rod', durability: 55 } };
    bag.slots[9] = starter;
    delete bag.slots[0];
    edit.edit('home').slots[0] = savedRod;
    const before = edit.finish();
    const command = { kind: 'move' as const, from: { container: 'home' as const, index: 0 },
      to: { container: 'backpack' as const, index: 9 }, qty: 1, stackId: savedRod.id };
    expect(() => editPhysicalInventory(new PhysicalInventoryEdit(before, 'a', CATALOG, false), command, null)).toThrow();
    const transfer = new PhysicalInventoryEdit(before, 'a', CATALOG, true);
    editPhysicalInventory(transfer, command, null);
    const moved = transfer.finish();
    expect(readPhysicalContainer(moved, 'home', 'a').slots[0]).toBeUndefined();
    expect(readPhysicalContainer(moved, 'backpack', 'a').slots[0]).toEqual(starter);
    const prepared = await call(null, { inventory: moved });
    expect(prepared.data).toMatchObject({ equipment: expect.arrayContaining([
      { index: 9, stackId: 'old-rod', sku: 'rod_basic', qty: 1, quality: 'silver', durability: 55, reserved: false, protected: false },
    ]) });
    const request = cast();
    const started = await call({ ...request, gear: { ...request.gear, rod: { index: 9, stackId: savedRod.id } } }, { inventory: moved });
    expect(snapshot(started).encounter.equipment).toMatchObject({ rodInstanceId: 'owner-owned-rod', durability: 54.94 });
    expect(readPhysicalContainer(started.inventory, 'backpack', 'a').slots[9]?.metadata?.reserved).toBe(true);
  });

  it('makes the basic kit available once to an existing player who lacks the new utility slots', async () => {
    const seed = new PhysicalInventoryEdit(newInventory(), 'a', CATALOG, true);
    const bag = seed.edit('backpack');
    delete bag.slots[1];
    delete bag.slots[2];
    const issued = claimStarterTools(seed.finish(), 'a', CATALOG);
    expect(claimStarterTools(issued, 'a', CATALOG)).toBe(issued);
    const gear = physicalSlots(readPhysicalContainer(issued, 'backpack', 'a'));
    const at = (sku: string) => {
      const found = gear.find(({ stack }) => stack.itemSku === sku)!;
      return { index: found.index, stackId: found.stack.id };
    };
    const response = await call({ ...cast(), gear: { rod: at('rod_basic'), line: at('line_basic'), hook: at('hook_standard'), bait: at('bait_free_worm') } },
      { inventory: issued });
    expect(gear.find(({ stack }) => stack.itemSku === 'bait_free_worm')?.stack.qty).toBe(10);
    expect(snapshot(response).encounter.equipment.bait).toBe('bait_free_worm');
  });
  it('maps all weather and canonical light boundaries independently', () => {
    for (const weather of Object.values(WEATHER_DEFS)) {
      expect(fishingEnvironmentAt({ ...CONDITIONS, weather }).weather).toBe(['rain', 'storm'].includes(weather.id) ? 'rain' : 'clear');
    }
    for (const [hour, light] of [[4.99, 'night'], [5, 'dusk'], [7, 'day'], [20.99, 'day'], [21, 'dusk'], [23, 'night']] as const) {
      expect(fishingEnvironmentAt({ ...CONDITIONS, hour }).light).toBe(light);
    }
  });

  it('rejects stale position, wrong map, dry and out-of-range water, and an obstructed cast', () => {
    const water = resolveFishingSite(POS, NOW, 'meadow_pond', .43, []);
    expect(water.mapId).toBe('farm');
    expect(resolveFishingSite(POS, NOW, 'meadow_pond', .43, [], water.tile)).toEqual(water);
    expect(() => resolveFishingSite(POS, NOW + 8001, 'meadow_pond', .43, [])).toThrow('vị trí');
    expect(() => resolveFishingSite({ ...POS, mapId: 'home' }, NOW, 'meadow_pond', .43, [])).toThrow();
    expect(() => resolveFishingSite(POS, NOW, 'meadow_pond', .43, [], { x: 51, y: 11 })).toThrow();
    expect(() => resolveFishingSite(POS, NOW, 'meadow_pond', .01, [], water.tile)).toThrow();
    const obstacle: FurniturePlacement = { id: 'test', worldId: 'world', mapId: 'farm', sku: 'wardrobe_oak', layerSlot: 'object',
      tileX: 51, tileY: 11, widthTiles: 1, heightTiles: 1, updatedBy: 'a', updatedAt: '' };
    const beside = { x: 51, y: 10 };
    const shore = { ...POS, y: 12.5 * 16 };
    expect(resolveFishingSite(shore, NOW, 'meadow_pond', .43, [], beside).tile).toEqual(beside);
    expect(() => resolveFishingSite(shore, NOW, 'meadow_pond', .43, [obstacle], beside)).toThrow('vật cản');
    const forestBank = { ...POS, mapId: 'forest', x: 344, y: 120 };
    const forestNear = resolveFishingSite(forestBank, NOW, 'east_stream', .65, []);
    const forestFar = resolveFishingSite(forestBank, NOW, 'east_stream', .65, [], undefined, .65);
    expect(forestNear.mapId).toBe('forest');
    expect(forestFar.depth).toBeGreaterThan(forestNear.depth);
    expect(forestFar.tile.x).toBeGreaterThanOrEqual(23);
    expect(forestFar.tile.x).toBeLessThanOrEqual(25);
    expect(() => resolveFishingSite(forestBank, NOW, 'east_stream', .65, [], { x: 26, y: 8 })).toThrow('vật cản');
    const coast = { ...POS, mapId: 'beach', x: 552, y: 264 };
    const shoreDepth = resolveFishingSite(coast, NOW, 'gull_bay', .43, []);
    const farDepth = resolveFishingSite(coast, NOW, 'gull_bay', .87, [], undefined, .70);
    expect(shoreDepth.mapId).toBe('beach');
    expect(farDepth.depth).toBeGreaterThan(shoreDepth.depth);
    expect(farDepth.depth).toBeCloseTo(.70, 1);
  });

  it('isolates two actors, locks slots, snapshots ENV and persists cancel and expiry across JSON reloads', async () => {
    const forged = cast();
    await expect(call({ ...forged, gear: { ...forged.gear, bait: undefined } })).rejects.toThrow('Chưa có mồi');
    await expect(call({ ...forged, gear: { ...forged.gear, rod: { index: 0, stackId: 'b-0' } } })).rejects.toThrow('Trang bị');
    await expect(call({ ...forged, gear: { ...forged.gear, rod: { ...forged.gear.rod, sku: 'rod_deep' } } })).rejects.toThrow();
    await expect(call({ ...forged, version: 8, rarity: 'legendary' })).rejects.toThrow();
    const a = await call(cast(), { conditions: () => ({ ...CONDITIONS, weather: WEATHER_DEFS.snow }) });
    const aSnapshot = snapshot(a);
    expect(aSnapshot.encounter.version).toBe(21);
    expect(['common', 'uncommon']).toContain(aSnapshot.encounter.fish.rarity);
    expect(aSnapshot.encounter.environment.weather).toBe('clear');
    expect(aSnapshot.encounter.depth).toBeLessThan(.43);
    const b = await call(cast('b'), { ...a, userId: 'b', conditions: () => ({ ...CONDITIONS, weather: WEATHER_DEFS.storm }) });
    expect(snapshot(b).encounter.sessionId).not.toBe(aSnapshot.encounter.sessionId);
    expect(snapshot(b).encounter.environment.weather).toBe('rain');
    const edit = new PhysicalInventoryEdit(b.inventory, 'a', CATALOG, true);
    for (const index of [0, 1, 2, 3]) expect(() => edit.source({ container: 'backpack', index }, 'a-' + index, 1, true)).toThrow();
    const durable = JSON.parse(JSON.stringify({ inventory: b.inventory, record: b.record }));
    const resume = await call({ kind: 'resume', sessionId: aSnapshot.encounter.sessionId }, {
      ...durable, conditions: () => { throw new Error('Do not reread weather mid-encounter'); },
    });
    expect(snapshot(resume)).toEqual(aSnapshot);
    await expect(call({ kind: 'resume', sessionId: aSnapshot.encounter.sessionId }, { ...durable, userId: 'b' })).rejects.toThrow();
    await expect(call({ ...cast(), seed: 17, fish: 'carp_pond', mode: 'relaxed' }, durable)).rejects.toThrow();
    const retry = await call(cast('a', ids[1]), durable);
    expect(snapshot(retry).encounter.sessionId).toBe(aSnapshot.encounter.sessionId);
    const canceled = await call({ kind: 'cancel', sessionId: aSnapshot.encounter.sessionId }, durable);
    const rod = readPhysicalContainer(canceled.inventory, 'backpack', 'a').slots[0];
    expect(rod?.metadata).toEqual({ instanceId: 'a-rod', durability: 76.94 });
    const expired = await call(null, { ...canceled, nowMs: NOW + 195_000, userId: 'b' });
    expect(expired.record.b?.sessions[snapshot(b).encounter.sessionId]?.receipt?.reason).toBe('expired');
    expect(readPhysicalContainer(expired.inventory, 'backpack', 'b').slots[0]?.metadata?.durability).toBe(76.94);
    expect(readPhysicalContainer(expired.inventory, 'backpack', 'b').slots[3]?.qty).toBe(1);
  });

  it.each(['bait_shrimp', 'bait_free_worm'] as const)('settles one %s on cancellation and retry', async (sku) => {
    const inventory = newInventory(false, true);
    const bag = readPhysicalContainer(inventory, 'backpack', 'a');
    const withBait: PhysicalInventory = { ...inventory, containers: { ...inventory.containers,
      'backpack:a': { ...bag, slots: { ...bag.slots, [3]: { ...bag.slots[3]!, itemSku: sku } } } } };
    const started = await call(cast('a', ids[0]), { inventory: withBait });
    const sessionId = snapshot(started).encounter.sessionId;
    const request = { kind: 'cancel', sessionId };
    const canceled = await call(request, started);
    expect(readPhysicalContainer(canceled.inventory, 'backpack', 'a').slots[3]?.qty).toBe(1);
    const retry = await call(request, canceled);
    expect(retry.inventory).toEqual(canceled.inventory);
  });

  it('splits saved lure stacks and spends four uses, including expiry, without double charging', async () => {
    const inventory = newInventory(false, true);
    const edit = new PhysicalInventoryEdit(inventory, 'a', CATALOG, true);
    const bag = edit.edit('backpack');
    bag.slots[3] = { ...bag.slots[3]!, itemSku: 'bait_lure' };
    let save: { inventory: PhysicalInventory; record?: FishingWorldRecord } = { inventory: normalizePhysicalStacks(edit.finish(), CATALOG) };
    expect(physicalSlots(readPhysicalContainer(save.inventory, 'backpack', 'a')).filter(({ stack }) => stack.itemSku === 'bait_lure')
      .map(({ stack }) => stack.qty)).toEqual([1, 1]);
    for (let round = 0; round < 4; round++) {
      const nowMs = NOW + round * 210_000;
      const castId = `11111111-1111-4111-8111-11111111111${round}`;
      const started = await call(cast('a', castId), { ...save, nowMs });
      const request = { kind: 'cancel', sessionId: snapshot(started).encounter.sessionId };
      const closeAt = round === 1 ? nowMs + 195_000 : nowMs + 100;
      const durable = JSON.parse(JSON.stringify({ inventory: started.inventory, record: started.record }));
      const closed = await call(request, { ...durable, nowMs: closeAt });
      expect(snapshot(closed).receipt).toMatchObject({ reason: round === 1 ? 'expired' : 'canceled',
        outcome: { baitWear: 1, baitUnits: 0 } });
      const slots = readPhysicalContainer(closed.inventory, 'backpack', 'a').slots;
      expect(slots[3]?.metadata?.durability).toBe(round === 3 ? undefined : 3 - round);
      expect(slots[4]?.itemSku).toBe('bait_lure');
      expect(slots[4]?.metadata?.durability).toBeUndefined();
      expect((await call(request, { ...closed, nowMs: closeAt })).inventory).toEqual(closed.inventory);
      save = closed;
    }
    expect(readPhysicalContainer(save.inventory, 'backpack', 'a').slots[3]).toBeUndefined();
  });

  it('persists a silver counter catch through authoritative input replay and pays it once', async () => {
    const inventory = newInventory();
    const bag = readPhysicalContainer(inventory, 'backpack', 'a');
    const withRod: PhysicalInventory = { ...inventory, containers: { ...inventory.containers,
      'backpack:a': { ...bag, slots: { ...bag.slots, [0]: { ...bag.slots[0]!, itemSku: 'rod_sturdy' } } } } };
    const started = await call(cast(), { inventory: withRod });
    const { sessionId } = snapshot(started).encounter;
    const persisted = structuredClone(started.record);
    const stored = persisted.a!.sessions[sessionId]!;
    const encounter = buildFishingEncounter({ ...stored.encounter, seed: 23 }, stored.encounter.depth,
      PROGRESSION_FISH.find(({ sku }) => sku === 'koi_pastel')!, ['tracking']);
    persisted.a!.sessions[sessionId] = { ...stored, encounter };
    const policy = anglerPolicy('expert', encounter);
    let state = stored.state;
    const changes: FishingInputChange[] = [];
    while (!isFishingTerminal(state)) {
      const input = state.maneuver ? { ...NEUTRAL_CONTROLS, action: fishManeuverHold(state.maneuver) } : policy(state);
      const change = fishingInputChange(state.tick + 1, state.controls, input);
      if (change) changes.push(change);
      state = stepFishing(state, encounter, input);
    }
    const request = { kind: 'checkpoint', sessionId, throughTick: state.tick, changes };
    const nowMs = NOW + Math.ceil(state.tick * 1000 / 60);
    const settled = await call(request, { record: persisted, inventory: started.inventory, nowMs });
    expect(snapshot(settled).receipt?.outcome).toMatchObject({ fishSku: 'koi_pastel', quality: 'silver', quantity: 1 });
    const catchInBag = physicalSlots(readPhysicalContainer(settled.inventory, 'backpack', 'a')).find(({ stack }) => stack.itemSku === 'koi_pastel');
    expect(catchInBag?.stack).toMatchObject({ quality: 'silver', qty: 1 });
    expect((await call(request, { ...settled, nowMs: nowMs + 1 })).inventory).toEqual(settled.inventory);
  });

  it('settles a verified replay into overflow, consumes one bait and records the catch exactly once', async () => {
    const started = await call(cast('a', ids[0]), { inventory: newInventory(true, true) });
    const { sessionId } = snapshot(started).encounter;
    const persisted = structuredClone(started.record);
    const stored = persisted.a!.sessions[sessionId]!;
    // A pinned conformance fixture is installed in storage, where a server-generated plan normally lives.
    const encounter = buildFishingEncounter({ ...stored.encounter, seed: 13 }, stored.encounter.depth,
      PROGRESSION_FISH.find(({ sku }) => sku === 'carp_pond')!, ['relaxed']);
    persisted.a!.sessions[sessionId] = { ...stored, encounter };
    let state = stored.state;
    const changes: FishingInputChange[] = [];
    while (!isFishingTerminal(state)) {
      const input = { ...NEUTRAL_CONTROLS, action: state.phase === 'bite' || state.phase === 'fight' };
      const change = fishingInputChange(state.tick + 1, state.controls, input);
      if (change) changes.push(change);
      state = stepFishing(state, encounter, input);
    }
    expect(state.phase).toBe('landed');
    const request = { kind: 'checkpoint', sessionId, throughTick: state.tick, changes };
    const options = { record: persisted, inventory: started.inventory, nowMs: NOW + Math.ceil(state.tick * 1000 / 60) };
    const settled = await call(request, options);
    expect(snapshot(settled).receipt?.outcome.fishSku).toBe('carp_pond');
    const overflow = physicalSlots(readPhysicalContainer(settled.inventory, 'overflow', 'a'));
    expect(overflow.map(({ stack }) => [stack.itemSku, stack.qty])).toEqual([['carp_pond', 1]]);
    expect(readPhysicalContainer(settled.inventory, 'backpack', 'a').slots[3]?.qty).toBe(1);
    expect(settled.record.a?.journal.carp_pond).toEqual({ count: 1, firstAtMs: options.nowMs });
    const reloaded = JSON.parse(JSON.stringify({ inventory: settled.inventory, record: settled.record }));
    const duplicate = await call(request, { ...reloaded, nowMs: options.nowMs + 1 });
    expect(duplicate.inventory).toEqual(settled.inventory);
    expect(duplicate.record).toEqual(settled.record);
    expect(snapshot(duplicate).receipt).toEqual(snapshot(settled).receipt);
  });

  it('allows buying tackle near Chú Tư in village and shop_tool while rejecting distant maps', async () => {
    expect(nearFishingCounter({ mapId: 'village', x: 29.5 * 16, y: 36.85 * 16 })).toBe(true);
    expect(nearFishingCounter({ mapId: 'shop_tool', x: 13.5 * 16, y: 10.5 * 16 })).toBe(true);
    expect(nearFishingCounter({ mapId: 'shop_tool', x: 8.5 * 16, y: 8.5 * 16 })).toBe(true);
    expect(nearFishingCounter({ mapId: 'village', x: 100, y: 100 })).toBe(false);
    expect(nearFishingCounter({ mapId: 'home', x: 5 * 16, y: 5 * 16 })).toBe(false);

    const bought = await runDevLanWorldFishing({
      worldId: 'world', userId: 'a', nowMs: NOW, tackleShop: true, walletCoins: 388,
      inventory: newInventory(false, false), entries: ITEMS,
      position: { mapId: 'village', x: 29.5 * 16, y: 36.85 * 16, atMs: NOW }, placements: [],
      conditions: () => CONDITIONS,
      body: { kind: 'tackle_buy', sku: 'hook_small', requestId: '11111111-1111-4111-8111-111111111111' },
    });
    expect(bought.coins).toBe(368);
    expect(physicalSlots(readPhysicalContainer(bought.inventory, 'backpack', 'a')).some(({ stack }) => stack.itemSku === 'hook_small')).toBe(true);
  });
});
