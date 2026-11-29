import Phaser from 'phaser';
import type { CalendarSeason } from '../../shared/world/worldCalendar';
import { getStaticZonePropSpecs } from '../../shared/world/zonePropColliders';
import manifest from './art/farm-patches.json';

const BASE = 'donor-cabacos-ts_map';
const VARIANT = 'env-farm-tiles';
const ROOFS = 'env-farm-roofs';
const TILE = 16;
const sheets = {
  spring: () => import('./art/farm-spring.png?url&no-inline'),
  fall: () => import('./art/farm-fall.png?url&no-inline'),
  winter: () => import('./art/farm-winter.png?url&no-inline'),
};
const roofSpecs = getStaticZonePropSpecs('farm');

async function decodeSheet(season: keyof typeof sheets): Promise<HTMLImageElement> {
  const { default: url } = await sheets[season]();
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export class FarmSeasonalArt {
  private requested: CalendarSeason | null = null;
  private revision = 0;
  private tileset: Phaser.Tilemaps.Tileset | null = null;
  private roofs: Phaser.GameObjects.Image[] = [];
  private farm = false;
  applied: CalendarSeason | null = null;
  failed = false;

  constructor(private readonly scene: Phaser.Scene) {}

  bind(map: Phaser.Tilemaps.Tilemap | null, farm = false): void {
    this.farm = farm;
    this.revision += 1;
    if (this.tileset) this.tileset.setImage(this.scene.textures.get(BASE));
    this.clearAssets();
    this.tileset = map?.getTileset('ts_map') ?? null;
    this.requested = null;
    this.applied = null;
    this.failed = false;
  }

  request(season: CalendarSeason): void {
    const tileset = this.tileset;
    if (!tileset || this.requested === season) return;
    this.requested = season;
    this.failed = false;
    const revision = ++this.revision;
    if (season === 'summer') {
      tileset.setImage(this.scene.textures.get(BASE));
      this.clearAssets();
      this.applied = season;
      return;
    }
    void decodeSheet(season).then((sheet) => {
      if (revision !== this.revision) return;
      // Preserve the source atlas dimensions, tile GIDs and all unpatched features.
      const textures = this.scene.textures;
      const baseTexture = textures.get(BASE);
      const frame = baseTexture.get();
      const canvas = document.createElement('canvas');
      canvas.width = frame.width;
      canvas.height = frame.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Seasonal canvas unavailable');
      context.drawImage(frame.source.image as CanvasImageSource, 0, 0);
      const columns = canvas.width / TILE;
      for (const [slot, gid] of manifest.tileIds.entries()) {
        const x = (gid - 1) % columns * TILE;
        const y = Math.floor((gid - 1) / columns) * TILE;
        const sourceX = slot % manifest.columns * TILE;
        const sourceY = Math.floor(slot / manifest.columns) * TILE;
        context.clearRect(x, y, TILE, TILE);
        context.drawImage(sheet, sourceX, sourceY, TILE, TILE, x, y, TILE, TILE);
      }
      tileset.setImage(baseTexture);
      this.clearAssets();
      const texture = textures.addCanvas(VARIANT, canvas);
      if (!texture) throw new Error('Seasonal texture unavailable');
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      tileset.setImage(texture);
      if (season === 'winter' && this.farm) this.addRoofs(sheet);
      this.applied = season;
    }).catch(() => {
      if (revision !== this.revision) return;
      tileset.setImage(this.scene.textures.get(BASE));
      this.clearAssets();
      this.applied = 'summer';
      this.failed = true;
    });
  }

  private addRoofs(sheet: HTMLImageElement): void {
    const texture = this.scene.textures.addImage(ROOFS, sheet);
    if (!texture) return;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    for (const [name, x, y, width, height] of manifest.roofs as [string, number, number, number, number][]) {
      const anchor = roofSpecs.find((entry) => entry.textureKey === `donor-hollowmere-${name}`);
      if (!anchor || !this.scene.textures.exists(anchor.textureKey)) continue;
      const sprite = this.scene.textures.getFrame(anchor.textureKey);
      if (!sprite) continue;
      texture.add(name, 0, x, y, width, height);
      const px = Math.round((anchor.tileX + 0.5) * TILE);
      const py = Math.round((anchor.tileY + 1) * TILE);
      this.roofs.push(this.scene.add
        .image(px - sprite.width * anchor.scale / 2, py - sprite.height * anchor.scale, ROOFS, name)
        .setOrigin(0).setScale(anchor.scale).setDepth(py + 0.05));
    }
  }

  private clearAssets(): void {
    for (const roof of this.roofs) roof.destroy();
    this.roofs = [];
    for (const key of [VARIANT, ROOFS]) {
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    }
  }

  destroy(): void {
    this.bind(null);
  }
}
