import type Phaser from 'phaser';
import {
  DEFAULT_AVATAR_PARTNER_A,
  OUTFIT_COLOR_OPTIONS,
  SKIN_TONE_OPTIONS,
} from '../../shared/avatar';
import { computeSharedHandAnchor, type TwoBoneArmPose } from '../../shared/couple/coupleHandKinematics';
import {
  evaluateCouplePhase,
  type CoupleAnimationPhase,
} from '../../shared/couple/coupleStateMachine';
import type { CouplePostureKind } from '../../shared/couple/coupleTypes';
import type { AvatarConfig, Direction } from '../../shared/types';

export interface CoupleRenderFrameInput {
  localX: number;
  localY: number;
  localFacing: Direction;
  localMoving: boolean;
  localPosture: CouplePostureKind;
  localAvatar: AvatarConfig | null;
  partnerX: number;
  partnerY: number;
  partnerFacing: Direction;
  partnerMoving: boolean;
  partnerPosture: CouplePostureKind;
  partnerAvatar: AvatarConfig | null;
  phaseStartedAtMs: number;
  releaseStartedAtMs: number | null;
  releasing: boolean;
  sameRoom: boolean;
  scale: number;
  timeMs: number;
}

interface PaletteRgb {
  skin: number;
  outfit: number;
  outfitShade: number;
}

const OUTLINE_HEX = 0x3d2a24;

function hexToNumber(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

function resolveAvatarColors(config: AvatarConfig | null): PaletteRgb {
  const safe = config ?? DEFAULT_AVATAR_PARTNER_A;
  const skin = SKIN_TONE_OPTIONS.find((s) => s.id === safe.skinTone) ?? SKIN_TONE_OPTIONS[1]!;
  const outfit =
    OUTFIT_COLOR_OPTIONS.find((o) => o.id === safe.outfitColor) ?? OUTFIT_COLOR_OPTIONS[1]!;
  return {
    skin: hexToNumber(skin.baseHex),
    outfit: hexToNumber(outfit.baseHex),
    outfitShade: hexToNumber(outfit.shadeHex),
  };
}

/**
 * Dual-layer (background behind-body + foreground over-body) pixel-perfect P0 couple arm & hand
 * contact renderer. Draws jointed arms for hold_hands and wrapped multi-layer
 * embrace arms for hug without ever substituting emojis or text labels.
 */
export class CoupleAnimationRenderer {
  private readonly backGfx: Phaser.GameObjects.Graphics;
  private readonly frontGfx: Phaser.GameObjects.Graphics;

  lastRenderedPhase: CoupleAnimationPhase | 'none' = 'none';
  lastHandGapPx = Infinity;
  lastHoldHandsFacing: Direction | null = null;

  constructor(scene: Phaser.Scene) {
    this.backGfx = scene.add.graphics().setDepth(9000);
    this.frontGfx = scene.add.graphics().setDepth(9010);
  }

  private snap(v: number, s: number): number {
    return Math.round(v / s) * s;
  }

  private drawPixelBlock(
    gfx: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    wPx: number,
    hPx: number,
    fill: number,
    s: number,
    withOutline = true,
  ): void {
    const x = this.snap(cx - (wPx * s) / 2, s);
    const y = this.snap(cy - (hPx * s) / 2, s);
    const w = Math.max(s, Math.round(wPx * s));
    const h = Math.max(s, Math.round(hPx * s));
    if (withOutline) {
      gfx.fillStyle(OUTLINE_HEX, 1);
      gfx.fillRect(x - s * 0.5, y - s * 0.5, w + s, h + s);
    }
    gfx.fillStyle(fill, 1);
    gfx.fillRect(x, y, w, h);
  }

  /** Rasterizes an integer-snapped pixel arm segment with dark outline border. */
  private drawPixelArmSegment(
    gfx: Phaser.GameObjects.Graphics,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    fill: number,
    shade: number,
    s: number,
  ): void {
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(dist / Math.max(1, s * 0.85)));

    // 1. Outline pass first so sleeve interior remains solid & cohesive
    gfx.fillStyle(OUTLINE_HEX, 1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const px = this.snap(ax + (bx - ax) * t, s);
      const py = this.snap(ay + (by - ay) * t, s);
      gfx.fillRect(px - s * 0.95, py - s * 0.95, 1.9 * s, 1.9 * s);
    }

    // 2. Sleeve shade underside + top highlight
    gfx.fillStyle(shade, 1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const px = this.snap(ax + (bx - ax) * t, s);
      const py = this.snap(ay + (by - ay) * t, s);
      gfx.fillRect(px - s * 0.5, py - s * 0.15, 1.15 * s, 1.15 * s);
    }

    gfx.fillStyle(fill, 1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const px = this.snap(ax + (bx - ax) * t, s);
      const py = this.snap(ay + (by - ay) * t, s);
      gfx.fillRect(px - s * 0.5, py - s * 0.45, 1.15 * s, 0.9 * s);
    }
  }

  private drawHoldHandsSleeve(
    gfx: Phaser.GameObjects.Graphics, arm: TwoBoneArmPose, palette: PaletteRgb, s: number,
  ): void {
    const points = [arm.shoulder, arm.elbow, arm.wrist];
    for (const [outline, color] of [[true, OUTLINE_HEX], [false, palette.outfit]] as const) {
      gfx.fillStyle(color);
      for (let segment = 0; segment < points.length - 1; segment++) {
        const from = points[segment]!;
        const to = points[segment + 1]!;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / s));
        for (let i = 0; i <= steps; i++) {
          const x = this.snap(from.x + (to.x - from.x) * i / steps, s);
          const y = this.snap(from.y + (to.y - from.y) * i / steps, s);
          if (outline) {
            gfx.fillRect(x - s, y, 3 * s, s);
            gfx.fillRect(x, y - s, s, 3 * s);
          } else {
            gfx.fillRect(x, y, s, s);
          }
        }
      }
    }
  }

  update(input: CoupleRenderFrameInput): void {
    this.backGfx.clear();
    this.frontGfx.clear();
    this.lastHandGapPx = Infinity;
    this.lastHoldHandsFacing = null;

    const kind =
      input.localPosture === 'hug' || input.localPosture === 'hold_hands'
        ? input.localPosture
        : null;

    if (!input.sameRoom || !kind) {
      this.backGfx.setVisible(false);
      this.frontGfx.setVisible(false);
      this.lastRenderedPhase = 'none';
      this.lastHandGapPx = Infinity;
      return;
    }

    const s = Math.max(1, input.scale);
    const maxRenderDist = 56 * s;
    const dist = Math.hypot(input.partnerX - input.localX, input.partnerY - input.localY);
    if (dist > maxRenderDist) {
      this.backGfx.setVisible(false);
      this.frontGfx.setVisible(false);
      this.lastRenderedPhase = 'none';
      this.lastHandGapPx = Infinity;
      return;
    }

    if (input.partnerPosture !== kind && !input.releasing) {
      this.backGfx.setVisible(false);
      this.frontGfx.setVisible(false);
      this.lastRenderedPhase = 'none';
      return;
    }

    const moving = input.localMoving || input.partnerMoving;
    const phaseSnap = evaluateCouplePhase(kind, input.phaseStartedAtMs, input.timeMs, {
      moving,
      releasing: input.releasing,
      releaseStartedAtMs: input.releaseStartedAtMs,
    });
    this.lastRenderedPhase = phaseSnap.phase;

    const leftIsLocal = input.localX < input.partnerX ||
      (input.localX === input.partnerX && input.localY <= input.partnerY);
    const lx = leftIsLocal ? input.localX : input.partnerX;
    const ly = leftIsLocal ? input.localY : input.partnerY;
    const lFacing = leftIsLocal ? input.localFacing : input.partnerFacing;
    const rx = leftIsLocal ? input.partnerX : input.localX;
    const ry = leftIsLocal ? input.partnerY : input.localY;
    const rFacing = leftIsLocal ? input.partnerFacing : input.localFacing;

    const leftPalette = resolveAvatarColors(leftIsLocal ? input.localAvatar : input.partnerAvatar);
    const rightPalette = resolveAvatarColors(leftIsLocal ? input.partnerAvatar : input.localAvatar);

    const minDepth = Math.min(ly, ry);
    const maxDepth = Math.max(ly, ry);
    this.backGfx.setDepth(minDepth - 0.8);
    this.frontGfx.setDepth(maxDepth + 2.5);
    this.backGfx.setVisible(true);
    this.frontGfx.setVisible(true);

    if (kind === 'hold_hands') {
      const contactPose = computeSharedHandAnchor({
        ax: lx,
        ay: ly,
        aFacing: lFacing,
        bx: rx,
        by: ry,
        bFacing: rFacing,
        reachAlpha: phaseSnap.contactWeight,
        walkPhaseRad: input.timeMs / (moving ? 115 : 340),
        moving,
        scale: s,
      });
      if (!contactPose.reachable || contactPose.distPx > s || phaseSnap.contactWeight < 0.85) {
        this.lastRenderedPhase = 'none';
        return;
      }
      this.lastHandGapPx = contactPose.distPx;
      this.lastHoldHandsFacing = lFacing;
      const layer = lFacing === 'down' ? this.frontGfx : this.backGfx;
      this.drawHoldHandsSleeve(layer, contactPose.leftArm, leftPalette, s);
      this.drawHoldHandsSleeve(layer, contactPose.rightArm, rightPalette, s);
      const x = this.snap(contactPose.anchorX - 0.5 * s, s);
      const y = this.snap(contactPose.anchorY, s);
      layer.fillStyle(OUTLINE_HEX).fillRect(x - s, y, 4 * s, s).fillRect(x, y - s, 2 * s, 3 * s);
      layer.fillStyle(leftPalette.skin).fillRect(x, y, s, s);
      layer.fillStyle(rightPalette.skin).fillRect(x + s, y, s, s);
      return;
    }

    // P0 Hug Animation: approach -> embrace (wrapped multi-layer arms on torso/back below faces) -> hold -> release
    const w = phaseSnap.contactWeight;
    const breathY =
      phaseSnap.phase === 'hold' ? Math.sin(input.timeMs / 420) * 0.35 * s : 0;
    const frontPartnerIsLeft = ly >= ry;
    const fgX = frontPartnerIsLeft ? lx : rx;
    const fgY = frontPartnerIsLeft ? ly : ry;
    const bgX = frontPartnerIsLeft ? rx : lx;
    const bgY = frontPartnerIsLeft ? ry : ly;
    const fgPalette = frontPartnerIsLeft ? leftPalette : rightPalette;
    const bgPalette = frontPartnerIsLeft ? rightPalette : leftPalette;
    const fgDirSign = frontPartnerIsLeft ? 1 : -1;

    // 1. Background arm (far partner reaching behind foreground partner's back at waist level)
    const bgShoulder = { x: bgX - fgDirSign * 1.2 * s, y: bgY - 4.3 * s + breathY };
    const bgTarget = {
      x: bgShoulder.x + (fgX - bgX - fgDirSign * 1.8 * s) * w,
      y: fgY - 3.2 * s + breathY,
    };
    this.drawPixelArmSegment(
      this.backGfx,
      bgShoulder.x,
      bgShoulder.y,
      bgTarget.x,
      bgTarget.y,
      bgPalette.outfit,
      bgPalette.outfitShade,
      s,
    );
    this.drawPixelBlock(this.backGfx, bgTarget.x, bgTarget.y, 1.4, 1.4, bgPalette.skin, s);

    // 2. Foreground embracing arm wrapping cleanly across torso/waist onto partner's upper back (below chin/glasses)
    const fgShoulder = { x: fgX - fgDirSign * 1.2 * s, y: fgY - 4.4 * s + breathY };
    const midElbow = {
      x: fgShoulder.x + ((fgX + bgX) * 0.5 - fgShoulder.x) * w,
      y: fgY - 3.0 * s + breathY,
    };
    const wrapWrist = {
      x: bgX + fgDirSign * 2.4 * w * s,
      y: bgY - 4.2 * s + breathY * 0.5,
    };
    this.drawPixelArmSegment(
      this.frontGfx,
      fgShoulder.x,
      fgShoulder.y,
      midElbow.x,
      midElbow.y,
      fgPalette.outfit,
      fgPalette.outfitShade,
      s,
    );
    if (w > 0.2) {
      this.drawPixelArmSegment(
        this.frontGfx,
        midElbow.x,
        midElbow.y,
        midElbow.x + (wrapWrist.x - midElbow.x) * w,
        midElbow.y + (wrapWrist.y - midElbow.y) * w,
        fgPalette.outfit,
        fgPalette.outfitShade,
        s,
      );
      this.drawPixelBlock(
        this.frontGfx,
        midElbow.x + (wrapWrist.x - midElbow.x) * w,
        midElbow.y + (wrapWrist.y - midElbow.y) * w,
        1.4,
        1.4,
        fgPalette.skin,
        s,
      );
    }
    this.lastHandGapPx = 0;
  }

  destroy(): void {
    this.backGfx.destroy();
    this.frontGfx.destroy();
  }
}
