import { LINES, RODS, type ProgressionFish } from './catalog';
import type { FishingEncounter } from './encounter';

const bands = {
  common: { tracking: .31, tension: .30, pace: .72, trackingGain: 2.40, tensionGain: 2.85, stageSeconds: 15 },
  uncommon: { tracking: .29, tension: .28, pace: .80, trackingGain: 2.05, tensionGain: 2.60, stageSeconds: 19 },
  rare: { tracking: .188, tension: .188, pace: .94, trackingGain: 1.55, tensionGain: 2.00, stageSeconds: 25 },
  epic: { tracking: .157, tension: .155, pace: 1, trackingGain: 1.42, tensionGain: 1.90, stageSeconds: 28 },
  legendary: { tracking: .128, tension: .127, pace: 1.04, trackingGain: 1.38, tensionGain: 1.85, stageSeconds: 31 },
} as const satisfies Record<ProgressionFish['rarity'], {
  tracking: number; tension: number; pace: number; trackingGain: number; tensionGain: number; stageSeconds: number;
}>;

export const fishingV10Band = (encounter: FishingEncounter) => bands[encounter.fish.rarity];

export function fishingV10Width(encounter: FishingEncounter, mode: 'tracking' | 'tension'): number {
  const band = fishingV10Band(encounter);
  const rod = RODS[encounter.equipment.rod];
  const specialty = encounter.version >= 11 && 'specialty' in rod && rod.specialty === mode ? .04 : 0;
  // Rarity sets the baseline. Better tackle adds diminishing assistance within that band.
  if (mode === 'tracking') return band.tracking + specialty + .054 * Math.sqrt(Math.max(0, (rod.control - .43) / .51));
  const line = LINES[encounter.equipment.line];
  return band.tension + specialty + .040 * Math.sqrt(Math.max(0, (rod.power - .22) / .72))
    + .019 * Math.sqrt(Math.max(0, (line.capacity - .91) / .32));
}
