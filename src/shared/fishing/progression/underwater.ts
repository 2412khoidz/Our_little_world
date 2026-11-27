import { createRng, deriveSeed } from '../../rng';
import { FISH_BEHAVIORS, HOOKS, RODS } from './catalog';
import { clamp, FISHING_DT, type FishingEncounter } from './encounter';
import { initialFight, tickFight, type FightState } from './fight';
import { moveAxis } from './motion';

export interface Point {
  readonly x: number;
  readonly y: number;
}
interface ReefObstacle extends Point {
  readonly radius: number;
  readonly kind: 'rock' | 'weed';
}

export interface UnderwaterState {
  readonly fight: FightState;
  readonly hook: Point;
  readonly velocity: Point;
  readonly fish: Point;
  readonly fishVelocity: Point;
  readonly obstacles: readonly ReefObstacle[];
  readonly latched: boolean;
  readonly contacts: number;
  readonly contactCooldown: number;
  readonly capture: number;
  readonly wear: number;
}

export function createUnderwater(encounter: FishingEncounter, wear: number): UnderwaterState {
  const rng = createRng(deriveSeed(encounter.seed, 'reef'));
  const hook = { x: .5, y: .09 };
  return {
    fight: initialFight(), hook, velocity: { x: 0, y: 0 }, fish: { x: .25 + rng.next() * .50, y: encounter.fish.depth },
    fishVelocity: { x: 0, y: 0 }, latched: false, contacts: 0, contactCooldown: 0, capture: 0, wear,
    obstacles: [
      { x: .14 + .19 * rng.next(), y: .31 + .12 * rng.next(), radius: .085, kind: 'rock' },
      { x: .68 + .16 * rng.next(), y: .39 + .12 * rng.next(), radius: .092, kind: 'weed' },
      { x: .39 + .22 * rng.next(), y: .73 + .10 * rng.next(), radius: .075, kind: 'rock' },
    ],
  };
}

export function stepUnderwater(old: UnderwaterState, encounter: FishingEncounter, target: Point): UnderwaterState {
  const rod = RODS[encounter.equipment.rod];
  const gear = HOOKS[encounter.equipment.hook];
  const traits = FISH_BEHAVIORS[encounter.fish.behavior];
  const fight = tickFight(old.fight, encounter, 0);
  const maxDepth = clamp(rod.range + .12 + .16 * gear.reach, .24, .96);
  const control = 6 + 4.5 * rod.control;
  const speed = (.45 + .18 * rod.reelSpeed) * (old.latched ? .77 : 1);
  const [x, vx] = moveAxis(old.hook.x, old.velocity.x, (target.x - old.hook.x) * control - 5.4 * old.velocity.x, speed, .025, .975);
  const [y, vy] = moveAxis(old.hook.y, old.velocity.y, (target.y - old.hook.y) * control - 5.4 * old.velocity.y, speed, .045, maxDepth);

  const distance = Math.hypot(old.hook.x - old.fish.x, old.hook.y - old.fish.y);
  const shy = distance < .18 && fight.load > .48 ? .17 + .12 * traits.turn : 0;
  const fishX = clamp(.5 + fight.direction * (.15 + .21 * fight.load) + Math.sign(old.fish.x - old.hook.x) * shy, .07, .93);
  const fishY = clamp(encounter.fish.depth + (fight.phase === 'dive' ? .15 : 0) + Math.sign(old.fish.y - old.hook.y) * shy * .35, .12, .95);
  const fishSpeed = traits.speed * encounter.fish.pace * (.56 + fight.load * .77);
  const [fx, fvx] = moveAxis(old.fish.x, old.fishVelocity.x, (fishX - old.fish.x) * (2 + 4 * traits.acceleration) - 3 * old.fishVelocity.x, fishSpeed, .05, .95);
  const [fy, fvy] = moveAxis(old.fish.y, old.fishVelocity.y, (fishY - old.fish.y) * (2 + 4 * traits.acceleration) - 3 * old.fishVelocity.y, fishSpeed, .10, .95);
  const collision = old.contactCooldown <= 0 && old.obstacles.some((obstacle) =>
    (obstacle.x - x) ** 2 + (obstacle.y - y) ** 2 < (obstacle.radius + .025) ** 2);
  const contacts = old.contacts + Number(collision);
  const captureRadius = .054 + .025 * encounter.hookFit + .022 * gear.reach;
  const nearFish = (x - fx) ** 2 + (y - fy) ** 2 <= captureRadius ** 2;
  const capture = old.latched ? 1 : clamp(old.capture + FISHING_DT * (nearFish ? 3.6 - 1.2 * traits.hook : -2.3));
  const latched = capture >= 1;
  return {
    ...old, fight, hook: { x, y }, velocity: { x: vx * (collision ? -.65 : 1), y: vy * (collision ? -.65 : 1) },
    fish: latched ? { x, y: clamp(y + .035) } : { x: fx, y: fy }, fishVelocity: { x: fvx, y: fvy },
    contactCooldown: collision ? 38 : Math.max(0, old.contactCooldown - 1), contacts, capture, latched,
    wear: Math.min(encounter.equipment.durability, old.wear + (collision ? .8 + .9 * encounter.strength : .016 * FISHING_DT)),
  };
}
