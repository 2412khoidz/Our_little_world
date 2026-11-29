import Phaser from 'phaser';
import { getMapDefinition, getMapTilePixelSize } from '../../shared/maps';
import type { MapId } from '../../shared/types';
import { CALENDAR_SEASONS, type CalendarSeason } from '../../shared/world/worldCalendar';

const KEY = 'env-seasonal-decorations';
const ZONES = ['farm', 'village', 'forest', 'garden', 'beach'] as const;
type Zone = typeof ZONES[number];
const SEASON_MARKS: Record<CalendarSeason, readonly [number, number]> = {
  spring: [0x90b779, 0xdde6aa], summer: [0x899c60, 0xc2d784],
  fall: [0xc39153, 0xe6b67c], winter: [0xc2d9de, 0xf3fbfb],
};
const ZONE_MARKS: Partial<Record<Zone, readonly [number, number]>> = {
  forest: [0x638260, 0x94aa7d], beach: [0xba9c70, 0xffe3a5], garden: [0xb3c686, 0xd6e8aa],
};
const TREES: Record<Zone, readonly (readonly [number, number])[]> = {
  farm: [[12, 5], [35, 15], [50, 22], [5, 24], [55, 34]],
  village: [[20, 27], [51, 35], [74, 19]],
  forest: [[5, 32], [19, 12], [21, 22]],
  garden: [[3, 4], [15, 4]],
  beach: [[13, 17], [38, 23]],
};

export function seasonalZone(mapId: MapId): Zone | undefined {
  return ZONES.find((zone) => zone === mapId);
}

export class SeasonalScenery {
  private readonly ground: Phaser.GameObjects.Graphics;
  private map: Zone | undefined;
  private points: { x: number; y: number; seed: number }[] = [];
  private flowers: { sprite: Phaser.GameObjects.Image; x: number; seed: number }[] = [];
  private sprites: Phaser.GameObjects.Image[] = [];
  private wanted: CalendarSeason | null = null;
  private loading: Promise<void> | null = null;
  private alive = true;
  private clock = 0;
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  applied: CalendarSeason | null = null;
  failed = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(8);
  }

  bind(zone: Zone | undefined, map: Phaser.Tilemaps.Tilemap | null): void {
    this.clear();
    this.map = zone;
    this.wanted = this.applied = null;
    this.failed = false;
    this.points = [];
    if (!zone) return;
    const def = getMapDefinition(zone);
    const px = getMapTilePixelSize(zone);
    const layer = (map?.getLayer('land') ?? map?.getLayer('Ground'))?.data;
    const paths = (map?.getLayer('paths') ?? map?.getLayer('Paths'))?.data;
    const soil = map?.getLayer('soil')?.data;
    for (let y = 1; y < def.heightTiles - 1; y += 1) {
      for (let x = 1; x < def.widthTiles - 1; x += 1) {
        if (def.isStaticBlocked(x, y) || (paths?.[y]?.[x]?.index ?? 0) > 1 || (soil?.[y]?.[x]?.index ?? 0) > 0) continue;
        const floor = layer?.[y]?.[x]?.index ?? 1;
        if (floor <= 0 || (zone === 'village' && floor === 1) || (zone === 'forest' && ![2057, 2058, 2121, 2122].includes(floor))) continue;
        const seed = (Math.imul(x + 8, 982451653) ^ Math.imul(y + 17, 961748941)) >>> 0;
        // Groups use a coarser seed to leave quieter stretches between natural clusters.
        const stand = (Math.imul((x >> 2) + 5, 3381247) ^ Math.imul((y >> 2) + 2, 9790031)) & 7;
        if ((seed & 15) < (stand > 3 ? 7 : 2)) {
          this.points.push({ x: x * px + 4 + ((seed >>> 7) & 7), y: y * px + 4 + ((seed >>> 11) & 7), seed });
        }
      }
    }
  }

  request(season: CalendarSeason): void {
    if (!this.map || this.wanted === season) return;
    this.wanted = season;
    this.failed = false;
    if (this.scene.textures.exists(KEY)) {
      this.paint(season, this.map);
      return;
    }
    if (this.loading) return;
    this.loading = import('./art/seasonal-decorations.png?url&no-inline').then(async ({ default: url }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!this.alive) return;
      const texture = this.scene.textures.addSpriteSheet(KEY, image, { frameWidth: 32, frameHeight: 48 });
      if (!texture) throw new Error('Cannot load seasonal decorations');
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      if (this.wanted && this.map) this.paint(this.wanted, this.map);
    }).catch(() => {
      this.failed = true;
    }).finally(() => { this.loading = null; });
  }

  sway(wind: number, deltaMs: number): void {
    if (this.motion.matches) wind = 0;
    if (wind <= 0.04 && !this.clock) return;
    this.clock = wind > 0.04 ? this.clock + Math.min(deltaMs, 50) / 1000 : 0;
    for (const { sprite, x, seed } of this.flowers) {
      sprite.x = x + (this.clock ? Math.round(Math.sin(this.clock * (3 + wind * 3) + seed % 113) * 2.1 * wind) : 0);
      sprite.setRotation(this.clock ? Math.sin(this.clock * 4 + seed % 113) * wind * 0.13 : 0);
    }
  }

  private paint(season: CalendarSeason, zone: Zone): void {
    this.clear();
    const row = CALENDAR_SEASONS.indexOf(season) * 6;
    const [shade, lift] = (season === 'summer' && ZONE_MARKS[zone]) || SEASON_MARKS[season];
    const tileSize = getMapTilePixelSize(zone);
    for (const { x, y, seed } of this.points) {
      const width = 2 + ((seed >>> 5) & 5);
      this.ground.fillStyle(shade, season === 'winter' ? 0.57 : 0.35).fillRect(x, y, width, 2).fillRect(x + 1, y - 1, width - 1, 1);
      this.ground.fillStyle(lift, 0.51).fillRect(x + 1, y, Math.max(1, width - 2), 1);
      if (seed % (zone === 'garden' ? 3 : 5) !== 0) continue;
      const coastal = zone === 'beach';
      const column = season === 'winter' ? 3 + seed % 2 : coastal ? 2 + seed % 3 : season === 'fall' ? 2 + seed % 2 : (seed >>> 4) % 3;
      const sprite = this.scene.add.image(x, y + 3, KEY, row + column)
        .setOrigin(0.5, 1).setScale((coastal ? 0.65 : 0.75) + (seed % 3) * 0.12).setDepth(y + 3);
      this.sprites.push(sprite);
      if (column < 3) this.flowers.push({ sprite, x, seed });
    }
    for (const [i, [tx, ty]] of TREES[zone].entries()) {
      const x = tx * tileSize + tileSize / 2;
      const y = (ty + 1) * tileSize;
      const coastal = zone === 'beach';
      const sprite = this.scene.add.image(x, y, KEY, row + (coastal ? 2 : 5))
        .setOrigin(0.5, 1).setScale(coastal ? 1.15 : zone === 'forest' ? 0.7 : 0.84 + i % 2 * 0.12).setDepth(y);
      this.sprites.push(sprite);
      this.flowers.push({ sprite, x, seed: i * 33 + tx });
    }
    this.applied = season;
  }

  private clear(): void {
    this.ground.clear();
    for (const sprite of this.sprites) sprite.destroy();
    this.sprites = [];
    this.flowers = [];
  }

  destroy(): void {
    this.alive = false;
    this.clear();
    this.ground.destroy();
    if (this.scene.textures.exists(KEY)) this.scene.textures.remove(KEY);
  }
}
