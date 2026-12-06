import type { CouplePostureKind } from './coupleTypes';

export const BONDING_START_LEAD_MS = 300;
export const BONDING_HEART_MS = 360;

interface BondingClip {
  holds: readonly number[];
  contact: { frame: number; x: number; y: number };
  holdAt?: number;
  facing: 'down' | 'partner';
}

// Atlas rows follow this order. Contact coordinates use the 48 × 32 artwork.
export const BONDING_CLIPS = {
  hold_hands: { holds: [270, 145, 145, 145, 240, 520, 175, 180], contact: { frame: 3, x: 24, y: 27 }, facing: 'down' },
  hug: { holds: [270, 150, 160, 175, 620, 210, 180, 180], contact: { frame: 2, x: 24, y: 23 }, holdAt: 4, facing: 'partner' },
  lean_shoulder: { holds: [270, 150, 165, 175, 250, 700, 180, 180], contact: { frame: 2, x: 23, y: 16 }, holdAt: 5, facing: 'down' },
  kiss_cheek: { holds: [270, 145, 145, 155, 200, 165, 165, 180], contact: { frame: 4, x: 24, y: 20 }, facing: 'partner' },
  kiss: { holds: [270, 145, 145, 145, 330, 165, 165, 180], contact: { frame: 4, x: 24, y: 21 }, facing: 'partner' },
  kiss_deep: { holds: [270, 160, 200, 220, 380, 380, 240, 180], contact: { frame: 4, x: 24, y: 22 }, facing: 'partner' },
} as const satisfies Partial<Record<CouplePostureKind, BondingClip>>;

export type BondingKind = keyof typeof BONDING_CLIPS;

export function isBondingKind(posture: CouplePostureKind): posture is BondingKind {
  return Object.hasOwn(BONDING_CLIPS, posture);
}

export function sampleBondingClip(kind: BondingKind, elapsedMs: number) {
  const clip: BondingClip = BONDING_CLIPS[kind];
  const contactAt = clip.holds.slice(0, clip.contact.frame).reduce((total, ms) => total + ms, 0);
  let remaining = Math.max(0, elapsedMs);
  for (const [frame, duration] of clip.holds.entries()) {
    if (remaining < duration || clip.holdAt === frame) {
      return { frame, heartElapsedMs: elapsedMs - contactAt };
    }
    remaining -= duration;
  }
  return null;
}
