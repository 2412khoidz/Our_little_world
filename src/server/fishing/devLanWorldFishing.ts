import {
  getPhysicalCatalog, PhysicalInventoryEdit, physicalSlots, readPhysicalContainer, type PhysicalInventory,
} from '../../shared/inventory/physicalInventory';
import { creditPhysicalReward } from '../../shared/inventory/physicalInventoryLifecycle';
import type { InventoryCatalogItem } from '../../shared/inventory/inventoryTypes';
import type { FurniturePlacement } from '../../shared/types';
import type { WorldConditions } from '../../shared/world/worldRules';
import { BAITS, HOOKS, LINES, RODS } from '../../shared/fishing/progression/catalog';
import { FISHING_LURE_USES } from '../../shared/fishing/progression/baitUse';
import type { FishingEncounter } from '../../shared/fishing/progression/encounter';
import { resolvePhysicalFishingLoadout } from './physicalFishingLoadout';
import { fishingEnvironmentAt, resolveFishingSite, type FishingPosition } from './devLanFishingSite';
import { resumeFishingSession, type FishingAuthoritySession } from './progressionAuthority';
import { applyWorldFishingRequest, type FishingGearSelection, type WorldFishingTransaction } from './worldFishingService';

type CastReceipt = NonNullable<ReturnType<WorldFishingTransaction['findCast']>>;
type Reservation = { gear: FishingGearSelection; mapId: string; point: { x: number; y: number } };
type JournalEntry = { count: number; firstAtMs: number };
type AnglerRecord = {
  currentId?: string;
  sessions: Record<string, FishingAuthoritySession>;
  casts: Record<string, CastReceipt>;
  reservations: Record<string, Reservation>;
  journal: Record<string, JournalEntry>;
};
export type FishingWorldRecord = Record<string, AnglerRecord>;

const snapshot = (session: FishingAuthoritySession) => ({ encounter: session.encounter, state: session.state, receipt: session.receipt });

/** Transaction-local drafts. The caller holds the shared INV.2 queue and commits both drafts in one save. */
export async function runDevLanWorldFishing(input: {
  worldId: string; userId: string; nowMs: number; body: unknown;
  record?: FishingWorldRecord; inventory: PhysicalInventory; entries: readonly InventoryCatalogItem[];
  position: FishingPosition | null; placements: readonly FurniturePlacement[];
  conditions: () => WorldConditions;
}) {
  const { worldId, userId, nowMs } = input;
  const catalog = getPhysicalCatalog(input.entries);
  const source = input.record ?? {};
  let record = source;
  let inventory = input.inventory;
  const committedPhases: ({ session: FishingAuthoritySession } & Pick<Reservation, 'mapId' | 'point'>)[] = [];
  const editAngler = (id: string, old?: AnglerRecord) => {
    if (record === source) record = { ...source };
    return record[id] = { ...old, sessions: { ...old?.sessions }, casts: { ...old?.casts },
      reservations: { ...old?.reservations }, journal: { ...old?.journal } };
  };

  function settle(anglerId: string, angler: AnglerRecord, receipt: NonNullable<FishingAuthoritySession['receipt']>, encounter: FishingEncounter) {
    const sessionId = encounter.sessionId;
    const reservation = angler.reservations[sessionId];
    if (!reservation) throw new Error('Thiếu thông tin đồ câu đang giữ.');
    const { outcome } = receipt;
    const edit = new PhysicalInventoryEdit(inventory, anglerId, catalog, true);
    const bag = edit.edit('backpack');
    for (const [type, slot] of Object.entries(reservation.gear)) {
      const stack = bag.slots[slot.index];
      if (!stack || stack.id !== slot.stackId || stack.metadata?.fishingSessionId !== sessionId) throw new Error('Đồ câu đã bị thay đổi trong lượt.');
      const metadata = { ...stack.metadata };
      delete metadata.reserved;
      delete metadata.fishingSessionId;
      let consume = (type === 'bait' && outcome.baitUnits > 0) || (type === 'line' && outcome.lineBroken) || (type === 'hook' && outcome.hookBroken);
      if (type === 'bait' && outcome.baitWear) {
        metadata.durability = (metadata.durability ?? FISHING_LURE_USES) - outcome.baitWear;
        consume = metadata.durability <= 0;
      }
      if (type === 'rod') {
        if ((metadata.instanceId ?? stack.id) !== outcome.rodInstanceId) throw new Error('Đã thay cần câu trong lượt.');
        metadata.durability = outcome.remainingDurability;
      }
      const released = { ...stack, metadata: Object.keys(metadata).length ? metadata : undefined };
      bag.slots[slot.index] = released;
      if (consume) edit.take(bag, slot.index, released, 1);
    }
    if (outcome.fishSku && outcome.quantity) {
      const fish = { id: edit.newId(), itemSku: outcome.fishSku, qty: outcome.quantity, quality: outcome.quality ?? 'normal' as const };
      const overflow = creditPhysicalReward(edit, fish);
      if (overflow && edit.insert(edit.edit('overflow'), overflow) !== overflow.qty) throw new Error('Không thể chuyển cá vào Đồ giữ hộ.');
      const previous = angler.journal[outcome.fishSku];
      angler.journal[outcome.fishSku] = { count: (previous?.count ?? 0) + outcome.quantity, firstAtMs: previous?.firstAtMs ?? nowMs };
    }
    inventory = edit.finish();
    delete angler.reservations[sessionId];
  }

  // Settle abandoned leases before returning inventory or accepting another inventory action.
  for (const [id, old] of Object.entries(source)) {
    const current = old.currentId && old.sessions[old.currentId];
    if (!current || current.receipt) continue;
    const next = resumeFishingSession({ worldId, anglerId: id }, current, current.encounter.sessionId, nowMs);
    if (next.receipt) {
      const angler = editAngler(id, old);
      const site = angler.reservations[next.encounter.sessionId];
      settle(id, angler, next.receipt, next.encounter);
      angler.sessions[next.encounter.sessionId] = next;
      if (site) committedPhases.push({ session: next, mapId: site.mapId, point: site.point });
    }
  }

  let data: unknown;
  if (input.body === null) {
    const angler = record[userId];
    const current = angler?.currentId && angler.sessions[angler.currentId];
    const bag = readPhysicalContainer(inventory, 'backpack', userId);
    const owned = physicalSlots(bag);
    data = { session: current && !current.receipt ? snapshot(current) : null,
      journal: angler?.journal ?? {},
      equipment: owned.filter(({ stack }) => [RODS, LINES, HOOKS, BAITS].some((items) => Object.hasOwn(items, stack.itemSku)))
        .map(({ index, stack }) => ({
          index, stackId: stack.id, sku: stack.itemSku, qty: stack.qty,
          durability: stack.metadata?.durability, quality: stack.quality,
          reserved: Boolean(stack.metadata?.reserved),
          protected: Boolean(bag.locked[index] || stack.favorite),
        })) };
  } else {
    data = await applyWorldFishingRequest({ async transact(_actor, run) {
      const angler = editAngler(userId, record[userId]);
      let staged: Reservation | undefined;
      let settlementSite: Reservation | undefined;
      return run({
        current: () => (angler.currentId ? angler.sessions[angler.currentId] : null) ?? null,
        findCast: (id) => angler.casts[id] ?? null,
        findSession: (id) => angler.sessions[id] ?? null,
        reserveCast(cast) {
          const { loadout, reservation } = resolvePhysicalFishingLoadout(inventory, userId, cast.gear);
          const site = resolveFishingSite(input.position, nowMs, cast.location, RODS[loadout.rod].range, input.placements, cast.target, cast.depth);
          staged = { gear: reservation, mapId: site.mapId, point: site.point };
          return { location: cast.location, depth: site.depth, environment: fishingEnvironmentAt(input.conditions()), equipment: loadout };
        },
        attachReservation(id) {
          if (!staged) throw new Error('Chưa giữ đồ câu.');
          const edit = new PhysicalInventoryEdit(inventory, userId, catalog, false);
          for (const slot of Object.values(staged.gear)) {
            const { container, stack } = edit.source({ container: 'backpack', index: slot.index }, slot.stackId, 1, true);
            container.slots[slot.index] = { ...stack, metadata: { ...stack.metadata, reserved: true, fishingSessionId: id } };
          }
          inventory = edit.finish();
          angler.reservations[id] = staged;
          angler.currentId = id;
        },
        saveSession(session) {
          const id = session.encounter.sessionId;
          const previous = angler.sessions[id];
          angler.sessions[id] = session;
          const site = angler.reservations[id] ?? settlementSite;
          if (site && (session.state.phase !== previous?.state.phase || session.receipt !== previous?.receipt)) {
            committedPhases.push({ session, mapId: site.mapId, point: site.point });
          }
        },
        saveCast(id, receipt) { angler.casts[id] = receipt; },
        settle(receipt, encounter) {
          settlementSite = angler.reservations[encounter.sessionId];
          settle(userId, angler, receipt, encounter);
        },
      });
    } }, { worldId, anglerId: userId }, input.body, nowMs);
  }
  return { data, record, inventory, committedPhases };
}
