import {
  beginTidefallCast, createTidefallFishingIdle, isPointerInTidefallZone, tickTidefallFishing,
  tidefallHookStrike, tidefallMinigameTap, type TidefallFishingState,
} from '../../donor/tidefall-phaser/tidefallFishingFsm';
import { FISH_BEHAVIORS, RODS } from './catalog';
import { clamp, FISHING_DT, type FishingEncounter } from './encounter';

export interface PrecisionState {
  readonly bar: TidefallFishingState;
  readonly cooldown: number;
  readonly misses?: number;
  readonly result: 'hit' | 'miss' | 'perfect' | null;
}

export function castMeter(ticks: number): number {
  return 1 - Math.abs(((ticks * .0205) % 2) - 1);
}

const PRECISION_BAND = {
  common: { base: .65, gain: .16 },
  uncommon: { base: .46, gain: .22 },
  rare: { base: .30, gain: .24 },
  epic: { base: .195, gain: .21 },
  legendary: { base: .128, gain: .17 },
} as const;

export function createPrecision(encounter: FishingEncounter, accuracy: number): PrecisionState {
  const fish = encounter.fish;
  const profile = FISH_BEHAVIORS[fish.behavior];
  const rod = RODS[encounter.equipment.rod];
  const personality = fish.behavior === 'legendary' ? 'LEGENDARY' : profile.burst > .52 ? 'AGGRESSIVE' : profile.speed < .15 ? 'TIMID' : 'NORMAL';
  // Preserve the v4 timing windows independently of the tighter Tension and Tracking zones.
  const band = PRECISION_BAND[fish.rarity];
  const powerTier = clamp((rod.power - .22) / (.94 - .22));
  const precisionBase = clamp(band.base + band.gain * powerTier - .04 * encounter.strength, .08, .815);
  const bar = beginTidefallCast(createTidefallFishingIdle(), {
    waitMs: encounter.waitTicks * FISHING_DT * 1000,
    targetWidth: clamp(.145 + .34 * precisionBase + .11 * rod.control + .048 * accuracy, .17, .52),
    pointerSpeed: 1.68 + 1.55 * profile.hook + .82 * fish.pace,
    personality,
    targetDriftAmp: .06 + .17 * profile.turn,
    targetDriftFreq: 1.6 + 2 * profile.frequency,
    speedSurgeAmp: .1 + .44 * profile.burst,
    hitGain: .26 + .08 * accuracy,
    missPenalty: .25 + .12 * profile.hook,
  });
  return { bar: tidefallHookStrike({ ...bar, phase: 'bite' }), cooldown: 0, result: null };
}

export function stepPrecision(old: PrecisionState, pressed: boolean, forgiving = false): PrecisionState {
  let misses = old.misses ?? 0;
  let { bar, cooldown, result } = old;
  if (pressed && cooldown <= 0) {
    const aligned = isPointerInTidefallZone(bar);
    const perfect = aligned && Math.abs(bar.pointerNorm - bar.targetCenter) <= bar.targetWidth * .15;
    if (perfect) bar = { ...bar, hitGain: bar.hitGain + .075 };
    const firstSlip = forgiving && !aligned && misses === 0;
    if (firstSlip) bar = { ...bar, missPenalty: Math.min(bar.missPenalty * .45, bar.progress * .50) };
    bar = tidefallMinigameTap(bar);
    if (!aligned) misses += 1;
    if (perfect) bar = { ...bar, hitGain: old.bar.hitGain };
    if (firstSlip) bar = { ...bar, missPenalty: old.bar.missPenalty };
    result = perfect ? 'perfect' : aligned ? 'hit' : 'miss';
    cooldown = 25;
  }
  if (cooldown <= 0) result = null;
  return { bar: tickTidefallFishing(bar, FISHING_DT), cooldown: Math.max(0, cooldown - 1), result, ...(forgiving ? { misses } : {}) };
}
