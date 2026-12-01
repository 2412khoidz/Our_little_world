// Adapted from the v19 owner's tuning build. Donor notice in LICENSE-FISHING_V20-TENSION.
import { FISHING_V21, fishingRodStats } from './balanceV19';
import { FISH_BEHAVIORS, LINES } from './catalog';
import { clamp, type FishingEncounter } from './encounter';
export interface V19TensionParameters {
  strength: number;
  heft: number;
  stamina: number;
  surgeEvery: readonly [
    number,
    number
  ];
  control: number;
  lineStrength: number;
  reelSpeed: number;
  rarity: string;
  species: string;
  stopAtExhaustion?: boolean;
}
export interface V19TensionState {
  frame: number;
  rng: number;
  timer: number;
  surge: 'calm' | 'telegraph' | 'active';
  tension: number;
  progress: number;
  fatigue: number;
  slack: number;
  overload: number;
  engagement: number;
  shock: number;
  surgeAge: number;
  result: 'active' | 'landed' | 'escaped' | 'line_snap' | 'timeout';
}
export function v19TensionParameters(e: FishingEncounter): V19TensionParameters {
  const rod = fishingRodStats(e.equipment.rod, e.version);
  const line = LINES[e.equipment.line];
  const fish = e.fish;
  const behavior = FISH_BEHAVIORS[fish.behavior];
  const strength = clamp((e.strength - .09) / .89);
  const variation = clamp((behavior.frequency - .33) / .51);
  const grade = clamp((rod.power - .22) / .72);
  return {
    strength: (.60 + 1.38 * strength) * (fish.rarity === 'uncommon' ? .90 : 1),
    heft: .75 + 1.25 * clamp((e.sizeCm - 4) / 151),
    stamina: 8 + 12 * fish.stamina,
    surgeEvery: [4.5 - 1.7 * variation, 7.5 - 3 * variation],
    control: 1 + .38 * grade + .28 * clamp((rod.control - .43) / .51),
    lineStrength: 1 + 1.05 * clamp((line.capacity - .91) / .32),
    reelSpeed: 1 + .50 * grade + .45 * clamp((rod.reelSpeed - .77) / .40),
    rarity: fish.rarity, species: fish.sku, stopAtExhaustion: e.version >= FISHING_V21,
  };
}
function random(s: number): [
  number,
  number
] {
  const next = (s + 0x6D2B79F5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}
function range(s: number, a: number, b: number): [
  number,
  number
] { const [r, u] = random(s); return [r, a + (b - a) * u]; }
export function startV19Tension(seed: number, p: V19TensionParameters): V19TensionState {
  const [rng, timer] = range(seed, ...p.surgeEvery);
  return { frame: 0, rng, timer: timer * .54, surge: 'calm', tension: 18, progress: 8 + 7 * clamp((Math.max(p.strength, p.heft) - 1.15) / 1.35), fatigue: 0, slack: 0, overload: 0, engagement: 0, shock: 0, surgeAge: 0, result: 'active' };
}
export function stepV19Tension(old: V19TensionState, p: V19TensionParameters, hold: boolean): V19TensionState {
  if (old.result !== 'active')
    return old;
  const s = { ...old }, dt = 1 / 60, t = ++s.frame * dt;
  const rarity = Math.max(0, ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(p.rarity)), hard = clamp((Math.max(p.strength, p.heft) - 1.15) / 1.35);
  const trickster = ['koi', 'goldentrout', 'fish_puffer', 'koi_pastel'].includes(p.species);
  const priorFatigue = old.fatigue ?? 0, tired = priorFatigue >= 1;
  const strength = p.strength * (1 - .13 * hard) * (1 - (p.stopAtExhaustion ? .77 : .37) * priorFatigue) * (trickster ? 1.19 : 1);
  // Fish tires from actual controlled work, not just surviving the clock.
  s.fatigue = clamp(priorFatigue + dt * (hold && old.tension < 86 ? 1.20 : old.surge === 'active' ? .83 : .36) / Math.max(5, p.stamina * (1 - .20 * hard)));
  s.timer -= dt;
  if (p.stopAtExhaustion && s.fatigue >= 1) {
    s.surge = 'calm';
  } else if (s.timer <= 0) {
    if (s.surge === 'calm') {
      s.surge = 'telegraph';
      s.timer = rarity === 0 ? .90 : .77;
    }
    else if (s.surge === 'telegraph') {
      s.surge = 'active';
      [s.rng, s.timer] = range(s.rng, .95 + .10 * rarity, 1.40 + .15 * rarity);
    }
    else {
      s.surge = 'calm';
      [s.rng, s.timer] = range(s.rng, ...p.surgeEvery);
      s.timer *= (tired ? 1.40 : 1) * (trickster ? .68 : 1);
    }
  }
  const surge = s.surge === 'active';
  s.engagement = clamp((old.engagement ?? 0) + dt * (hold ? 2.7 + .25 * p.reelSpeed : -7.5));
  s.surgeAge = surge ? (old.surge === 'active' ? (old.surgeAge ?? 0) + dt : 0) : 0;
  // A winding stroke must actually engage the spool. Repeatedly tapping cannot match deliberate winding.
  const winding = .14 + .86 * s.engagement;
  if (hold) {
    s.tension += dt * 25 * strength * (surge ? 1 + (2.5 + .23 * rarity) / p.control : 1) / p.lineStrength;
    s.progress += dt * 13.0 * p.reelSpeed / (Math.max(p.heft, .78) * (1 - .24 * hard)) * (surge ? .42 : 1) / (1 + .08 * rarity) * (1 + .17 * priorFatigue) * winding;
  }
  else {
    s.tension -= dt * 22 * (1 + .32 * hard) * (surge ? .48 + .12 * hard : 1);
    if (surge)
      s.tension += dt * 7 * strength / p.lineStrength;
    s.progress -= dt * 5.2 * strength * (1 - .34 * hard) * (surge ? 1.4 : .85);
  }
  // Weak gear under high fish load loses authority quickly, regardless of perfect timing.
  const mismatch = rarity >= 2 ? Math.max(0, (p.stopAtExhaustion ? strength : p.strength) / (p.lineStrength * p.control) - 1.12) : 0;
  s.overload = clamp((old.overload ?? 0) + dt * (mismatch * .37 - (hold && s.tension < 65 ? .015 : 0)));
  s.slack = clamp((old.slack ?? 0) + dt * (s.tension < 4 && !hold ? .31 : hold ? -.34 : -.06));
  const shake = surge && s.surgeAge > .42 && hold && s.tension > 32;
  s.shock = clamp((old.shock ?? 0) + dt * (shake ? (.16 + .11 * rarity) * Math.min(1, s.tension / 54) : !surge && !hold ? -.035 : -.008));
  if (s.tension >= 100 || s.overload >= 1)
    s.result = 'line_snap';
  else if (s.slack >= 1 || s.shock >= 1)
    s.result = 'escaped';
  else if (s.progress <= 0 && t > 2.5)
    s.result = 'escaped';
  else if (t > 80)
    s.result = 'timeout';
  else {
    s.tension = clamp(s.tension, 0, 100);
    if (s.progress >= 100)
      s.result = 'landed';
  }
  return s;
}
