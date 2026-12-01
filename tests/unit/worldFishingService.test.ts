// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { applyWorldFishingRequest, type WorldFishingRepository, type WorldFishingTransaction } from '../../src/server/fishing/worldFishingService';
import type { FishingAuthoritySession } from '../../src/server/fishing/progressionAuthority';
import { STARTER_LOADOUT } from '../../src/shared/fishing/progression/catalog';
import { resolvePhysicalFishingLoadout } from '../../src/server/fishing/physicalFishingLoadout';
import type { PhysicalInventory, PhysicalStack } from '../../src/shared/inventory/physicalInventory';

const actor = { worldId: 'world', anglerId: 'may' };
const clock = 100_000;
const cast = () => ({
  kind: 'cast', castId: randomUUID(), location: 'meadow_pond', depth: .24,
  gear: { rod: { index: 5, stackId: 'rod-1' }, line: { index: 6, stackId: 'line-1' }, hook: { index: 7, stackId: 'hook-1' } },
});

function adapter() {
  const sessions = new Map<string, FishingAuthoritySession>();
  const casts = new Map<string, ReturnType<WorldFishingTransaction['findCast']>>();
  let current: FishingAuthoritySession | null = null;
  const tx: WorldFishingTransaction = {
    current: () => current,
    findCast: (key) => casts.get(key) ?? null,
    findSession: (key) => sessions.get(key) ?? null,
    reserveCast: vi.fn((): ReturnType<WorldFishingTransaction['reserveCast']> => ({ location: 'meadow_pond', equipment: { ...STARTER_LOADOUT, rodInstanceId: 'physical-rod-1' },
      environment: { weather: 'clear', light: 'day', season: 'spring' } })),
    attachReservation: vi.fn(),
    saveSession: (session) => { sessions.set(session.encounter.sessionId, session); current = session; },
    saveCast: (key, receipt) => { casts.set(key, receipt); },
    settle: vi.fn(),
  };
  const repository: WorldFishingRepository = { transact: async (_actor, run) => run(tx) };
  return { tx, repository };
}

it('rejects encounter and result overrides before opening a transaction', async () => {
  const transact = vi.fn();
  const request = cast();
  await expect(applyWorldFishingRequest({ transact }, actor, { ...request, seed: 23, mode: 'tracking' }, clock)).rejects.toThrow();
  await expect(applyWorldFishingRequest({ transact }, actor, { ...request, gear: { ...request.gear, durability: 400 } }, clock)).rejects.toThrow();
  await expect(applyWorldFishingRequest({ transact }, actor, { kind: 'cancel', sessionId: randomUUID(), caught: true }, clock)).rejects.toThrow();
  expect(transact).not.toHaveBeenCalled();
});

it('binds the server-owned rod and keeps cast retries and duplicate cancellation idempotent', async () => {
  const { repository, tx } = adapter();
  const request = cast();
  const send = (input: unknown, time = clock) => applyWorldFishingRequest(repository, actor, input, time);
  const opened = await send(request);
  const sessionId = opened.encounter.sessionId;
  expect(sessionId).not.toBe(request.castId);
  expect(opened.encounter.equipment.rodInstanceId).toBe('physical-rod-1');
  expect((await send({ ...request, castId: randomUUID() })).encounter.sessionId).toBe(sessionId);
  expect(tx.reserveCast).toHaveBeenCalledTimes(1);
  expect(tx.attachReservation).toHaveBeenCalledExactlyOnceWith(sessionId);
  await expect(send({ ...request, depth: .3 })).rejects.toThrow();
  await expect(applyWorldFishingRequest(repository, { ...actor, anglerId: 'nang' }, { kind: 'resume', sessionId }, clock)).rejects.toThrow();

  const canceled = await send({ kind: 'cancel', sessionId });
  expect(canceled.receipt).toMatchObject({ reason: 'canceled', key: `fishing:${sessionId}`, outcome: { quantity: 0, wear: .06 } });
  expect(await send({ kind: 'cancel', sessionId })).toEqual(canceled);
  expect(await send(request, clock + 20_000)).toEqual(canceled);
  expect(tx.settle).toHaveBeenCalledTimes(1);
});

it('persists a retried expiration without reserving new gear', async () => {
  const { repository, tx } = adapter();
  const request = cast();
  await applyWorldFishingRequest(repository, actor, request, clock);
  const expired = await applyWorldFishingRequest(repository, actor, request, clock + 195_000);
  expect(expired.receipt).toMatchObject({ reason: 'expired', outcome: { quantity: 0, wear: .06 } });
  expect(await applyWorldFishingRequest(repository, actor, request, clock + 196_000)).toEqual(expired);
  expect(tx.reserveCast).toHaveBeenCalledTimes(1);
  expect(tx.settle).toHaveBeenCalledTimes(1);
});

it('resolves authoritative item instances and rejects stale or incompatible physical selections', () => {
  const stack = (itemSku: string, id: string, metadata?: PhysicalStack['metadata']): PhysicalStack =>
    ({ id, itemSku, quality: 'normal', qty: 1, metadata });
  const bag = { capacity: 18, locked: {}, slots: {
    5: stack('rod_basic', 'rod-1', { instanceId: 'own-starter-rod', durability: 15 }),
    6: stack('line_basic', 'line-1'), 7: stack('hook_standard', 'hook-1'),
    8: stack('rod_basic', 'rod-2', { durability: 40 }),
    9: stack('line_heavy', 'line-heavy'),
    10: stack('bait_free_worm', 'worm-1'),
  } };
  const inventory: PhysicalInventory = { schemaVersion: 1, version: 1, nextId: 1, players: {}, containers: {
    'backpack:may': bag,
  } };
  const gear = { ...cast().gear, bait: { index: 10, stackId: 'worm-1' } };
  const first = resolvePhysicalFishingLoadout(inventory, 'may', gear);
  expect(first.loadout).toMatchObject({ rodInstanceId: 'own-starter-rod', durability: 15, bait: 'bait_free_worm' });
  expect(resolvePhysicalFishingLoadout(inventory, 'may', { ...gear, rod: { index: 8, stackId: 'rod-2' } }).loadout.durability).toBe(40);
  expect(() => resolvePhysicalFishingLoadout(inventory, 'nang', gear)).toThrow();
  expect(() => resolvePhysicalFishingLoadout(inventory, 'may', { ...gear, line: { index: 9, stackId: 'line-heavy' } })).toThrow();
  expect(() => resolvePhysicalFishingLoadout(inventory, 'may', { ...gear, rod: { index: 5, stackId: 'rod-2' } })).toThrow();
});
