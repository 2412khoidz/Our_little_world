import type { FishingState } from '../../shared/fishing/progression/engine';
import type { Facing8 } from '../../shared/movement/facing8';
import { cardinalFromFacing8 } from '../../shared/movement/facing8';

export const fishingGrip = {
  right: [6, -14], left: [-6, -14], up: [4, -15], down: [5, -13],
} as const;

// Angles trace the anticipation, release and recovery silhouettes in the Ranch cast strips.
export const castAngles = [-2.45, -1.98, -.88, -.42] as const;

export function fishingPose(state: FishingState, terminalMs = 0, cancelled = false) {
  if (cancelled) return terminalMs < 250 ? 'cancel' : 'recovery';
  if (state.phase === 'landed') return terminalMs < 430 ? 'lift' : 'presentation';
  if (state.phase === 'escaped') return terminalMs < 420 ? 'escape' : 'recovery';
  if (state.phase === 'equipment_failure') {
    if (terminalMs >= 600) return 'recovery';
    return state.failure === 'rod_break' ? 'rod-break' : state.failure === 'line_snap' ? 'line-break' : 'escape';
  }
  if (state.phase === 'prepare') return 'equipped';
  if (state.phase === 'cast') return state.phaseTicks < 8 ? 'wind-up' : state.phaseTicks < 13 ? 'release' : 'flight';
  if (state.phase === 'waiting') return state.waitElapsed < 14 ? 'landing' : 'waiting';
  if (state.phase !== 'fight') return state.phase === 'hook' && state.stageIndex > 0 ? 'fight' : state.phase;
  const tension = state.activity?.mode === 'tension' ? state.activity.state : null;
  if (tension?.zone === 'overload') return 'danger';
  if (tension && ['warning', 'struggle', 'dive', 'final'].includes(tension.fight.phase)) return 'pull';
  return state.controls.action ? 'reel' : 'fight';
}

export function fishingDirection(facing: Facing8) {
  return cardinalFromFacing8(facing);
}
