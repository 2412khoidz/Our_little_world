import { FISHING_V20 } from './balanceV19';
import type { FishingEncounter } from './encounter';
import { fishingTickLimit, FISHING_HZ, FISHING_SIM_VERSION } from './encounter';
import {
  createFishingState, fishingOutcome, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, STEER_SCALE,
  type FishingControls, type FishingOutcome, type FishingState,
} from './engine';

/** Each change is applied before the indicated 1-based tick, then held. */
export type FishingInputChange = readonly [tick: number, action: 0 | 1, x: number, y: number];

export const fishingReplayLimit = (version: number) => version >= FISHING_V20 ? 180 * FISHING_HZ : fishingTickLimit(version);

export interface FishingReplay {
  readonly version: number;
  readonly sessionId: string;
  readonly endTick: number;
  readonly changes: readonly FishingInputChange[];
}

function validChange(change: unknown, after: number, end: number): change is FishingInputChange {
  if (!Array.isArray(change) || change.length !== 4) return false;
  const [tick, action, x, y] = change;
  return Number.isInteger(tick) && tick > after && tick <= end && (action === 0 || action === 1)
    && Number.isInteger(x) && x >= 0 && x <= STEER_SCALE && Number.isInteger(y) && y >= 0 && y <= STEER_SCALE;
}

export function fishingInputChange(tick: number, current: FishingControls, next: FishingControls): FishingInputChange | null {
  if (current.action === next.action && current.x === next.x && current.y === next.y) return null;
  return [tick, next.action ? 1 : 0, next.x, next.y];
}

/** The caller authenticates the server-owned encounter and supplies its elapsed tick budget. */
export function replayFishingState(
  encounter: FishingEncounter, replay: FishingReplay, elapsedTickBudget: number,
): FishingState | null {
  if (!replay || (replay.version !== 7 && replay.version !== 8 && replay.version !== 9 && replay.version !== 10 && replay.version !== 11 && replay.version !== FISHING_V20 && replay.version !== FISHING_SIM_VERSION) || encounter.version !== replay.version ||
      replay.sessionId !== encounter.sessionId || !Number.isSafeInteger(elapsedTickBudget) ||
      !Number.isInteger(replay.endTick) || replay.endTick < 1 ||
      replay.endTick > Math.min(fishingReplayLimit(encounter.version), elapsedTickBudget) ||
      !Array.isArray(replay.changes) || replay.changes.length > replay.endTick) return null;

  let last = 0;
  let previous: FishingControls = NEUTRAL_CONTROLS;
  for (const change of replay.changes) {
    if (!validChange(change, last, replay.endTick)) return null;
    const [tick, action, x, y] = change;
    if (!encounter.stages.includes('underwater') && !(encounter.version >= FISHING_V20 && encounter.stages.includes('tracking'))
      && (x !== NEUTRAL_CONTROLS.x || y !== NEUTRAL_CONTROLS.y)) return null;
    const next = { action: action === 1, x, y };
    if (!fishingInputChange(tick, previous, next)) return null;
    previous = next;
    last = tick;
  }

  let state = createFishingState();
  let controls = NEUTRAL_CONTROLS;
  let index = 0;
  for (let tick = 1; tick <= replay.endTick; tick++) {
    const change = replay.changes[index];
    if (change?.[0] === tick) {
      if (encounter.version >= FISHING_V20 && state.phase === 'fight' && state.activity?.mode === 'side' && change[3] !== NEUTRAL_CONTROLS.y) return null;
      controls = { action: change[1] === 1, x: change[2], y: change[3] };
      index++;
    }
    state = stepFishing(state, encounter, controls);
    if (isFishingTerminal(state) && tick < replay.endTick) return null;
  }
  return state;
}

export function replayFishing(encounter: FishingEncounter, replay: FishingReplay, elapsedTickBudget: number):
  { state: FishingState; outcome: FishingOutcome } | null {
  const state = replayFishingState(encounter, replay, elapsedTickBudget);
  if (!state) return null;
  const outcome = fishingOutcome(state, encounter);
  return outcome ? { state, outcome } : null;
}
