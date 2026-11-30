import { FISH_BEHAVIORS, FISHING_LOCATIONS, HOOKS, LINES, RODS } from './catalog';
import { clamp, FISHING_DT, V8_WINDOW_SCALE, type FishingEncounter } from './encounter';
import { initialFight, tickFight, type FightState } from './fight';
import { FISHING_V9 } from './balanceV9';
import { fishingV10Band, fishingV10Width } from './balanceV10';

export type TensionFailure = 'slack' | 'line_snap' | 'hook_failure' | 'rod_break';
export type TensionZone = 'slack' | 'safe' | 'overload';

const V7_WIDTH_MIN = .01125;
const V7_WIDTH_MAX = .205;
export const TENSION_SAFE_WIDTH_MIN = V7_WIDTH_MIN * V8_WINDOW_SCALE;
export const TENSION_SAFE_WIDTH_MAX = V7_WIDTH_MAX * V8_WINDOW_SCALE;

export interface TensionState {
  readonly fight: FightState;
  readonly tension: number;
  readonly low: number;
  readonly high: number;
  readonly progress: number;
  readonly stamina: number;
  readonly wear: number;
  readonly stress: number;
  readonly highRun: number;
  readonly slackRun: number;
  readonly hookStress: number;
  readonly dangerTicks: number;
  readonly zone: TensionZone;
  readonly lineLoad: number;
  readonly slackRisk: number;
  readonly failure: TensionFailure | null;
}

function tensionSafeBounds(encounter: FishingEncounter) {
  const base = clamp(encounter.safeWidth / 4, V7_WIDTH_MIN, V7_WIDTH_MAX) * (encounter.version === 7 ? 1 : V8_WINDOW_SCALE);
  const width = encounter.version >= 10 ? fishingV10Width(encounter, 'tension') : encounter.version >= 9 ? Math.max(FISHING_V9.tensionWidthFloor, base * FISHING_V9.tensionWidthScale) : base;
  return { low: .5 - width / 2, high: .5 + width / 2 };
}

export function createTension(encounter: FishingEncounter, wear: number): TensionState {
  const { low, high } = tensionSafeBounds(encounter);
  return {
    fight: initialFight(), tension: .5, low, high,
    progress: 0, stamina: encounter.initialStamina, wear, stress: 0, highRun: 0, slackRun: 0, hookStress: 0, dangerTicks: 0,
    zone: 'safe', lineLoad: 0, slackRisk: 0, failure: null,
  };
}

const GRACE_SECONDS = .32;

/** Hold/release and independent pull are adapted from OLW's MIT canvas-games tensionReelSim. */
export function stepTension(old: TensionState, encounter: FishingEncounter, holding: boolean): TensionState {
  const rod = RODS[encounter.equipment.rod];
  const line = LINES[encounter.equipment.line];
  const hook = HOOKS[encounter.equipment.hook];
  const fight = tickFight(old.fight, encounter, old.progress);
  const vigor = .52 + old.stamina * .48;
  const { low, high } = tensionSafeBounds(encounter);
  const current = FISHING_LOCATIONS[encounter.location].current;
  const traits = FISH_BEHAVIORS[encounter.fish.behavior];
  const phaseSurge = fight.phase === 'final' ? 1.57 : fight.phase === 'dive' ? 1.40 : fight.phase === 'struggle' ? 1.27
    : fight.phase === 'resistance' ? 1.08 : fight.phase === 'warning' ? .72 : fight.phase === 'exhaustion' ? .35
    : fight.phase === 'recovery' ? .65 : .82;
  const surgeResist = Math.max(.24, .70 - .28 * rod.flex - .16 * line.elastic);
  const pull = fight.load * encounter.strength * vigor * phaseSurge * (1 + .28 * traits.burst) * surgeResist / line.capacity;
  const rate = holding ? .44 + .11 * rod.reelSpeed : -.48 - .18 * line.elastic;
  const balance = encounter.version >= 10 ? fishingV10Band(encounter) : undefined;
  const tension = clamp(old.tension + FISHING_DT * (rate * (balance?.pace ?? 1) + pull * (balance?.pace ?? 1) + current * .09 - .07 * (old.tension - .5)));
  const zone: TensionZone = tension < low ? 'slack' : tension > high ? 'overload' : 'safe';
  const highRun = tension > high ? old.highRun + FISHING_DT : Math.max(0, old.highRun - FISHING_DT * 1.7);
  const slackRun = tension < low ? old.slackRun + FISHING_DT : Math.max(0, old.slackRun - FISHING_DT * 2.3);
  // After the grace period, brief overpressure ramps in before sustained load does full damage.
  const overloadRamp = clamp((highRun - GRACE_SECONDS) / .25);
  const overload = overloadRamp * Math.max(0, tension - high) / (1 - high);
  const stressRate = Math.max(0, overload) * (1.35 + 1.25 * encounter.strength) / line.capacity;
  const stress = Math.max(0, old.stress + FISHING_DT * (stressRate > 0 ? stressRate : -.48));
  const danger = tension < low || tension > high;
  const dangerTicks = old.dangerTicks + Number(danger);
  const baseWear = (.034 + .090 * encounter.strength * fight.load) * (holding ? 1 : .24);
  const stressWear = stressRate * (6.2 + 4.8 * encounter.strength) * (1 - .42 * rod.flex);
  const wear = Math.min(encounter.equipment.durability, old.wear + FISHING_DT * (baseWear + stressWear));
  const hookStress = Math.max(0, old.hookStress + FISHING_DT * (highRun > GRACE_SECONDS && fight.load > .62
    ? Math.max(0, fight.load * encounter.strength - hook.grip * encounter.hookFit) * 1.7 : -.36));
  const stamina = clamp(old.stamina + FISHING_DT * (-.13 * Number(holding && !danger) / (.55 + encounter.fish.stamina)
    + .035 * Number(!holding && fight.phase === 'recovery')));
  const canReel = holding && !danger;
  const phaseReelFactor = fight.phase === 'exhaustion' ? 1.45 : fight.phase === 'calm' ? 1.05
    : fight.phase === 'dive' || fight.phase === 'final' ? .55 : fight.phase === 'resistance' ? .72 : .95;
  const net = canReel
    ? .20 * rod.reelSpeed * phaseReelFactor * (1 + .28 * rod.power) / (1 + .72 * encounter.strength * vigor) * (balance?.tensionGain ?? 1)
    : slackRun > GRACE_SECONDS ? -(.11 + .09 * encounter.strength) : 0;
  // Leave time to read the final warning even when a fast rod reaches the end early.
  const limit = encounter.version < 10 && (fight.final === 'warning' || (encounter.version === 9 && fight.final === 'active')) ? .96 : 1;
  const progress = clamp(old.progress + net * FISHING_DT, 0, limit);
  const stressLimit = .59 + .52 * line.wear;
  const slackLimit = Math.max(.65, 1.15 - .32 * traits.hook + .24 * hook.grip * encounter.hookFit);
  const lineLoad = clamp(stress / stressLimit);
  const deficit = Math.max(0, (low - tension) / low);
  const slackRisk = encounter.version >= 9
    ? clamp(old.slackRisk + (zone === 'slack' && slackRun > GRACE_SECONDS
      ? (.36 + 1.06 * deficit + .21 * fight.load) / slackLimit : -.90) * FISHING_DT)
    : clamp(slackRun / slackLimit);
  let failure: TensionFailure | null = null;
  if (wear >= encounter.equipment.durability) failure = 'rod_break';
  else if (stress > stressLimit && highRun > GRACE_SECONDS) failure = 'line_snap';
  else if (hookStress > .85) failure = 'hook_failure';
  else if (encounter.version >= 9 ? slackRisk >= 1
    : slackRun > slackLimit && tension < Math.max(.08, low * .55)) failure = 'slack';
  return { fight, tension, low, high, progress, stamina, wear, stress, highRun, slackRun, hookStress, dangerTicks, zone, lineLoad, slackRisk, failure };
}
