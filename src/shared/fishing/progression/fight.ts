import { createRng, deriveSeed } from '../../rng';
import { FISH_BEHAVIORS } from './catalog';
import { FISHING_DT, clamp, type FishingEncounter } from './encounter';

export type FightPhase = 'calm' | 'warning' | 'struggle' | 'resistance' | 'dive' | 'exhaustion' | 'recovery' | 'final';

interface Segment {
  readonly phase: FightPhase;
  readonly seconds: number;
  readonly load: number;
}

const CALM: Segment = { phase: 'calm', seconds: 1.2, load: .24 };
const WARNING: Segment = { phase: 'warning', seconds: .58, load: .33 };
const STRUGGLE: Segment = { phase: 'struggle', seconds: .82, load: .92 };
const RESIST: Segment = { phase: 'resistance', seconds: 1.25, load: .67 };
const DIVE: Segment = { phase: 'dive', seconds: 1.09, load: .84 };
const TIRED: Segment = { phase: 'exhaustion', seconds: 1.28, load: .10 };
const RECOVER: Segment = { phase: 'recovery', seconds: .72, load: .32 };
const FINAL: Segment = { phase: 'final', seconds: 1.05, load: .99 };

const PATTERNS = {
  calm: [CALM, RESIST, CALM, TIRED, RECOVER],
  zigzag: [CALM, WARNING, STRUGGLE, RESIST, WARNING, STRUGGLE, TIRED, RECOVER],
  dart: [CALM, WARNING, STRUGGLE, CALM, TIRED, RECOVER],
  tank: [CALM, WARNING, RESIST, RESIST, TIRED, RECOVER],
  diver: [CALM, WARNING, DIVE, RESIST, WARNING, DIVE, TIRED, RECOVER],
  burst: [CALM, WARNING, STRUGGLE, STRUGGLE, TIRED, RECOVER],
  trickster: [CALM, WARNING, CALM, WARNING, STRUGGLE, TIRED, RECOVER],
  legendary: [CALM, WARNING, DIVE, RESIST, WARNING, STRUGGLE, DIVE, TIRED, RECOVER],
} as const;

export interface FightState {
  readonly phase: FightPhase;
  readonly sequence: number;
  readonly remaining: number;
  readonly targetLoad: number;
  readonly load: number;
  readonly direction: number;
  readonly final: 'pending' | 'warning' | 'active' | 'done';
}

export function initialFight(): FightState {
  return { phase: 'calm', sequence: 0, remaining: 0, targetLoad: CALM.load, load: CALM.load, direction: 1, final: 'pending' };
}

export function tickFight(old: FightState, encounter: FishingEncounter, progress: number): FightState {
  const fish = encounter.fish;
  const traits = FISH_BEHAVIORS[fish.behavior];
  let fight = old;
  const needsFinal = old.final === 'pending' && progress >= .79 && encounter.strength >= .42;
  if (old.remaining <= 0 || needsFinal) {
    const rng = createRng(deriveSeed(encounter.seed, 'fight-phase', old.sequence, fish.sku));
    const pattern = PATTERNS[fish.behavior];
    const starts = pattern.flatMap(({ phase }, index) => phase === 'calm' || phase === 'warning' ? [index] : []);
    const offset = starts[encounter.fightVariant % starts.length] ?? 0;
    const index = old.sequence === 0 ? 0 : (old.sequence + Math.max(0, offset - 1)) % pattern.length;
    let segment: Segment = pattern[index] ?? CALM;
    let final = old.final;
    if (needsFinal) {
      segment = WARNING;
      final = 'warning';
    } else if (old.final === 'warning') {
      segment = FINAL;
      final = 'active';
    } else if (old.final === 'active') {
      segment = TIRED;
      final = 'done';
    }
    const scale = segment.phase === 'warning' ? 1 : (1.23 - .60 * traits.frequency) / fish.pace;
    fight = {
      ...old,
      phase: segment.phase,
      sequence: old.sequence + 1,
      remaining: Math.round(60 * segment.seconds * scale * (.88 + .24 * rng.next())),
      targetLoad: clamp(segment.load * (.64 + .41 * traits.burst) + rng.next() * .08),
      direction: rng.next() < traits.turn ? -old.direction : old.direction,
      final,
    };
  }
  const response = 2.1 + 5.2 * traits.acceleration;
  return {
    ...fight,
    remaining: fight.remaining - 1,
    load: fight.load + (fight.targetLoad - fight.load) * response * FISHING_DT,
  };
}
