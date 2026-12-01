import { deriveSeed } from '../../rng';
import { FISHING_V20, FISHING_V21, fishingRodStats, v19CatchPoints } from './balanceV19';
import { FISHING_V9 } from './balanceV9';
import { startSidePressure, stepSidePressure, type SidePressureState } from './sidePressure';
import { startV19Tension, stepV19Tension, v19TensionParameters, type V19TensionState } from './tensionV19';
import { HOOKS, LINES } from './catalog';
import { fishingBaitCharge } from './baitUse';
import { clamp, FISHING_HZ, fishingTickLimit, type FishingEncounter } from './encounter';
import { castMeter, createPrecision, stepPrecision, type PrecisionState } from './precision';
import { createTension, stepTension, type TensionFailure, type TensionState } from './tension';
import { createTracking, stepTracking, type TrackingState } from './tracking';
import { createUnderwater, stepUnderwater, type UnderwaterState } from './underwater';
import { fishingV10Band } from './balanceV10';
import { startFishManeuver, tickFishManeuver, type FishManeuver } from './fishManeuver';

export const STEER_SCALE = 255;
export interface FishingControls {
  readonly action: boolean;
  readonly x: number;
  readonly y: number;
}

export const NEUTRAL_CONTROLS: FishingControls = { action: false, x: 128, y: 23 };
export type FishingPhase = 'prepare' | 'cast' | 'waiting' | 'nibble' | 'bite' | 'hook' | 'fight' | 'landed' | 'escaped' | 'equipment_failure';
type FishingFailure = TensionFailure | 'early_hook' | 'missed_bite' | 'lost_tracking' | 'missed_timing' | 'spooked' | 'maneuver_escape' | 'gear_overload' | 'depth_limit' | 'timeout';

export type FishingActivity =
  | { readonly mode: 'relaxed'; readonly progress: number }
  | { readonly mode: 'precision'; readonly state: PrecisionState }
  | { readonly mode: 'tracking'; readonly state: TrackingState }
  | { readonly mode: 'tension'; readonly state: TensionState }
  | { readonly mode: 'side'; readonly state: SidePressureState }
  | { readonly mode: 'surge'; readonly state: V19TensionState }
  | { readonly mode: 'underwater'; readonly state: UnderwaterState };

export interface FishingState {
  readonly tick: number;
  readonly phase: FishingPhase;
  readonly phaseTicks: number;
  readonly controls: FishingControls;
  readonly castAccuracy: number;
  readonly castDistance: number;
  readonly waitElapsed: number;
  readonly missedBites?: number;
  readonly relaxedReadyAt?: number;
  readonly stageIndex: number;
  readonly maneuver?: FishManeuver;
  readonly stageManeuvers?: number;
  readonly counters?: number;
  readonly slipped?: number;
  readonly counterCue?: { readonly until: number; readonly success: boolean };
  readonly activity: FishingActivity | null;
  readonly wear: number;
  readonly failure: FishingFailure | null;
  readonly castCommitted: boolean;
}

export function createFishingState(): FishingState {
  return {
    tick: 0, phase: 'prepare', phaseTicks: 0, controls: NEUTRAL_CONTROLS, castAccuracy: 0, castDistance: 0,
    waitElapsed: 0, stageIndex: 0, activity: null, wear: 0, failure: null, castCommitted: false,
  };
}

export function isFishingTerminal(state: FishingState): boolean {
  return state.phase === 'landed' || state.phase === 'escaped' || state.phase === 'equipment_failure';
}

function transition(state: FishingState, phase: FishingPhase, failure: FishingFailure | null = null): FishingState {
  return { ...state, phase, phaseTicks: 0, failure };
}

function beginActivity(state: FishingState, encounter: FishingEncounter): FishingState {
  let activity: FishingActivity;
  const mode = encounter.stages[state.stageIndex];
  switch (mode) {
    case 'relaxed': activity = { mode: 'relaxed', progress: 0 }; break;
    case 'precision': activity = { mode: 'precision', state: createPrecision(encounter, state.castAccuracy) }; break;
    case 'tracking': activity = encounter.version >= FISHING_V20
      ? { mode: 'side', state: startSidePressure(encounter) }
      : { mode: 'tracking', state: createTracking(encounter) }; break;
    case 'tension': activity = encounter.version >= FISHING_V20
      ? { mode: 'surge', state: startV19Tension(deriveSeed(encounter.seed, 'rb-donor', 'tension', state.stageIndex), v19TensionParameters(encounter)) }
      : { mode: 'tension', state: createTension(encounter, state.wear) }; break;
    case 'underwater': activity = { mode: 'underwater', state: createUnderwater(encounter, state.wear) }; break;
    default: throw new RangeError('Missing fishing encounter stage');
  }
  return { ...transition(state, 'fight'), activity,
    ...(encounter.version >= 10 ? { stageManeuvers: 0, maneuver: undefined, counterCue: undefined } : {}) };
}

function advanceFishingStage(state: FishingState, encounter: FishingEncounter): FishingState {
  const stageIndex = state.stageIndex + 1;
  if (stageIndex >= encounter.stages.length) return transition(state, 'landed');
  return transition({ ...state, stageIndex, activity: null }, 'hook');
}

function tickActivity(
  state: FishingState, encounter: FishingEncounter, pressed: boolean, controls: FishingControls,
): FishingState {
  const activity = state.activity;
  if (!activity) throw new Error('Fishing fight has no activity');
  const v19 = encounter.version >= FISHING_V20;
  if (activity.mode === 'side') {
    const side = stepSidePressure(activity.state, encounter, controls);
    const wear = Math.min(encounter.equipment.durability, state.wear + (.028 + .065 * encounter.strength + .09 * side.load) / FISHING_HZ);
    const next = { ...state, wear, activity: { mode: 'side' as const, state: side } };
    if (wear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
    if (side.result === 'escaped') return transition(next, side.failure === 'gear_overload' ? 'equipment_failure' : 'escaped', side.failure);
    return side.result === 'landed' ? advanceFishingStage(next, encounter) : next;
  }
  if (activity.mode === 'surge') {
    const surge = stepV19Tension(activity.state, v19TensionParameters(encounter), controls.action);
    const wear = Math.min(encounter.equipment.durability, state.wear + (.028 + .05 * encounter.strength) / FISHING_HZ);
    const next = { ...state, wear, activity: { mode: 'surge' as const, state: surge } };
    if (surge.result === 'line_snap') return transition(next, 'equipment_failure', 'line_snap');
    if (wear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
    if (surge.result === 'escaped') return transition(next, 'escaped', 'slack');
    if (surge.result === 'timeout') return transition(next, 'escaped', 'timeout');
    return surge.result === 'landed' ? advanceFishingStage(next, encounter) : next;
  }
  const v9 = encounter.version >= 9;
  const v10 = encounter.version >= 10;
  const inReelFight = activity.mode === 'tracking' || activity.mode === 'tension';
  const stageSeconds = v19 && activity.mode === 'relaxed' ? 16 : v19 && activity.mode === 'underwater' ? 80
    : v10 && inReelFight ? fishingV10Band(encounter).stageSeconds : FISHING_V9.stageSeconds[activity.mode];
  if (v9 && state.phaseTicks > stageSeconds * FISHING_HZ) return transition(state, 'escaped', 'timeout');
  if (v10 && inReelFight) {
    const attempts = state.stageManeuvers ?? 0;
    const rarity = encounter.fish.rarity;
    const needsCounter = rarity === 'rare' || rarity === 'epic' || rarity === 'legendary';
    const progress = activity.state.progress;
    const secondAttempt = rarity !== 'rare' || (state.slipped ?? 0) > 0;
    if (state.maneuver) {
      const { next, success } = tickFishManeuver(state.maneuver, controls.action);
      if (success === null) return { ...state, maneuver: next };
      const slipped = (state.slipped ?? 0) + Number(!success);
      if (!success && slipped >= 2) return transition({ ...state, maneuver: undefined, slipped }, 'escaped', 'maneuver_escape');
      const earned = clamp(progress + (success ? .115 : -.22), .04, .94);
      const resumed: FishingActivity = activity.mode === 'tension'
        ? { mode: 'tension', state: { ...activity.state, progress: earned } }
        : { mode: 'tracking', state: { ...activity.state, progress: earned } };
      return { ...state, maneuver: undefined, slipped, counters: (state.counters ?? 0) + Number(success),
        counterCue: { success, until: state.tick + 46 }, activity: resumed };
    }
    if (needsCounter && ((attempts === 0 && progress >= .44) || (attempts === 1 && secondAttempt && progress >= .76))) {
      return { ...state, stageManeuvers: attempts + 1, maneuver: startFishManeuver(encounter.fish.behavior,
        attempts === 0 ? 0 : 1, activity.state.fight.direction), counterCue: undefined };
    }
  }
  const normalWear = Math.min(encounter.equipment.durability, state.wear + (.028 + .050 * encounter.strength) / FISHING_HZ);
  switch (activity.mode) {
    case 'relaxed': {
      const rod = fishingRodStats(encounter.equipment.rod, encounter.version);
      const relaxedSeconds = encounter.version >= FISHING_V21 ? Math.max(5, 9 / (rod.reelSpeed / .77) ** .8)
        : v19 ? (encounter.fish.rarity === 'common' ? 9 : 10.8) : 1;
      const progress = clamp(state.phaseTicks / (FISHING_HZ * relaxedSeconds));
      const next = { ...state, activity: { ...activity, progress }, wear: normalWear };
      if (normalWear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
      return progress >= 1 ? advanceFishingStage(next, encounter) : next;
    }
    case 'precision': {
      const timed = stepPrecision(activity.state, pressed, v9);
      const next = { ...state, activity: { ...activity, state: timed }, wear: normalWear };
      if (normalWear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
      if (timed.bar.phase === 'landed') return advanceFishingStage(next, encounter);
      return timed.bar.phase === 'escaped' ? transition(next, 'escaped', 'missed_timing') : next;
    }
    case 'tracking': {
      const tracked = stepTracking(activity.state, encounter, controls.action);
      const next = { ...state, activity: { ...activity, state: tracked }, wear: normalWear };
      if (normalWear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
      if (tracked.progress >= 1) return advanceFishingStage(next, encounter);
      return (v9 ? (tracked.escapeRisk ?? 0) >= 1 : tracked.zeroTicks >= 108) ? transition(next, 'escaped', 'lost_tracking') : next;
    }
    case 'tension': {
      const reeled = stepTension(activity.state, encounter, controls.action);
      const next = { ...state, activity: { ...activity, state: reeled }, wear: reeled.wear };
      if (reeled.failure) return transition(next, reeled.failure === 'slack' ? 'escaped' : 'equipment_failure', reeled.failure);
      return reeled.progress >= 1 ? advanceFishingStage(next, encounter) : next;
    }
    case 'underwater': {
      const steered = stepUnderwater(activity.state, encounter, { x: controls.x / STEER_SCALE, y: controls.y / STEER_SCALE });
      const next = { ...state, activity: { ...activity, state: steered }, wear: steered.wear };
      if (steered.wear >= encounter.equipment.durability) return transition(next, 'equipment_failure', 'rod_break');
      const line = LINES[encounter.equipment.line];
      const hook = HOOKS[encounter.equipment.hook];
      const contactLimit = v19 ? 3 + Number(hook.grip >= .75) + Number(line.capacity >= 1.14 || line.elastic > .65)
        + 2 * Number(line.capacity >= 1.23 && hook.reach >= .85) : 3;
      if (steered.contacts >= contactLimit) return transition(next, 'equipment_failure', 'hook_failure');
      if (v9 && (steered.wariness ?? 0) >= 1) return transition(next, 'escaped', 'spooked');
      if (v19) {
        if ((steered.tackleLoad ?? 0) >= 1) return transition(next, 'equipment_failure', 'gear_overload');
        if ((steered.strain ?? 0) >= 1) return transition(next, 'escaped', 'lost_tracking');
        if ((steered.depthStrain ?? 0) >= 1) return transition(next, 'escaped', 'depth_limit');
      }
      return steered.latched && steered.hook.y <= .095 && (!v19 || ((steered.liftWork ?? 0) >= 1 && steered.fish.y < .19))
        ? advanceFishingStage(next, encounter) : next;
    }
  }
}

export function stepFishing(old: FishingState, encounter: FishingEncounter, controls: FishingControls): FishingState {
  if (isFishingTerminal(old)) return old;
  const pressed = controls.action && !old.controls.action;
  const relaxedRetry = encounter.version >= 9 && encounter.mode === 'relaxed';
  let next: FishingState = { ...old, tick: old.tick + 1, phaseTicks: old.phaseTicks + 1, controls };
  if (next.tick >= fishingTickLimit(encounter.version) && !(encounter.version >= FISHING_V20 && old.phase === 'fight' && old.activity?.mode === 'side' && next.tick < 180 * FISHING_HZ)) return transition(next, 'escaped', 'timeout');

  switch (old.phase) {
    case 'prepare':
      if (encounter.version >= 9 && next.phaseTicks >= 8 * FISHING_HZ) return transition(next, 'escaped', 'timeout');
      return pressed ? transition(next, 'cast') : next;
    case 'cast': {
      if (encounter.mode === 'precision' && old.phaseTicks < 220 && !pressed) return next;
      if (encounter.mode !== 'precision' && next.phaseTicks < 28) return next;
      const rod = fishingRodStats(encounter.equipment.rod, encounter.version);
      const distance = encounter.mode === 'precision' ? castMeter(old.phaseTicks) * rod.range : encounter.depth;
      const accuracy = clamp(1 - Math.abs(distance - encounter.depth) * 3.2);
      next = { ...next, castCommitted: true, castDistance: distance, castAccuracy: accuracy };
      return encounter.mode === 'underwater' ? beginActivity(next, encounter) : transition(next, 'waiting');
    }
    case 'waiting':
    case 'nibble': {
      next = { ...next, waitElapsed: old.waitElapsed + 1 };
      if (relaxedRetry && pressed) next = { ...next, relaxedReadyAt: next.tick + FISHING_V9.relaxedResetTicks };
      if (old.phase === 'nibble' && pressed && !relaxedRetry) return transition(next, 'escaped', 'early_hook');
      const biteAt = encounter.waitTicks + (old.missedBites ? FISHING_V9.relaxedBiteRetryTicks : 0);
      if (next.waitElapsed >= biteAt) return transition(next, 'bite');
      if (encounter.nibbles.includes(next.waitElapsed)) return transition(next, 'nibble');
      if (old.phase === 'nibble' && next.phaseTicks >= 19) return transition(next, 'waiting');
      return next;
    }
    case 'bite':
      if (pressed && (!relaxedRetry || next.tick >= (old.relaxedReadyAt ?? 0))) return transition(next, 'hook');
      if (pressed && relaxedRetry) next = { ...next, relaxedReadyAt: next.tick + FISHING_V9.relaxedResetTicks };
      if (next.phaseTicks < encounter.biteTicks) return next;
      if (relaxedRetry && !old.missedBites) {
        return transition({ ...next, missedBites: 1 }, 'waiting');
      }
      return transition(next, 'escaped', 'missed_bite');
    case 'hook':
      return next.phaseTicks >= 17 ? beginActivity(next, encounter) : next;
    case 'fight':
      return tickActivity(next, encounter, pressed, controls);
    default:
      return next;
  }
}

export interface FishingOutcome {
  readonly sessionId: string;
  readonly rodInstanceId: string;
  readonly fishSku: string | null;
  readonly quantity: 0 | 1;
  readonly quality?: 'silver';
  readonly catchPoints?: number;
  readonly baitUnits: 0 | 1;
  readonly baitWear?: 1;
  readonly lineBroken: boolean;
  readonly hookBroken: boolean;
  readonly remainingDurability: number;
  readonly wear: number;
  readonly failure: FishingFailure | null;
}

export function fishingSilverCatch(state: FishingState): boolean {
  return state.phase === 'landed' && (state.counters ?? 0) > 0 && !state.slipped;
}

export function fishingOutcome(state: FishingState, encounter: FishingEncounter): FishingOutcome | null {
  if (!isFishingTerminal(state)) return null;
  const landed = state.phase === 'landed';
  return {
    sessionId: encounter.sessionId,
    rodInstanceId: encounter.equipment.rodInstanceId,
    fishSku: landed ? encounter.fish.sku : null,
    quantity: landed ? 1 : 0,
    ...(landed && encounter.version === FISHING_V20 ? { catchPoints: v19CatchPoints(encounter.fish, encounter.sizeCm, encounter.stages) } : {}),
    ...(fishingSilverCatch(state) ? { quality: 'silver' as const } : {}),
    ...(state.castCommitted ? fishingBaitCharge(encounter.equipment.bait, encounter.version) : { baitUnits: 0 as const }),
    lineBroken: state.failure === 'line_snap',
    hookBroken: state.failure === 'hook_failure',
    remainingDurability: Math.max(0, encounter.equipment.durability - state.wear),
    wear: state.wear,
    failure: state.failure,
  };
}
