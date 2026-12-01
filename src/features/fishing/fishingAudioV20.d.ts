import type { FishingState } from '../../shared/fishing/progression/engine';
import type { ProgressionFish } from '../../shared/fishing/progression/catalog';
export function createV20FishingAudio(): {
  event(previous: FishingState, state: FishingState, now: number): void;
  boss(rarity: ProgressionFish['rarity']): void;
  victory(rarity: ProgressionFish['rarity']): void;
  dispose(): void;
};
