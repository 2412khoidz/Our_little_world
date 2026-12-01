import { FISHING_V21, fishingRodStats } from './balanceV19';
import { FISH_BEHAVIORS, LINES } from './catalog';
import { clamp, type FishingEncounter } from './encounter';
import type { FishingControls } from './engine';
export interface SidePressureState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rod: number;
  dir: number;
  next: number;
  until: number;
  cycle: number;
  t: number;
  turnAt: number;
  risk: number;
  load: number;
  gripLoss: number;
  stamina: number;
  good: number;
  progress: number;
  warning: boolean;
  near: boolean;
  inputSide: number;
  sameSide: number;
  correctSide: number;
  reversals: number;
  stale: boolean;
  failure: 'gear_overload' | 'lost_tracking' | null;
  result: 'landed' | 'escaped' | null;
}
export function sideRandom(seed: number, i: number) { let x = (seed ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x21f0aaad); x = Math.imul(x ^ (x >>> 15), 0x735a2d97); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; }
// OLW-native Side Pressure: species strength, size, stamina, behavior and the actual equipped tackle.
function sideParameters(e: FishingEncounter) {
  const f = e.fish, r = fishingRodStats(e.equipment.rod, e.version), l = LINES[e.equipment.line], b = FISH_BEHAVIORS[f.behavior];
  const level = ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(f.rarity), tier = Math.max(0, level), size = clamp((e.sizeCm - 4) / 151), power = clamp((r.power - .22) / .72), ctrl = clamp((r.control - .43) / .51), flex = clamp((r.flex - .35) / .56), line = clamp((l.capacity - .91) / .32);
  const force = .64 + 1.01 * e.strength + .115 * tier + .17 * size;
  const gear = { power: 1 + 1.58 * power + .15 * line, turn: 6.2 + 10.2 * ctrl, reel: (r.reelSpeed / .77) * (.92 + .08 * ctrl), buffer: 1 + .56 * flex + .34 * line + .23 * e.hookFit };
  const pace = clamp((b.speed - .12) / .27), frequency = b.frequency;
  return { level: tier, fish: f.sku, force, speed: (.38 + .41 * pace + .045 * tier) * (.94 + .10 * f.pace), mass: .78 + 1.05 * size + .105 * tier, stamina: .80 + .64 * f.stamina + .10 * tier, turnMin: Math.max(.95, 2.62 - 1.16 * frequency - .14 * tier), turnMax: Math.max(1.70, 3.95 - 1.35 * frequency - .15 * tier), warning: .72 - .057 * tier, pattern: ['tank', 'legendary'].includes(f.behavior) ? 'heavy' : ['dart', 'trickster', 'zigzag'].includes(f.behavior) ? 'agile' : ['burst', 'diver'].includes(f.behavior) ? 'runner' : 'steady', gear, ...gear, authority: clamp(gear.power / force, .38, 2.6), hookFit: e.hookFit };
}
export function startSidePressure(e: FishingEncounter): SidePressureState { const p = sideParameters(e), dir = sideRandom(e.seed, 0) > .5 ? 1 : -1; return { x: -dir * .36, z: .78, vx: dir * .08, vz: 0, rod: 0, dir, next: -dir, until: Math.round(60 * (p.turnMin + (p.turnMax - p.turnMin) * sideRandom(e.seed, 1))), cycle: 0, t: 0, turnAt: 0, risk: 0, load: 0, gripLoss: 0, stamina: 1, good: 0, progress: 0, warning: false, near: false, result: null, inputSide: 0, sameSide: 0, correctSide: 0, reversals: 0, stale: false, failure: null }; }
export function stepSidePressure(o: SidePressureState, e: FishingEncounter, c: FishingControls): SidePressureState {
  if (o.result)
    return o;
  const p = sideParameters(e), dt = 1 / 60, t = o.t + 1;
  let { dir, next, until, cycle } = o;
  let turnAt = o.turnAt ?? 0;
  const tired = e.version >= FISHING_V21 && o.stamina === 0;
  if (!tired && t >= until) {
    if (dir !== next)
      turnAt = t;
    dir = next;
    cycle++;
    next = Math.abs(o.x) > .64 ? -Math.sign(o.x) : sideRandom(e.seed, cycle * 3 + 4) < .9 ? -dir : dir;
    until = t + Math.round(60 * (p.turnMin + (p.turnMax - p.turnMin) * sideRandom(e.seed, cycle * 3 + 5)));
  }
  const target = clamp((c.x - 128) / 127, -1, 1), rod = o.rod + (target - o.rod) * (1 - Math.exp(-p.turn * dt));
  const inputSide = Math.abs(target) > .25 ? Math.sign(target) : 0, sameSide = inputSide && inputSide === o.inputSide ? o.sameSide + 1 : inputSide ? 1 : 0;
  const good = clamp(-rod * dir * 1.12), bad = clamp(rod * dir), effort = tired ? .17 : .62 + .38 * o.stamina;
  const correctSide = good > .55 ? inputSide : (o.correctSide ?? 0), reversals = (o.reversals ?? 0) + Number(Boolean(good > .55 && o.correctSide && inputSide !== o.correctSide)), stale = sameSide > 245 && inputSide === dir;
  const run = p.pattern === 'runner' ? 1.17 : p.pattern === 'agile' ? 1 + .18 * Math.sin(t * .13) : p.pattern === 'heavy' ? 1 + .30 * Math.max(0, Math.sin(t * .095)) : 1;
  const steer = clamp(p.authority * .42, .20, .77), goal = dir * p.speed * effort * run * (1 - steer * good) + (-o.x) * (.37 + .52 * good * p.authority + (1 - o.z) * .65);
  const vx = o.vx + (goal - o.vx) * (1 - Math.exp(-4.3 * dt)), x = clamp(o.x + vx * dt, -.98, .98);
  const near = Math.abs(x) > .69 && o.z > .37, warning = !tired && until - t <= 60 * p.warning;
  const leverage = p.level >= 2 && p.gear.power >= 2 ? 1.14 : p.level < 2 && p.gear.power >= 2 ? .74 : 1;
  const retrieve = .069 * p.reel * leverage * Math.pow(p.authority, p.authority < 1 ? 1.58 : .57) / Math.sqrt(p.mass) * (1 + .32 * (1 - o.stamina) + (p.level >= 3 ? .55 : 0) * Math.max(0, .65 - o.stamina)) / (1 + .045 * p.level);
  const drift = (.046 + .005 * p.level) * p.force * effort * (p.pattern === 'runner' ? 1.22 : 1);
  const vzGoal = drift * (1 - good) + .055 * p.force * bad - retrieve * Math.pow(good, 1.22);
  const vz = o.vz + (vzGoal - o.vz) * (1 - Math.exp(-3.7 * dt)), z = clamp(o.z + vz * dt, .06, 1.07);
  const authorityFloor = p.level <= 1 ? .72 : .86, mismatch = Math.max(0, authorityFloor - p.authority), load = clamp((o.load ?? 0) + dt * (mismatch * .55 * (.78 + .22 * effort) / Math.sqrt(p.buffer) + (bad * .12 + (near ? .065 : 0)) * p.force / p.buffer - (p.authority >= authorityFloor ? good * .13 : 0)));
  const risk = clamp(o.risk + dt * ((.12 * p.force * (1 - good) + bad * .19 * p.force + (near ? .19 * p.force : 0) + (z > .98 ? .23 : 0) + (stale ? .35 : 0)) / p.buffer - good * .125 * p.buffer));
  const stamina = tired ? 0 : clamp(o.stamina - dt * good * .075 * p.authority / p.stamina + dt * (1 - good) * .008);
  // Hook grip is damaged by sustained wrong-direction pressure after reaction grace.
  // It accumulates independently of the reversible short-term risk meter; holding off-axis cannot reset it.
  const reactionGrace = Math.round(42 - 1.5 * p.level); // 600–700 ms including rod inertia
  const wrongPressure = t - turnAt > reactionGrace ? clamp((bad - .16) / .84) : 0;
  const gripLoss = clamp((o.gripLoss ?? 0) + dt * (wrongPressure * (.52 + .30 * p.force) / Math.sqrt(p.buffer) - good * .007));
  const failure = load >= 1 ? 'gear_overload' : risk >= 1 || gripLoss >= 1 ? 'lost_tracking' : null;
  const result = failure ? 'escaped' : z < .14 && Math.abs(x) < .48 && good > .53 && (tired || reversals >= (p.level === 0 ? 1 : p.level <= 2 ? 2 : 3)) ? 'landed' : null;
  return { x, z, vx, vz, rod, dir, next, until, cycle, t, turnAt, risk, load, gripLoss, failure, stamina, good, inputSide, sameSide, correctSide, reversals, stale, progress: result === 'landed' ? 1 : clamp((.78 - z) / .66), warning, near, result };
}
