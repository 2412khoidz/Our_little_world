import { randomBytes, randomUUID } from 'node:crypto';
import { fishingBaitCharge } from '../../shared/fishing/progression/baitUse';
import {
  clamp, FISHING_HZ, generateFishingEncounter, parseFishingCastIntent,
  type FishingCastContext, type FishingEncounter,
} from '../../shared/fishing/progression/encounter';
import { createFishingState, fishingOutcome, NEUTRAL_CONTROLS, stepFishing, type FishingOutcome, type FishingState } from '../../shared/fishing/progression/engine';
import { FISHING_V20 } from '../../shared/fishing/progression/balanceV19';
import { fishingReplayLimit, replayFishingState, type FishingInputChange } from '../../shared/fishing/progression/replay';

type ServerCastContext = Omit<FishingCastContext, 'seed' | 'sessionId'>;
type FishingActor = Pick<FishingCastContext, 'worldId' | 'anglerId'>;

const CAST_WEAR = .06;
export const FISHING_CAST_COOLDOWN_MS = 4000;
const SESSION_LEASE_MS = 90_000;

interface SettlementReceipt {
  readonly key: string;
  readonly reason: 'finished' | 'canceled' | 'expired';
  readonly outcome: FishingOutcome;
}

/**
 * The repository adapter must hold the world/angler slot and equipment reservation locks across
 * each transition. Persist the resulting session plus any new settlement receipt atomically.
 * The receipt key is stable across retries. This module performs no persistence or inventory I/O.
 */
export interface FishingAuthoritySession {
  readonly encounter: FishingEncounter;
  readonly openedAtMs: number;
  readonly castWear: number;
  readonly replay: readonly FishingInputChange[];
  readonly state: FishingState;
  readonly receipt: SettlementReceipt | null;
}

function assertActor(actor: FishingActor, current: FishingAuthoritySession) {
  if (actor.worldId !== current.encounter.worldId || actor.anglerId !== current.encounter.anglerId) {
    throw new RangeError('Fishing session does not belong to this angler');
  }
}

function settle(session: FishingAuthoritySession, reason: SettlementReceipt['reason'], result?: FishingOutcome): FishingAuthoritySession {
  if (session.receipt) return session;
  const { encounter, state } = session;
  const wear = state.wear + session.castWear;
  return {
    ...session,
    receipt: {
      key: 'fishing:' + encounter.sessionId,
      reason,
      outcome: {
        sessionId: encounter.sessionId,
        rodInstanceId: encounter.equipment.rodInstanceId,
        fishSku: result?.fishSku ?? null,
        quantity: result?.quantity ?? 0,
        ...(result?.quality ? { quality: result.quality } : {}),
        ...(result?.catchPoints ? { catchPoints: result.catchPoints } : {}),
        ...fishingBaitCharge(encounter.equipment.bait, encounter.version),
        lineBroken: result?.lineBroken ?? false,
        hookBroken: result?.hookBroken ?? false,
        wear,
        remainingDurability: Math.max(0, encounter.equipment.durability - state.wear),
        failure: result?.failure ?? null,
      },
    },
  };
}

export function startFishingSession(
  actor: ServerCastContext, cast: unknown, current: FishingAuthoritySession | null, nowMs: number,
): FishingAuthoritySession {
  const context = { ...actor, sessionId: current?.encounter.sessionId ?? 'pending', seed: 0 };
  parseFishingCastIntent(cast, context);
  if (current) {
    assertActor(actor, current);
    if (!current.receipt) return resumeFishingSession(actor, current, current.encounter.sessionId, nowMs);
    if (nowMs < current.openedAtMs + FISHING_CAST_COOLDOWN_MS) return current;
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || actor.equipment.durability <= 0) {
    throw new RangeError('Fishing cast requires a valid clock and a functional rod');
  }
  // The cast takes place at the authority boundary. Opening the UI never calls this function.
  const castWear = Math.min(CAST_WEAR, actor.equipment.durability / 2);
  const encounter = generateFishingEncounter({
    ...context, seed: randomBytes(4).readUInt32LE(0), sessionId: randomUUID(),
    equipment: { ...actor.equipment, durability: actor.equipment.durability - castWear },
  }, cast);
  // The simulator receives the remaining condition after cast wear.
  const controls = { ...NEUTRAL_CONTROLS, action: true };
  const state = stepFishing(createFishingState(), encounter, controls);
  return {
    encounter, openedAtMs: nowMs, castWear, state, receipt: null,
    replay: [[1, 1, controls.x, controls.y]],
  };
}

export function resumeFishingSession(
  actor: FishingActor, current: FishingAuthoritySession, sessionId: string, nowMs: number,
): FishingAuthoritySession {
  assertActor(actor, current);
  if (sessionId !== current.encounter.sessionId) throw new RangeError('Fishing session ID mismatch');
  return nowMs >= current.openedAtMs + (current.encounter.version === FISHING_V20 ? 195_000 : SESSION_LEASE_MS) ? settle(current, 'expired') : current;
}

export interface FishingCheckpoint {
  readonly sessionId: string;
  readonly throughTick: number;
  /** New change tuples after the last acknowledged tick. */
  readonly changes: readonly FishingInputChange[];
}

export function applyFishingCheckpoint(
  actor: FishingActor, session: FishingAuthoritySession, rawCheckpoint: unknown, nowMs: number,
): FishingAuthoritySession {
  if (typeof rawCheckpoint !== 'object' || rawCheckpoint === null || Array.isArray(rawCheckpoint)) {
    throw new RangeError('Invalid fishing checkpoint');
  }
  const keys = Object.keys(rawCheckpoint);
  if (keys.length !== 3 || !keys.includes('sessionId') || !keys.includes('throughTick') || !keys.includes('changes')) {
    throw new RangeError('Invalid fishing checkpoint fields');
  }
  const checkpoint = rawCheckpoint as FishingCheckpoint;
  const current = resumeFishingSession(actor, session, checkpoint.sessionId, nowMs);
  if (current.receipt) return current;
  if (!Array.isArray(checkpoint.changes) || checkpoint.changes.length > fishingReplayLimit(current.encounter.version) ||
      !Number.isInteger(checkpoint.throughTick) || checkpoint.throughTick < 1 ||
      checkpoint.changes.some((change) => !Array.isArray(change) || !Number.isInteger(change[0]))) {
    throw new RangeError('Invalid fishing checkpoint');
  }
  if (checkpoint.throughTick <= current.state.tick) {
    const acknowledged = new Map(current.replay.map((change) => [change[0], change]));
    if (checkpoint.changes.some((change) => change[0] > checkpoint.throughTick ||
        JSON.stringify(acknowledged.get(change[0])) !== JSON.stringify(change))) {
      throw new RangeError('Fishing checkpoint differs from the acknowledged input');
    }
    return current;
  }
  if (checkpoint.changes.some((change) => change[0] <= current.state.tick)) throw new RangeError('Fishing checkpoint rewrites known input');
  const changes = [...current.replay, ...checkpoint.changes];
  const elapsed = clamp(1 + Math.floor((nowMs - current.openedAtMs) * FISHING_HZ / 1000), 0, fishingReplayLimit(current.encounter.version));
  const state = replayFishingState(current.encounter, {
    version: current.encounter.version, sessionId: checkpoint.sessionId, endTick: checkpoint.throughTick, changes,
  }, elapsed);
  if (!state) throw new RangeError('Invalid fishing input sequence or elapsed time');
  const next = { ...current, state, replay: changes };
  const outcome = fishingOutcome(state, current.encounter);
  return outcome ? settle(next, 'finished', outcome) : next;
}

export function cancelFishingSession(
  actor: FishingActor, session: FishingAuthoritySession, sessionId: string, nowMs: number,
): FishingAuthoritySession {
  return settle(resumeFishingSession(actor, session, sessionId, nowMs), 'canceled');
}
