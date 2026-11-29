import Phaser from 'phaser';
import type { CalendarSeason } from '../../shared/world/worldCalendar';
import type { MapId } from '../../shared/types';

const KEY = 'env-donor-seasonal-ground';
const FOREST = [2057, 2058, 2093, 2094, 2095, 2096, 2097, 2098, 2099, 2100, 2121, 2122, 2157, 2158, 2159, 2160, 2161, 2162, 2163, 2164, 2165, 2186, 2202, 2221, 2222, 2223, 2224];

const FOREST_COLORS = '05b450 1c8c4e 51c695 45b079 204608 3d651d 1d5319 208714 4cb24c 56cf5d 89f181';
const GARDEN_COLORS = 'c0d470 a4c263 78a158 d2e077 eae178 e8eeaa';
const FOREST_RAMP = {
  spring: '72a96b 50845a 96c38e 82b480 344b2e 576c3e 3b613a 598543 73a550 92b962 c2d68c',
  fall: '94844d 71623f c6a86d b89658 4d4230 68513a 6d5b3a 8c6938 af8241 cc9e53 edc873',
  winter: 'dae8e7 a9c2c4 f3fcf7 c7dedd 244a47 3d6256 36544c 4e7065 83a5a4 b8d3d1 e1eeec',
};
const GARDEN_RAMP = {
  spring: 'c5db89 a4c381 799a67 dbeaa2 f6cf9a ffeaae',
  fall: 'd5ab72 b59661 947747 e6be80 e8a76d f4d09b',
  winter: 'dceced b7cfd5 93aab7 eaf7f3 c5dee5 f4fcfc',
};

export class DonorSeasonalGround {
  private tileset: Phaser.Tilemaps.Tileset | null = null;
  private garden: Phaser.GameObjects.Image | null = null;
  private base: Phaser.Textures.Texture | null = null;
  private baseFrame: Phaser.Textures.Frame | null = null;
  private mapId: 'forest' | 'garden' | null = null;
  private season: CalendarSeason | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  bind(mapId: MapId, map: Phaser.Tilemaps.Tilemap | null, garden: Phaser.GameObjects.Image | null): void {
    this.clear();
    this.mapId = mapId === 'forest' || mapId === 'garden' ? mapId : null;
    this.garden = garden;
    this.tileset = map?.getTileset(mapId === 'forest' ? 'core_outdoor_nature' : 'sprout_grass') ?? null;
    this.base = garden?.texture ?? this.tileset?.image ?? null;
    this.baseFrame = garden?.frame ?? this.base?.get() ?? null;
    this.season = null;
  }

  request(season: CalendarSeason): void {
    const frame = this.baseFrame;
    const zone = this.mapId;
    if (!zone || !frame || season === this.season) return;
    this.season = season;
    this.clear();
    if (season === 'summer') return;
    const canvas = document.createElement('canvas');
    canvas.width = frame.cutWidth;
    canvas.height = frame.cutHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, frame.cutWidth, frame.cutHeight);
    const palette = zone === 'forest' ? FOREST_COLORS : GARDEN_COLORS;
    const ramp = zone === 'forest' ? FOREST_RAMP[season] : GARDEN_RAMP[season];
    const targets = ramp.split(' ').map((hex) => Number.parseInt(hex, 16));
    const colors = new Map(palette.split(' ').map((hex, index) => [Number.parseInt(hex, 16), targets[index]]));
    const regions = zone === 'forest'
      ? FOREST.map((gid) => [(gid - 2049) % 64 * 16, Math.floor((gid - 2049) / 64) * 16, 16, 16] as const)
      : [[0, 0, canvas.width, canvas.height]] as const;
    for (const [x, y, w, h] of regions) {
      const pixels = ctx.getImageData(x, y, w, h);
      const rgb = pixels.data;
      for (let i = 0; i < rgb.length; i += 4) {
        if (!rgb[i + 3]) continue;
        const key = ((rgb[i] ?? 0) << 16) | ((rgb[i + 1] ?? 0) << 8) | (rgb[i + 2] ?? 0);
        const target = colors.get(key);
        if (target === undefined) continue;
        rgb[i] = target >> 16;
        rgb[i + 1] = (target >> 8) & 255;
        rgb[i + 2] = target & 255;
      }
      ctx.putImageData(pixels, x, y);
    }
    const texture = this.scene.textures.addCanvas(KEY, canvas);
    if (!texture) return;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.tileset?.setImage(texture);
    this.garden?.setTexture(KEY);
  }

  private clear(): void {
    if (this.base && this.baseFrame && this.scene.textures.exists(KEY)) {
      this.tileset?.setImage(this.base);
      if (this.garden?.scene) this.garden.setTexture(this.base.key, this.baseFrame.name);
    }
    if (this.scene.textures.exists(KEY)) this.scene.textures.remove(KEY);
  }

  destroy(): void { this.clear(); }
}
