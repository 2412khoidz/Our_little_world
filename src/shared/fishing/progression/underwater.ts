import { createRng, deriveSeed } from '../../rng';
import { FISHING_V20, fishingRodStats } from './balanceV19';
import { FISH_BEHAVIORS, HOOKS, LINES } from './catalog';
import { clamp, FISHING_DT, type FishingEncounter } from './encounter';
import { initialFight, tickFight, type FightState } from './fight';
import { moveAxis } from './motion';
import { FISHING_V9 } from './balanceV9';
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
  readonly wariness?: number;
  readonly lastLureAim?: Point;
  readonly lureTicks?: number;
  readonly wear: number;
  readonly strain?: number;
  readonly liftWork?: number;
  readonly hardPull?: boolean;
  readonly depthStrain?: number;
  readonly tackleLoad?: number;
  readonly surgeLoad?: number;
  readonly safeLift?: number;
  readonly inObstacle?: boolean;
}
export function createUnderwater(encounter: FishingEncounter, wear: number): UnderwaterState {
  const rng = createRng(deriveSeed(encounter.seed, 'reef'));
  const hook = { x: .5, y: .09 };
  return {
    fight: initialFight(), hook, velocity: { x: 0, y: 0 }, fish: { x: .25 + rng.next() * .50, y: encounter.fish.depth },
    fishVelocity: { x: 0, y: 0 }, latched: false, contacts: 0, contactCooldown: 0, capture: 0, wear,
    ...(encounter.version >= 9 ? { wariness: 0, lastLureAim: hook, lureTicks: 0 } : {}),
    obstacles: [
      { x: .14 + .19 * rng.next(), y: .31 + .12 * rng.next(), radius: .085, kind: 'rock' },
      { x: .68 + .16 * rng.next(), y: .39 + .12 * rng.next(), radius: .092, kind: 'weed' },
      { x: .39 + .22 * rng.next(), y: .73 + .10 * rng.next(), radius: .075, kind: 'rock' },
    ],
  };
}
export function stepUnderwater(old: UnderwaterState, encounter: FishingEncounter, target: Point): UnderwaterState {
  const v19 = encounter.version === FISHING_V20;
  const rod = fishingRodStats(encounter.equipment.rod, encounter.version);
  const line = LINES[encounter.equipment.line];
  const tier = ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(encounter.fish.rarity);
  const gear = HOOKS[encounter.equipment.hook];
  const traits = FISH_BEHAVIORS[encounter.fish.behavior];
  const fight = tickFight(old.fight, encounter, 0);
  const maxDepth = clamp(rod.range + .12 + .16 * gear.reach, .24, .96);
  const control = 6 + 4.5 * rod.control;
  const speed = (.45 + .18 * rod.reelSpeed) * (old.latched ? (v19 ? .72 : .77) : (v19 ? .94 : 1));
  const lead = Math.hypot(target.x - old.hook.x, target.y - old.hook.y);
  const fastLift = v19 && old.latched && old.hook.y - target.y > .16;
  const limit = v19 && old.latched ? Math.min(speed, .178 + .07 * rod.control) : speed;
  const [x, vx] = moveAxis(old.hook.x, old.velocity.x, (target.x - old.hook.x) * control - 5.4 * old.velocity.x, limit, .025, .975);
  const [y, vy] = moveAxis(old.hook.y, old.velocity.y, (target.y - old.hook.y) * control - 5.4 * old.velocity.y, fastLift ? limit * .42 : limit, .045, maxDepth);
  const distance = Math.hypot(old.hook.x - old.fish.x, old.hook.y - old.fish.y);
  let wariness = old.wariness;
  let lastLureAim = old.lastLureAim;
  let lureTicks = old.lureTicks;
  if (encounter.version >= 9) {
    const reference = lastLureAim ?? old.hook;
    const aimMoved = Math.hypot(target.x - reference.x, target.y - reference.y) >= .035;
    if (aimMoved)
      lastLureAim = target;
    lureTicks = aimMoved ? 70 : Math.max(0, (lureTicks ?? 0) - 1);
    const nextDistance = Math.hypot(x - old.fish.x, y - old.fish.y);
    const closingSpeed = (distance - nextDistance) / FISHING_DT;
    const threshold = v19 ? .32 - .075 * traits.hook + .08 * rod.control - .012 * tier : .34 - .06 * traits.hook + .06 * rod.control;
    const startled = !old.latched && distance < .20 && closingSpeed > threshold;
    const suddenApproach = startled && distance >= .15 && nextDistance < .15;
    const vigilance = v19 ? (startled ? .76 + (closingSpeed - threshold) * (2 + traits.turn) : distance < .22 ? -.20 : -.38)
      : (startled ? .66 + (closingSpeed - threshold) * (1.8 + traits.turn) : distance < .22 ? -.22 : -.42);
    wariness = clamp((wariness ?? 0) + vigilance * FISHING_DT + (suddenApproach ? .16 : 0));
  }
  const shy = (distance < .18 && fight.load > .48 ? .17 + .12 * traits.turn : 0)
    + ((wariness ?? 0) > FISHING_V9.warningRisk ? .11 * (wariness ?? 0) : 0);
  const fishX = clamp(.5 + fight.direction * (.15 + .21 * fight.load) + Math.sign(old.fish.x - old.hook.x) * shy, .07, .93);
  const fishY = clamp(encounter.fish.depth + (fight.phase === 'dive' ? .15 : 0) + Math.sign(old.fish.y - old.hook.y) * shy * .35, .12, .95);
  const fishSpeed = traits.speed * encounter.fish.pace * (v19 ? (.66 + fight.load * .89) * (1 + .055 * tier) : (.56 + fight.load * .77));
  const [fx, fvx] = moveAxis(old.fish.x, old.fishVelocity.x, (fishX - old.fish.x) * (2 + 4 * traits.acceleration) - 3 * old.fishVelocity.x, fishSpeed, .05, .95);
  const [fy, fvy] = moveAxis(old.fish.y, old.fishVelocity.y, (fishY - old.fish.y) * (2 + 4 * traits.acceleration) - 3 * old.fishVelocity.y, fishSpeed, .10, .95);
  const touching = old.obstacles.some((obstacle) => (obstacle.x - x) ** 2 + (obstacle.y - y) ** 2 < (obstacle.radius + (v19 ? .020 : .025)) ** 2);
  const collision = old.contactCooldown <= 0 && touching && (!v19 || !old.inObstacle);
  const contacts = old.contacts + Number(collision);
  const captureRadius = v19 ? (.049 + .026 * encounter.hookFit + .024 * gear.reach + .017 * rod.control + .012) * (.89 - .025 * tier)
    : .054 + .025 * encounter.hookFit + .022 * gear.reach + (encounter.version >= 9 ? .012 : 0);
  const nearFish = (x - fx) ** 2 + (y - fy) ** 2 <= captureRadius ** 2;
  const steady = (!v19 || !touching) && nearFish && (lureTicks === undefined || lureTicks > 0) && (wariness ?? 0) < (v19 ? .68 : .72);
  const captureGain = v19 ? (3.5 - 1.2 * traits.hook) * (.48 + .12 * rod.control) / (1 + .09 * tier) : 3.6 - 1.2 * traits.hook;
  const capture = old.latched ? 1 : clamp(old.capture + FISHING_DT * (steady ? captureGain : v19 ? -2.1 * .85 : -2.3));
  const latched = capture >= 1;
  const lift = () => {
    const pullingUp = Math.max(0, -vy), lateral = Math.abs(vx);
    const surgeLoad = ['struggle', 'dive', 'final'].includes(fight.phase) ? 1 : 0;
    const tackle = rod.power * .70 + gear.grip * .20 + clamp((line.capacity - .91) / .32) * .10;
    const authority = (.47 + .77 * tackle) / (.48 + .68 * encounter.strength + .055 * tier);
    const safeLift = (.18 + .09 * rod.control) * (.99 - .26 * surgeLoad - .027 * tier);
    const hardPull = old.latched && (fastLift || lead > .23);
    const liftLoad = pullingUp > safeLift ? ((pullingUp - safeLift) * (2.6 + encounter.strength)) : 0;
    const dragLoad = old.latched && surgeLoad && pullingUp > .035 ? (.12 + .08 * tier) * Math.max(.4, 1.3 - authority) : 0;
    const overload = Math.max(0, .74 - authority);
    const strain = latched ? clamp((old.strain ?? 0) + FISHING_DT * (hardPull ? 1.35 + encounter.strength * .55 : liftLoad + dragLoad + lateral * .16 - (pullingUp < .035 ? .48 : .19)) + (collision ? .20 : 0) + (touching ? FISHING_DT * .18 : 0)) : 0;
    const tackleLoad = latched ? clamp((old.tackleLoad ?? 0) + FISHING_DT * (overload * .70 - (authority >= .74 ? .10 : 0))) : 0;
    const controlled = pullingUp > .022 && pullingUp <= safeLift + .035;
    const workRate = (.133 + .045 * rod.power + .015 * gear.grip) / (1 + .13 * tier);
    const atSurface = y < .125 && old.fish.y < .21;
    const liftWork = latched ? clamp((old.liftWork ?? 0) + FISHING_DT * (hardPull ? -.30 : strain < .68 ? (controlled ? workRate * (surgeLoad ? .46 : 1) : atSurface && !surgeLoad ? workRate * .62 : 0) : 0), 0, 1) : 0;
    const depthStrain = clamp((old.depthStrain ?? 0) + FISHING_DT * (!latched && encounter.fish.depth > maxDepth + .07 ? .27 : 0));
    const resistance = latched ? surgeLoad * (.028 + .009 * tier) * clamp(1.25 - authority, .20, 1) : 0;
    const followX = clamp(old.fish.x + (x - old.fish.x) * (1 - Math.exp(-6 * FISHING_DT)), .025, .975), followY = clamp(old.fish.y + (y + .030 + resistance - old.fish.y) * (1 - Math.exp(-5 * FISHING_DT)), .045, .97);
    return { strain, liftWork, hardPull, depthStrain, tackleLoad, surgeLoad, safeLift,
      fish: latched ? { x: followX, y: followY } : { x: fx, y: fy }, inObstacle: touching };
  };
  return {
    ...old, fight, hook: { x, y }, velocity: { x: vx * (collision ? -.65 : 1), y: vy * (collision ? -.65 : 1) },
    fish: latched ? { x, y: clamp(y + .035) } : { x: fx, y: fy }, fishVelocity: { x: fvx, y: fvy },
    contactCooldown: collision ? 38 : Math.max(0, old.contactCooldown - 1), contacts, capture, latched,
    ...(wariness === undefined ? {} : { wariness, lastLureAim, lureTicks }),
    wear: Math.min(encounter.equipment.durability, old.wear + (collision ? .8 + .9 * encounter.strength : .016 * FISHING_DT)),
    ...(v19 ? lift() : {}),
  };
}
