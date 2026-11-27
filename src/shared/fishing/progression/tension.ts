import { FISH_BEHAVIORS, FISHING_LOCATIONS, HOOKS, LINES, RODS } from './catalog';
import { clamp, FISHING_DT, type FishingEncounter } from './encounter';
import { initialFight, tickFight, type FightState } from './fight';

export type TensionFailure = 'slack' | 'line_snap' | 'hook_failure' | 'rod_break';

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
  readonly failure: TensionFailure | null;
}

export function createTension(encounter: FishingEncounter, wear: number): TensionState {
  return {
    fight: initialFight(), tension: .5, low: .5 - encounter.safeWidth / 2, high: .5 + encounter.safeWidth / 2,
    progress: 0, stamina: encounter.initialStamina, wear, stress: 0, highRun: 0, slackRun: 0, hookStress: 0, dangerTicks: 0, failure: null,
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
  const surgeNarrowing = encounter.fish.rarity === 'legendary' && (fight.phase === 'dive' || fight.phase === 'final') ? .74 : 1;
  const width = clamp(encounter.safeWidth * (1.09 - .19 * fight.load) * surgeNarrowing, .08, .78);
  const center = .50 + .045 * (fight.load - .4) - .035 * Number(fight.phase === 'dive');
  const low = center - width / 2;
  const high = center + width / 2;
  const current = FISHING_LOCATIONS[encounter.location].current;
  const pull = fight.load * encounter.strength * vigor * (.54 - .22 * rod.flex - .12 * line.elastic) / line.capacity;
  const rate = holding ? .40 + .10 * rod.reelSpeed : -.31 - .11 * line.elastic;
  const tension = clamp(old.tension + FISHING_DT * (rate + pull + current * .09 - .10 * (old.tension - .5)));
  const highRun = tension > high ? old.highRun + FISHING_DT : Math.max(0, old.highRun - FISHING_DT * 1.7);
  const slackRun = tension < low ? old.slackRun + FISHING_DT : Math.max(0, old.slackRun - FISHING_DT * 2.3);
  const overload = highRun > GRACE_SECONDS ? (tension - high) / (1 - high) : 0;
  const stressRate = Math.max(0, overload) * (1.10 + encounter.strength) / line.capacity;
  const stress = Math.max(0, old.stress + FISHING_DT * (stressRate > 0 ? stressRate : -.52));
  const danger = tension < low || tension > high;
  const dangerTicks = old.dangerTicks + Number(danger);
  const baseWear = (.030 + .075 * encounter.strength * fight.load) * (holding ? 1 : .24);
  const stressWear = stressRate * (5.3 + 3.8 * encounter.strength) * (1 - .42 * rod.flex);
  const wear = Math.min(encounter.equipment.durability, old.wear + FISHING_DT * (baseWear + stressWear));
  const hookStress = Math.max(0, old.hookStress + FISHING_DT * (highRun > GRACE_SECONDS && fight.load > .62
    ? Math.max(0, fight.load * encounter.strength - hook.grip * encounter.hookFit) * 1.7 : -.36));
  const stamina = clamp(old.stamina + FISHING_DT * (-.13 * Number(holding && !danger) / (.55 + encounter.fish.stamina)
    + .035 * Number(!holding && fight.phase === 'recovery')));
  const canReel = holding && !danger;
  const net = canReel
    ? .205 * rod.reelSpeed * (1 + .23 * rod.power) / (1 + .47 * encounter.strength * vigor)
    : slackRun > GRACE_SECONDS ? -.08 : 0;
  // Leave time to read the final warning even when a fast rod reaches the end early.
  const limit = fight.final === 'warning' ? .96 : 1;
  const progress = clamp(old.progress + net * FISHING_DT, 0, limit);
  let failure: TensionFailure | null = null;
  if (wear >= encounter.equipment.durability) failure = 'rod_break';
  else if (stress > (.59 + .52 * line.wear) && highRun > GRACE_SECONDS) failure = 'line_snap';
  else if (hookStress > .85) failure = 'hook_failure';
  else if (slackRun > 1.25 - .30 * FISH_BEHAVIORS[encounter.fish.behavior].hook &&
    tension < Math.max(.08, low * .55)) failure = 'slack';
  return { fight, tension, low, high, progress, stamina, wear, stress, highRun, slackRun, hookStress, dangerTicks, failure };
}
