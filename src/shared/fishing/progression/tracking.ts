import { FISH_BEHAVIORS, RODS } from './catalog';
import { clamp, FISHING_DT, type FishingEncounter } from './encounter';
import { createChillReelReady, type ChillReelBehavior } from '../../donor/chill-fishing/reelMinigame';
import { initialFight, tickFight, type FightState } from './fight';
import { moveAxis } from './motion';

export interface TrackingState {
  readonly fight: FightState;
  readonly fish: number;
  readonly fishVelocity: number;
  readonly center: number;
  readonly velocity: number;
  readonly width: number;
  readonly progress: number;
  readonly zeroTicks: number;
  readonly perfectTicks: number;
}

export function createTracking(encounter: FishingEncounter): TrackingState {
  const rod = RODS[encounter.equipment.rod];
  const width = clamp(.20 + .35 * encounter.safeWidth + .075 * rod.control - .07 * encounter.strength, .19, .57);
  const behavior = encounter.fish.behavior;
  const legacy: ChillReelBehavior = behavior === 'calm' ? 'normal' : behavior === 'tank' || behavior === 'zigzag' ? behavior : 'burst';
  const ready = createChillReelReady({ reelBehavior: legacy, speed: FISH_BEHAVIORS[behavior].speed }, width);
  return { fight: initialFight(), fish: ready.fishPos, fishVelocity: 0, center: ready.indPos, velocity: ready.indVel,
    width: ready.zoneW, progress: .18, zeroTicks: 0, perfectTicks: 0 };
}

/** Chill Fishing's MIT capture-zone thrust, drag, bounce and overlap loop, with OLW fish motion. */
export function stepTracking(old: TrackingState, encounter: FishingEncounter, holding: boolean): TrackingState {
  const traits = FISH_BEHAVIORS[encounter.fish.behavior];
  const rod = RODS[encounter.equipment.rod];
  const fight = tickFight(old.fight, encounter, old.progress);
  const half = old.width / 2;
  const gravity = 3.8;
  let velocity = (old.velocity + ((holding ? 7.6 : 0) - gravity) * FISHING_DT) * (.87 + .045 * rod.control);
  const rawCenter = old.center + velocity * FISHING_DT;
  const center = clamp(rawCenter, half, 1 - half);
  if (center !== rawCenter) velocity *= -.35;

  const target = fight.phase === 'dive' ? .10 : fight.phase === 'warning' ? old.fish
    : clamp(.55 + fight.direction * (.12 + fight.load * .31) - (encounter.fish.depth - .35) * .28);
  const acceleration = (target - old.fish) * (2.4 + 8 * traits.acceleration) - old.fishVelocity * 2.6;
  const inZone = Math.abs(old.fish - old.center) <= half;
  const speed = traits.speed * encounter.fish.pace * (.75 + fight.load * (1 + traits.burst))
    * (inZone ? .60 + .16 * encounter.strength : 1);
  const [fish, fishVelocity] = moveAxis(old.fish, old.fishVelocity, acceleration, speed, .028, .972);
  const aligned = Math.abs(fish - center) <= half;
  const gain = (.24 + .05 * rod.reelSpeed) / (1 + .34 * encounter.fish.stamina);
  const progress = clamp(old.progress + (aligned ? gain : -.16 - .08 * encounter.strength) * FISHING_DT);
  return { ...old, fight, fish, fishVelocity, center, velocity, progress,
    zeroTicks: progress <= 0 ? old.zeroTicks + 1 : 0, perfectTicks: old.perfectTicks + Number(aligned) };
}
