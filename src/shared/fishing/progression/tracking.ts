import { FISH_BEHAVIORS, RODS } from './catalog';
import { clamp, FISHING_DT, V8_WINDOW_SCALE, type FishingEncounter } from './encounter';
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
  const width = clamp(encounter.safeWidth * .88 + .035 * rod.control, .055, .48) / 4
    * (encounter.version === 7 ? 1 : V8_WINDOW_SCALE);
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
  const gravity = 4.15;
  let velocity = (old.velocity + ((holding ? 2 * gravity : 0) - gravity) * FISHING_DT) * (.87 + .045 * rod.control);
  const rawCenter = old.center + velocity * FISHING_DT;
  const center = clamp(rawCenter, half, 1 - half);
  if (center !== rawCenter) velocity *= -.35;

  const target = fight.phase === 'dive' ? .06 : fight.phase === 'warning' ? old.fish
    : fight.phase === 'exhaustion' ? clamp(.48 + fight.direction * .12, .12, .88)
    : clamp(.50 + fight.direction * (.20 + fight.load * .37) - (encounter.fish.depth - .35) * .20, .05, .95);
  const acceleration = (target - old.fish) * (4.0 + 10.5 * traits.acceleration) - old.fishVelocity * 2.1;
  const inZone = Math.abs(old.fish - old.center) <= half;
  const phasePace = fight.phase === 'final' ? 1.40 : fight.phase === 'dive' ? 1.32 : fight.phase === 'struggle' ? 1.16 : fight.phase === 'exhaustion' ? .48 : 1;
  const inZoneScale = inZone ? clamp(.88 + .24 * encounter.strength, .88, 1) : 1;
  const speed = traits.speed * encounter.fish.pace * phasePace * (1 + fight.load * (1.12 + .76 * traits.burst)) * inZoneScale;
  const [fish, fishVelocity] = moveAxis(old.fish, old.fishVelocity, acceleration, speed, .028, .972);
  const aligned = Math.abs(fish - center) <= half;
  const gain = (.205 + .055 * rod.reelSpeed) / (1 + .55 * encounter.fish.stamina);
  const progress = clamp(old.progress + (aligned ? gain : -.175 - .145 * encounter.strength) * FISHING_DT);
  return { ...old, fight, fish, fishVelocity, center, velocity, progress,
    zeroTicks: progress <= 0 ? old.zeroTicks + 1 : 0, perfectTicks: old.perfectTicks + Number(aligned) };
}
