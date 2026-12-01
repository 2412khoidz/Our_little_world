import { z } from 'zod';
import {
  applyFishingCheckpoint, cancelFishingSession, FISHING_CAST_COOLDOWN_MS, resumeFishingSession, startFishingSession,
  type FishingAuthoritySession,
} from './progressionAuthority';
import { BAITS, FISHING_LOCATIONS } from '../../shared/fishing/progression/catalog';
import type { FishingCastContext, FishingEncounter } from '../../shared/fishing/progression/encounter';
import { FISHING_SIM_VERSION } from '../../shared/fishing/progression/encounter';
import { fishingReplayLimit } from '../../shared/fishing/progression/replay';
import { STEER_SCALE, type FishingState } from '../../shared/fishing/progression/engine';

type Actor = Pick<FishingCastContext, 'worldId' | 'anglerId'>;
type CastContext = Omit<FishingCastContext, 'seed' | 'sessionId' | 'worldId' | 'anglerId'> & { depth?: number };
type Receipt = NonNullable<FishingAuthoritySession['receipt']>;

const slot = z.strictObject({ index: z.number().int().nonnegative(), stackId: z.string().min(1).max(128) });
const location = z.enum(Object.keys(FISHING_LOCATIONS) as [keyof typeof FISHING_LOCATIONS, ...(keyof typeof FISHING_LOCATIONS)[]]);
const id = z.uuid({ version: 'v4' });
const tick = z.number().int().min(1).max(fishingReplayLimit(FISHING_SIM_VERSION));
const coordinate = z.number().int().min(0).max(STEER_SCALE);
const requestSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cast'), castId: id, location, depth: z.number().min(0).max(1),
    target: z.strictObject({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() }).optional(),
    gear: z.strictObject({ rod: slot, line: slot, hook: slot, bait: slot.optional() }),
    licensedBait: z.enum(Object.keys(BAITS) as [keyof typeof BAITS, ...(keyof typeof BAITS)[]]).optional() }),
  z.strictObject({ kind: z.literal('checkpoint'), sessionId: id, throughTick: tick,
    changes: z.array(z.tuple([tick, z.union([z.literal(0), z.literal(1)]), coordinate, coordinate])).max(96) }),
  z.strictObject({ kind: z.literal('resume'), sessionId: id }),
  z.strictObject({ kind: z.literal('cancel'), sessionId: id }),
]);

type Cast = Extract<z.output<typeof requestSchema>, { kind: 'cast' }>;
export type FishingGearSelection = Cast['gear'];
type CastReceipt = { fingerprint: string; sessionId: string };

/** The world backend supplies this transaction using its authenticated actor and inventory locks. */
export interface WorldFishingTransaction {
  /** The latest active or recently settled session, for resume and cast cooldown. */
  current(): FishingAuthoritySession | null;
  findCast(castId: string): CastReceipt | null;
  findSession(sessionId: string): FishingAuthoritySession | null;
  /** Validate world reach and the physical gear slots, then reserve gear and consumable bait. */
  reserveCast(cast: Cast): CastContext;
  /** Bind the staged physical reservations to the new authority session ID. */
  attachReservation(sessionId: string): void;
  saveSession(session: FishingAuthoritySession): void;
  saveCast(castId: string, receipt: CastReceipt): void;
  /** Insert receipt once, apply wear and rewards (using overflow if needed), update journal, release gear. */
  settle(receipt: Receipt, encounter: FishingEncounter): void;
}

export interface WorldFishingRepository {
  /** Atomic across all methods above. Authenticate membership and serialize writes before invoking run. */
  transact<T>(actor: Actor, run: (tx: WorldFishingTransaction) => T): Promise<T>;
}

export interface WorldFishingSnapshot {
  encounter: FishingEncounter;
  state: FishingState;
  walletCoins?: number;
  baitFee?: number;
  receipt: FishingAuthoritySession['receipt'];
}

function persist(tx: WorldFishingTransaction, previous: FishingAuthoritySession | null, next: FishingAuthoritySession) {
  if (next === previous) return;
  if (next.receipt && !previous?.receipt) tx.settle(next.receipt, next.encounter);
  tx.saveSession(next);
}

function snapshot(session: FishingAuthoritySession): WorldFishingSnapshot {
  return { encounter: session.encounter, state: session.state, receipt: session.receipt };
}

/** Accepts player intent and input only; identity, clock, equipment and RNG come from the server. */
export async function applyWorldFishingRequest(repository: WorldFishingRepository, actor: Actor, raw: unknown, nowMs: number) {
  const request = requestSchema.parse(raw);
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw new RangeError('Invalid fishing clock');
  return repository.transact(actor, (tx) => {
    if (request.kind === 'cast') {
      const fingerprint = JSON.stringify(request);
      const previousCast = tx.findCast(request.castId);
      if (previousCast) {
        if (previousCast.fingerprint !== fingerprint) throw new RangeError('Fishing cast ID reused with different input');
        const saved = tx.findSession(previousCast.sessionId);
        if (!saved) throw new RangeError('Fishing cast record is missing its session');
        const next = resumeFishingSession(actor, saved, saved.encounter.sessionId, nowMs);
        persist(tx, saved, next);
        return snapshot(next);
      }
      const current = tx.current();
      if (current && !current.receipt) {
        const resumed = resumeFishingSession(actor, current, current.encounter.sessionId, nowMs);
        persist(tx, current, resumed);
        tx.saveCast(request.castId, { fingerprint, sessionId: resumed.encounter.sessionId });
        return snapshot(resumed);
      }
      // Ask the authority about cooldown before reserving another item or bait.
      if (current && nowMs < current.openedAtMs + FISHING_CAST_COOLDOWN_MS) {
        tx.saveCast(request.castId, { fingerprint, sessionId: current.encounter.sessionId });
        return snapshot(current);
      }
      const context = tx.reserveCast(request);
      const { depth, ...resolved } = context;
      const next = startFishingSession({ ...resolved, ...actor }, { location: request.location, depth: depth ?? request.depth }, current, nowMs);
      tx.attachReservation(next.encounter.sessionId);
      tx.saveSession(next);
      tx.saveCast(request.castId, { fingerprint, sessionId: next.encounter.sessionId });
      return snapshot(next);
    }
    const current = tx.findSession(request.sessionId);
    if (!current) throw new RangeError('Unknown fishing session');
    const next = request.kind === 'checkpoint'
      ? applyFishingCheckpoint(actor, current, { sessionId: request.sessionId, throughTick: request.throughTick, changes: request.changes }, nowMs)
      : request.kind === 'cancel'
        ? cancelFishingSession(actor, current, request.sessionId, nowMs)
        : resumeFishingSession(actor, current, request.sessionId, nowMs);
    persist(tx, current, next);
    return snapshot(next);
  });
}
