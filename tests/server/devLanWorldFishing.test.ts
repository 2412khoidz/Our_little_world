// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { InventoryCatalogItem } from '../../src/shared/inventory/inventoryTypes';
import { fishingEnvironmentAt, resolveFishingSite } from '../../src/server/fishing/devLanFishingSite';
import { runDevLanWorldFishing, type FishingWorldRecord } from '../../src/server/fishing/devLanWorldFishing';
import type { WorldFishingSnapshot } from '../../src/server/fishing/worldFishingService';
import { BACKPACK_TIERS, PhysicalInventoryEdit, getPhysicalCatalog, physicalSlots, readPhysicalContainer,
  type PhysicalInventory, type PhysicalStack } from '../../src/shared/inventory/physicalInventory';
import { WEATHER_DEFS } from '../../src/shared/donor/webfarmville-c420bc2/weatherRules';
import { PROGRESSION_FISH } from '../../src/shared/fishing/progression/catalog';
import { buildFishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { NEUTRAL_CONTROLS, isFishingTerminal, stepFishing } from '../../src/shared/fishing/progression/engine';
import { fishingInputChange, type FishingInputChange } from '../../src/shared/fishing/progression/replay';
import { createWorldConditionSource } from '../../src/shared/world/worldRules';
import type { FurniturePlacement } from '../../src/shared/types';

const NOW = Date.UTC(2026, 10, 29);
const POS = { mapId: 'farm', x: 51.5 * 16, y: 11.5 * 16, atMs: NOW };
const CONDITIONS = createWorldConditionSource('world', NOW)(NOW);
const ITEMS: InventoryCatalogItem[] = ['rod_basic', 'line_basic', 'hook_standard', 'bait_shrimp', 'seed_wheat', 'carp_pond']
  .map((sku) => ({ sku, nameVi: sku, descriptionVi: '', purpose: sku === 'carp_pond' ? 'fish' : 'ingredient',
    tradeable: false, stackLimit: 99 }));
const CATALOG = getPhysicalCatalog(ITEMS);
const GEAR = ['rod_basic', 'line_basic', 'hook_standard', 'bait_shrimp'] as const;
function backpack(actor: string, full: boolean, paid: boolean) {
  const slots: Record<number, PhysicalStack> = {};
  for (let index = 0; index < (full ? BACKPACK_TIERS[0] : paid ? 4 : 3); index++) {
    slots[index] = { id: actor + '-' + index, itemSku: GEAR[index] ?? 'seed_wheat',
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
function cast(actor = 'a', castId = ids[0], paid = false) {
  const slot = (index: number) => ({ index, stackId: actor + '-' + index });
  return { kind: 'cast', castId, location: 'meadow_pond', depth: 1,
    gear: { rod: slot(0), line: slot(1), hook: slot(2), ...(paid ? { bait: slot(3) } : {}) } };
}
function call(body: unknown, options: { userId?: string; record?: FishingWorldRecord; inventory?: PhysicalInventory;
    nowMs?: number; conditions?: () => typeof CONDITIONS } = {}) {
  return runDevLanWorldFishing({ worldId: 'world', userId: 'a', nowMs: NOW, inventory: newInventory(),
    entries: ITEMS, position: POS, placements: [], conditions: () => CONDITIONS, ...options, body });
}
const snapshot = (response: { data: unknown }) => response.data as WorldFishingSnapshot;

describe('M3g-C Dev LAN fishing', () => {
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
    expect(resolveFishingSite({ ...POS, mapId: 'forest', x: 344, y: 120 }, NOW, 'east_stream', .43, []).mapId).toBe('forest');
    expect(resolveFishingSite({ ...POS, mapId: 'beach', x: 552, y: 264 }, NOW, 'gull_bay', .43, []).mapId).toBe('beach');
  });

  it('isolates two actors, locks slots, snapshots ENV and persists cancel and expiry across JSON reloads', async () => {
    const a = await call(cast(), { conditions: () => ({ ...CONDITIONS, weather: WEATHER_DEFS.snow }) });
    const aSnapshot = snapshot(a);
    expect(aSnapshot.encounter.environment.weather).toBe('clear');
    expect(aSnapshot.encounter.depth).toBeLessThan(.43);
    const b = await call(cast('b'), { ...a, userId: 'b', conditions: () => ({ ...CONDITIONS, weather: WEATHER_DEFS.storm }) });
    expect(snapshot(b).encounter.sessionId).not.toBe(aSnapshot.encounter.sessionId);
    expect(snapshot(b).encounter.environment.weather).toBe('rain');
    const edit = new PhysicalInventoryEdit(b.inventory, 'a', CATALOG, true);
    for (const index of [0, 1, 2]) expect(() => edit.source({ container: 'backpack', index }, 'a-' + index, 1, true)).toThrow();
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
    const expired = await call(null, { ...canceled, nowMs: NOW + 90000, userId: 'b' });
    expect(expired.record.b?.sessions[snapshot(b).encounter.sessionId]?.receipt?.reason).toBe('expired');
    expect(readPhysicalContainer(expired.inventory, 'backpack', 'b').slots[0]?.metadata?.durability).toBe(76.94);
  });

  it('settles a verified replay into overflow, consumes one bait and records the catch exactly once', async () => {
    const started = await call(cast('a', ids[0], true), { inventory: newInventory(true, true) });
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
});
