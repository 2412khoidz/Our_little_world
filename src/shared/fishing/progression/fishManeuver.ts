import type { FishBehavior } from './catalog';

export type FishManeuverKind = 'jump' | 'cover' | 'shake' | 'dash';
export type FishManeuver = {
  readonly kind: FishManeuverKind;
  readonly elapsed: number;
  readonly direction: number;
  readonly matchedFirst: number;
  readonly matchedSecond: number;
};

export const FISH_MANEUVER_WARNING = 46;
export const FISH_MANEUVER_RESPONSE = 40;
const pattern: Record<FishBehavior, readonly [FishManeuverKind, FishManeuverKind]> = {
  calm: ['jump', 'cover'],
  zigzag: ['dash', 'jump'],
  dart: ['dash', 'jump'],
  tank: ['cover', 'shake'],
  diver: ['cover', 'jump'],
  burst: ['dash', 'jump'],
  trickster: ['shake', 'jump'],
  legendary: ['jump', 'shake'],
};

export function startFishManeuver(behavior: FishBehavior, index: 0 | 1, direction: number): FishManeuver {
  return { kind: pattern[behavior][index], direction, elapsed: 0, matchedFirst: 0, matchedSecond: 0 };
}

export function fishManeuverHold(move: FishManeuver): boolean {
  if (move.kind === 'shake') return move.elapsed >= FISH_MANEUVER_WARNING + FISH_MANEUVER_RESPONSE / 2;
  return move.kind === 'cover' || move.kind === 'dash';
}

export function tickFishManeuver(move: FishManeuver, holding: boolean) {
  const response = move.elapsed - FISH_MANEUVER_WARNING;
  const matches = response >= 0 && holding === fishManeuverHold(move);
  const first = response < FISH_MANEUVER_RESPONSE / 2;
  const next: FishManeuver = { ...move, elapsed: move.elapsed + 1,
    matchedFirst: move.matchedFirst + Number(matches && first),
    matchedSecond: move.matchedSecond + Number(matches && !first) };
  if (next.elapsed < FISH_MANEUVER_WARNING + FISH_MANEUVER_RESPONSE) return { next, success: null };
  const success = move.kind === 'shake'
    ? next.matchedFirst >= 10 && next.matchedSecond >= 10
    : next.matchedFirst + next.matchedSecond >= 24;
  return { next, success };
}
