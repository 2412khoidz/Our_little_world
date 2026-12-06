import type { CouplePostureKind } from './coupleTypes';

export const BONDING_START_LEAD_MS = 300;
export const BONDING_HEART_MS = 360;
const SEAM_BLEND_MS = 120;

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

export interface BondingPose {
  frame: number;
  artworkAlpha: number;
  motion: number;
  heartElapsedMs: number;
}

export function isBondingKind(posture: CouplePostureKind): posture is BondingKind {
  return Object.hasOwn(BONDING_CLIPS, posture);
}

function ease(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}

const motionKeys = [0, 0, 0.4, 0.75, 0.95, 1, 0.45, 0];

function samplePose(frame: number, elapsed: number, duration: number): BondingPose {
  const progress = ease(elapsed / duration);
  const startMotion = motionKeys[frame]!;
  const motion = startMotion + ((motionKeys[frame + 1] ?? startMotion) - startMotion) * progress;
  const artworkAlpha = frame === 0 || frame === 7 ? 0 :
    frame === 1 ? ease(elapsed / SEAM_BLEND_MS) :
      frame === 6 ? ease((duration - elapsed) / SEAM_BLEND_MS) : 1;
  return { frame, artworkAlpha, motion, heartElapsedMs: -1 };
}

export function getBondingContactAtMs(kind: BondingKind): number {
  const { holds, contact } = BONDING_CLIPS[kind];
  return holds.slice(0, contact.frame).reduce((total, ms) => total + ms, 0);
}

export function sampleBondingClip(kind: BondingKind, elapsedMs: number): BondingPose | null {
  const clip: BondingClip = BONDING_CLIPS[kind];
  const contactAt = getBondingContactAtMs(kind);
  let remaining = Math.max(0, elapsedMs);
  for (const [frame, duration] of clip.holds.entries()) {
    if (remaining < duration || clip.holdAt === frame) {
      const sample = samplePose(frame, Math.min(remaining, duration), duration);
      if (clip.holdAt === frame) sample.motion = motionKeys[frame]!;
      sample.heartElapsedMs = elapsedMs - contactAt;
      return sample;
    }
    remaining -= duration;
  }
  return null;
}

export function sampleBondingRelease(kind: BondingKind, from: BondingPose, elapsedMs: number): BondingPose | null {
  const clip: BondingClip = BONDING_CLIPS[kind];
  if (clip.holdAt !== undefined && from.frame === clip.holdAt) {
    // Continue from the held pose through the existing separation frames.
    let remaining = elapsedMs;
    for (let frame = clip.holdAt + 1; frame < clip.holds.length; frame++) {
      const duration = Math.min(140, clip.holds[frame]!);
      if (remaining < duration) return samplePose(frame, remaining, duration);
      remaining -= duration;
    }
    return null;
  }
  // An early exit returns from the current pose instead of advancing to contact.
  const duration = 250;
  if (elapsedMs >= duration) return null;
  const weight = 1 - ease(elapsedMs / 160);
  return {
    frame: weight > 0 ? from.frame : 7,
    artworkAlpha: from.artworkAlpha * weight,
    motion: from.motion * weight,
    heartElapsedMs: -1,
  };
}
