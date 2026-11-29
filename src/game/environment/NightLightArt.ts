import Phaser from 'phaser';
import type { MapId } from '../../shared/types';
import { getStaticZonePropSpecs } from '../../shared/world/zonePropColliders';
import extIds from '../art/worldExtendedArtIds.json';
import { WORLD_PROPS_KEY } from '../art/worldAtlas';
import sheetUrl from './art/night-lights.png?url';

const KEY = 'world-night-lights';
const LIGHT_DEPTH = 9391;

type Fixture = { x: number; y: number; kind: 'lamp' | 'torch' | 'campfire'; phase: number };
type AnimatedLight = { image: Phaser.GameObjects.Image; kind: 'lamp' | 'torch' | 'firefly'; phase: number };
const FIREFLIES = [[109, 506], [162, 553], [257, 414], [194, 355], [351, 313], [284, 209]] as const;

export class NightLightArt {
  private fixtures: readonly Fixture[] = [];
  private emissions: Phaser.GameObjects.Image[] = [];
  private animated: AnimatedLight[] = [];
  private fire: Phaser.GameObjects.Sprite | null = null;
  private mapId: MapId | null = null;
  private loaded = false;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private lastFrame = -1;
  private lastStrength = -1;

  constructor(private readonly scene: Phaser.Scene) {
    if (scene.textures.exists(KEY)) {
      this.loaded = true;
      return;
    }
    const image = new Image();
    image.src = sheetUrl;
    void image.decode().then(() => {
      if (this.mapId === null) return;
      const texture = scene.textures.addImage(KEY, image);
      if (!texture) return;
      for (let i = 0; i < 5; i += 1) texture.add(`lamp${i}`, 0, i * 12, 0, 9, 14);
      for (let i = 0; i < 3; i += 1) texture.add(`torch${i}`, 0, i * 8, 16, 4, 22);
      for (let i = 0; i < 8; i += 1) texture.add(`fly${i}`, 0, i * 16, 44, 16, 16);
      texture.add('farmhouse', 0, 80, 0, 80, 108);
      texture.add('cafe', 0, 160, 0, 96, 75);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.loaded = true;
      this.create();
    }).catch(() => { /* The lightmap still renders its procedural fixture fallback. */ });
  }

  get ready() { return this.loaded; }

  bind(mapId: MapId, fixtures: readonly Fixture[]): void {
    this.clear();
    this.mapId = mapId;
    this.fixtures = fixtures;
    if (this.loaded) this.create();
  }

  private create(): void {
    const mapId = this.mapId;
    if (!mapId) return;
    for (const { x, y, kind, phase } of this.fixtures) {
      if (kind === 'campfire') {
        if (this.scene.anims.exists('olw-fire') && this.scene.textures.exists(WORLD_PROPS_KEY)) {
          this.fire = this.scene.add.sprite(x, y + 4, WORLD_PROPS_KEY, `${extIds.sheets.fire}:0`)
            .setOrigin(0.5, 1).setScale(0.72).setDepth(LIGHT_DEPTH).setVisible(false);
          if (!this.reduced.matches) this.fire.play('olw-fire');
        }
        continue;
      }
      const frame = kind === 'torch' ? 'torch0' : 'lamp0';
      const image = this.scene.add.image(x, y, KEY, frame).setDepth(LIGHT_DEPTH).setAlpha(0);
      // Match the source pixel art to OLW's 16px tile scale.
      if (kind === 'torch') image.setOrigin(0.5, 0.21).setScale(0.75);
      this.animated.push({ image, kind, phase });
    }
    for (const prop of getStaticZonePropSpecs(mapId)) {
      const frame = prop.textureKey === 'donor-hollowmere-farmhouse' ? 'farmhouse'
        : prop.textureKey === 'donor-hollowmere-cafe' ? 'cafe' : null;
      if (!frame || !this.scene.textures.exists(prop.textureKey)) continue;
      const mask = this.scene.add.image((prop.tileX + 0.5) * 16, (prop.tileY + 1) * 16, KEY, frame)
        .setOrigin(0.5, 1).setScale(prop.scale * 2).setDepth(LIGHT_DEPTH).setAlpha(0);
      this.emissions.push(mask);
    }
    if (mapId === 'forest') {
      for (const [i, [x, y]] of FIREFLIES.entries()) {
        const image = this.scene.add.image(x, y, KEY, 'fly0').setDepth(LIGHT_DEPTH).setAlpha(0);
        this.animated.push({ image, kind: 'firefly', phase: i * 3 });
      }
    }
  }

  update(strength: number, seconds: number): void {
    const frame = this.reduced.matches || strength < 0.02 ? 0 : Math.floor(seconds * 6);
    const quantized = Math.round(strength * 64) / 64;
    if (frame === this.lastFrame && quantized === this.lastStrength) return;
    this.lastStrength = quantized;
    for (const { image, kind, phase } of this.animated) {
      image.setAlpha(strength * (kind === 'firefly' ? 0.53 : 0.97));
      if (frame === this.lastFrame || strength < 0.02) continue;
      const index = frame + phase;
      if (kind === 'firefly') image.setFrame(`fly${index % 8}`);
      else if (kind === 'torch') image.setFrame(`torch${index % 3}`);
      else image.setFrame(`lamp${1 + index % 4}`);
    }
    for (const image of this.emissions) image.setAlpha(strength * 0.96);
    this.fire?.setVisible(strength > 0.02).setAlpha(strength);
    this.lastFrame = frame;
  }

  private clear(): void {
    for (const { image } of this.animated) image.destroy();
    for (const image of this.emissions) image.destroy();
    this.fire?.destroy();
    this.fire = null;
    this.emissions = [];
    this.animated = [];
    this.lastFrame = -1;
    this.lastStrength = -1;
  }

  destroy(): void {
    this.mapId = null;
    this.clear();
  }
}
