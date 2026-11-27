// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { STARTER_LOADOUT } from '../../src/shared/fishing/progression/catalog';
import { fishingInputChange } from '../../src/shared/fishing/progression/replay';
import { isFishingTerminal, stepFishing, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import {
  applyFishingCheckpoint, cancelFishingSession, resumeFishingSession, startFishingSession, type FishingAuthoritySession,
} from '../../src/server/fishing/progressionAuthority';
import { anglerPolicy } from './fishingAnglerPolicy';

const actor = {
  worldId: 'world', anglerId: 'angler-a', location: 'meadow_pond',
  equipment: { ...STARTER_LOADOUT, bait: 'bait_shrimp' },
  environment: { weather: 'clear', light: 'day', season: 'summer' },
} as const;
const cast = { location: actor.location, depth: .2 };
const now = 1_000_000;

function advance(session: FishingAuthoritySession, policy: (state: FishingState) => FishingControls, target: number) {
  let state = session.state;
  const changes = [];
  while (!isFishingTerminal(state) && state.tick < target) {
    const controls = policy(state);
    const change = fishingInputChange(state.tick + 1, state.controls, controls);
    if (change) changes.push(change);
    state = stepFishing(state, session.encounter, controls);
  }
  return { sessionId: session.encounter.sessionId, throughTick: state.tick, changes };
}

describe('M3g isolated authority boundary', () => {
  it('rejects debug overrides before issuing, and keeps active casts bound to the same server-generated ID and seed', () => {
    for (const key of ['seed', 'mode', 'fishSku', 'rarity', 'stages', 'stamina', 'difficulty']) {
      expect(() => startFishingSession(actor, { ...cast, [key]: 'override' }, null, now)).toThrow();
    }
    const session = startFishingSession(actor, cast, null, now);
    expect(session.state.phase).toBe('cast');
    expect(startFishingSession(actor, { ...cast, depth: .3 }, session, now + 1000)).toBe(session);
    const second = startFishingSession({ ...actor, anglerId: 'angler-b', equipment: { ...actor.equipment, rodInstanceId: 'partner-rod' } }, cast, null, now);
    expect(second.encounter.sessionId).not.toBe(session.encounter.sessionId);
    expect(second.encounter.anglerId).toBe('angler-b');
    expect(() => resumeFishingSession(second.encounter, session, session.encounter.sessionId, now)).toThrow();
  });

  it('retains accepted wear across resume and cancel and charges an active cast only once', () => {
    const session = startFishingSession(actor, cast, null, now);
    const id = session.encounter.sessionId;
    const policy = anglerPolicy('expert', session.encounter);
    const chunk = advance(session, policy, 325);
    expect(() => applyFishingCheckpoint(actor, session, chunk, now + 100)).toThrow('elapsed');
    expect(() => applyFishingCheckpoint(actor, session, { ...chunk, mode: 'relaxed' }, now + 6000)).toThrow('fields');
    const progressed = applyFishingCheckpoint(actor, session, chunk, now + 6000);
    expect(progressed.state.tick).toBe(chunk.throughTick);
    expect(applyFishingCheckpoint(actor, progressed, chunk, now + 6100)).toBe(progressed);
    expect(resumeFishingSession(actor, progressed, id, now + 6200)).toBe(progressed);
    const canceled = cancelFishingSession(actor, progressed, id, now + 6400);
    if (!progressed.receipt) expect(canceled.receipt?.outcome.quantity).toBe(0);
    expect(canceled.receipt?.outcome.baitUnits).toBe(1);
    expect(canceled.receipt?.outcome.wear).toBeCloseTo(progressed.state.wear + session.castWear);
    expect(canceled.receipt?.outcome.remainingDurability).toBeCloseTo(actor.equipment.durability - canceled.receipt!.outcome.wear);
    expect(cancelFishingSession(actor, canceled, id, now + 6500)).toBe(canceled);
  });

  it('does not allow an instant free reroll and does not accrue wear while disconnected', () => {
    const freeBait = { ...actor, equipment: STARTER_LOADOUT };
    const session = startFishingSession(freeBait, cast, null, now);
    const id = session.encounter.sessionId;
    const canceled = cancelFishingSession(freeBait, session, id, now + 10);
    expect(canceled.receipt?.outcome).toMatchObject({ quantity: 0, baitUnits: 0, wear: session.castWear });
    expect(startFishingSession(freeBait, cast, canceled, now + 2000)).toBe(canceled);
    const next = startFishingSession({ ...freeBait, equipment: { ...STARTER_LOADOUT,
      durability: canceled.receipt!.outcome.remainingDurability } }, cast, canceled, now + 4500);
    expect(next.encounter.sessionId).not.toBe(id);
    expect(next.encounter.equipment.durability).toBeLessThan(canceled.receipt!.outcome.remainingDurability);
    const expired = resumeFishingSession(freeBait, next, next.encounter.sessionId, now + 100_000);
    expect(expired.receipt?.reason).toBe('expired');
    expect(expired.receipt?.outcome.wear).toBe(next.castWear);
  });

  it('returns one stable outcome receipt for a complete replay, with no reward on invalid or premature submission', () => {
    const session = startFishingSession(actor, cast, null, now);
    const chunk = advance(session, anglerPolicy('expert', session.encounter), 4500);
    const result = applyFishingCheckpoint(actor, session, chunk, now + 76_000);
    expect(result.receipt?.key).toBe('fishing:' + session.encounter.sessionId);
    expect(result.receipt?.outcome.quantity).toBe(result.state.phase === 'landed' ? 1 : 0);
    expect(result.receipt?.outcome.fishSku).toBe(result.state.phase === 'landed' ? session.encounter.fish.sku : null);
    expect(applyFishingCheckpoint(actor, result, chunk, now + 77_000)).toBe(result);
    expect(() => applyFishingCheckpoint(actor, session, { ...chunk, sessionId: 'foreign' }, now + 77_000)).toThrow();
  });
});
