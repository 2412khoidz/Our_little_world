import type Phaser from 'phaser';
import { avatarConfigsEqual, DEFAULT_AVATAR_PARTNER_A, DEFAULT_AVATAR_PARTNER_B } from '../../shared/avatar';
import { BONDING_CLIPS, BONDING_HEART_MS, type BondingKind, sampleBondingClip } from '../../shared/couple/coupleBonding';
import type { AvatarConfig } from '../../shared/types';
import { ART_ATLAS_PATH } from '../art/atlasProfile';
import { avatarIdleFrame, ensurePhaserAvatarTexture } from '../art/phaserAvatarTexture';

const ATLAS_KEY = 'couple-bonding-art';
const WIDTH = 48;
const HEIGHT = 32;
const ORIGIN_Y = 0.88;
const kinds = Object.keys(BONDING_CLIPS) as BondingKind[];

export function preloadCoupleBondingArt(scene: Phaser.Scene): void {
  if (import.meta.env.VITE_OLW_BONDING_ART === true && !scene.textures.exists(ATLAS_KEY)) {
    scene.load.image(ATLAS_KEY, ART_ATLAS_PATH + '/bonding.png');
  }
}

function bareFace(avatar: AvatarConfig): AvatarConfig {
  return avatar.accessory === 'glasses' ? { ...avatar, accessory: 'none' } : avatar;
}

type Actor = { sprite: Phaser.GameObjects.Sprite; avatar: AvatarConfig };
type HiddenActor = { sprite: Phaser.GameObjects.Sprite; alpha: number };

export class CoupleBondingRenderer {
  private readonly pair: Phaser.GameObjects.Image;
  private readonly actors: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private readonly heart: Phaser.GameObjects.Graphics;
  private hidden: readonly [HiddenActor, HiddenActor] | null = null;
  private rigAvatars: readonly [AvatarConfig, AvatarConfig] | null = null;
  private rigKeys: readonly [string, string] = ['', ''];
  private readonly hasArtwork: boolean;
  frame = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.hasArtwork = scene.textures.exists(ATLAS_KEY);
    if (this.hasArtwork) {
      const atlas = scene.textures.get(ATLAS_KEY);
      for (const [row, kind] of kinds.entries()) {
        for (let frame = 0; frame < BONDING_CLIPS[kind].holds.length; frame++) {
          const name = kind + ':' + frame;
          if (!atlas.has(name)) atlas.add(name, 0, frame * WIDTH, row * HEIGHT, WIDTH, HEIGHT);
        }
      }
    }
    this.pair = scene.add.image(0, 0, this.hasArtwork ? ATLAS_KEY : '__DEFAULT')
      .setOrigin(0.5, ORIGIN_Y).setVisible(false);
    this.actors = [scene.add.image(0, 0, '__DEFAULT'), scene.add.image(0, 0, '__DEFAULT')];
    for (const actor of this.actors) actor.setOrigin(0.5, ORIGIN_Y).setVisible(false);
    this.heart = scene.add.graphics().setVisible(false);
    this.heart.fillStyle(0xf76495)
      .fillRect(-2, -6, 2, 1).fillRect(1, -6, 2, 1)
      .fillRect(-3, -5, 7, 2).fillRect(-2, -3, 5, 1)
      .fillStyle(0xb63c68).fillRect(-1, -2, 3, 1).fillRect(0, -1, 1, 1)
      .fillStyle(0xffb8ce).fillRect(-2, -5, 2, 1);
  }

  render(kind: BondingKind, elapsed: number, local: Actor, partner: Actor, scale: number): boolean {
    const pose = sampleBondingClip(kind, elapsed);
    if (!pose) {
      this.clear();
      return false;
    }
    this.frame = pose.frame;
    if (this.hidden?.[0].sprite !== local.sprite || this.hidden?.[1].sprite !== partner.sprite) {
      this.clear();
      this.hidden = [
        { sprite: local.sprite, alpha: local.sprite.alpha },
        { sprite: partner.sprite, alpha: partner.sprite.alpha },
      ];
    }
    local.sprite.setAlpha(0);
    partner.sprite.setAlpha(0);
    const left = local.sprite.x <= partner.sprite.x ? local : partner;
    const right = left === local ? partner : local;
    const x = (local.sprite.x + partner.sprite.x) / 2;
    const y = (local.sprite.y + partner.sprite.y) / 2;
    const depth = Math.max(local.sprite.depth, partner.sprite.depth) + 0.05;
    const leftIsMay = avatarConfigsEqual(bareFace(left.avatar), bareFace(DEFAULT_AVATAR_PARTNER_A));
    const rightIsMay = avatarConfigsEqual(bareFace(right.avatar), bareFace(DEFAULT_AVATAR_PARTNER_A));
    const rightIsNang = avatarConfigsEqual(right.avatar, DEFAULT_AVATAR_PARTNER_B);
    const leftIsNang = avatarConfigsEqual(left.avatar, DEFAULT_AVATAR_PARTNER_B);
    const useArt = this.hasArtwork && ((leftIsMay && rightIsNang) || (rightIsMay && leftIsNang));
    this.pair.setVisible(useArt);
    if (useArt) {
      this.pair.setTexture(ATLAS_KEY, kind + ':' + pose.frame).setFlipX(rightIsMay)
        .setDepth(depth).setPosition(Math.round(x), Math.round(y)).setScale(scale);
      for (const actor of this.actors) actor.setVisible(false);
    } else {
      this.renderAvatars(kind, pose.frame, left.avatar, right.avatar, x, y, depth, scale);
    }

    const { contact } = BONDING_CLIPS[kind];
    const heartProgress = pose.heartElapsedMs / BONDING_HEART_MS;
    const showHeart = heartProgress >= 0 && heartProgress < 1;
    this.heart.setVisible(showHeart);
    if (showHeart) {
      const contactX = contact.x - WIDTH / 2;
      this.heart.setPosition(
        Math.round(x + contactX * scale * (useArt && rightIsMay ? -1 : 1)),
        Math.round(y + (contact.y - HEIGHT * ORIGIN_Y - 2 - 11 * heartProgress) * scale),
      ).setScale(scale).setDepth(depth + 0.2).setAlpha(Math.min(1, 2 * (1 - heartProgress)));
    }
    return true;
  }

  get heartVisible(): boolean {
    return this.heart.visible;
  }

  get usesArtwork(): boolean {
    return this.pair.visible;
  }

  private renderAvatars(
    kind: BondingKind, frame: number, left: AvatarConfig, right: AvatarConfig,
    x: number, y: number, depth: number, scale: number,
  ): void {
    if (!this.rigAvatars || !avatarConfigsEqual(left, this.rigAvatars[0]) ||
      !avatarConfigsEqual(right, this.rigAvatars[1])) {
      this.rigAvatars = [left, right];
      this.rigKeys = [ensurePhaserAvatarTexture(this.scene, bareFace(left)),
        ensurePhaserAvatarTexture(this.scene, bareFace(right))];
    }
    const clip = BONDING_CLIPS[kind];
    const step = [0, 0.25, 0.65, 0.85, 1, 1, 0.4, 0][frame] ?? 0;
    const together = clip.facing === 'partner';
    const gap = (together ? 9 - step * 4 : 8) * scale;
    for (const [index, actor] of this.actors.entries()) {
      const side = index === 0 ? -1 : 1;
      const facing = together && !(kind === 'kiss_cheek' && index === 0)
        ? index === 0 ? 'right' : 'left'
        : 'down';
      const lean = kind === 'lean_shoulder' && index === 1 ? -14 : together ? -side * 5 : 0;
      const key = this.rigKeys[index]!;
      actor.setTexture(key, avatarIdleFrame(key, facing))
        .setPosition(Math.round(x + side * gap), Math.round(y))
        .setScale(scale).setAngle(lean * step).setDepth(depth + index * 0.01).setVisible(true);
    }
  }

  clear(): void {
    if (this.hidden) {
      for (const { sprite, alpha } of this.hidden) {
        if (sprite.scene) sprite.setAlpha(alpha);
      }
      this.hidden = null;
    }
    this.pair.setVisible(false);
    for (const actor of this.actors) actor.setVisible(false);
    this.heart.setVisible(false);
  }

  destroy(): void {
    this.clear();
    this.pair.destroy();
    for (const actor of this.actors) actor.destroy();
    this.heart.destroy();
  }
}
