import Phaser from 'phaser';
import { getMapDefinition, getMapTilePixelSize } from '../../shared/maps';
import type { MapId } from '../../shared/types';
import { environmentLighting, smoothstep, type EnvironmentQuality } from '../../shared/world/worldEnvironmentPresentation';

import { NightLightArt } from './NightLightArt';

type Lighting = ReturnType<typeof environmentLighting>;
type RGB = readonly [number, number, number];
type Light = {
  x: number;
  y: number;
  radius: number;
  strength: number;
  kind: 'lamp' | 'torch' | 'campfire' | 'window' | 'room' | 'moon';
  width?: number;
  height?: number;
};

const TEXTURE = 'env-world-lightmap';
const PAD = 64;
const WHITE: RGB = [255, 255, 255];
const NIGHT: Partial<Record<MapId, RGB>> = {
  forest: [29, 43, 79],
  farm: [44, 57, 97],
  village: [65, 79, 130],
  beach: [47, 60, 110],
  garden: [57, 67, 113],
};
const DRY_NIGHT: RGB = [52, 66, 109];
const INDOOR_NIGHT: RGB = [197, 164, 151];
const WATER_NIGHT: RGB = [27, 37, 87];
// Cabacos village embeds its river in land, with a few cascades in building.
const RIVER = new Set([415, 417, 471, 479, 543, 544, 545, 546, 860]);
const CASCADE = new Set([595, 657, 659]);

function light(x: number, y: number, radius: number, kind: Light['kind'], strength: number, width?: number, height?: number): Light {
  return { x, y, radius, kind, strength, width, height };
}

const SOURCES: Partial<Record<MapId, readonly Light[]>> = {
  farm: [
    light(117, 118, 52, 'window', 0.92, 8, 10), light(153, 118, 52, 'window', 0.92, 8, 10),
    light(287, 338, 65, 'torch', 0.79), light(329, 351, 57, 'lamp', 0.93),
    light(216, 90, 60, 'lamp', 0.92),
    light(472, 320, 65, 'lamp', 0.92), light(1000, 354, 61, 'lamp', 0.9),
  ],
  village: [
    light(256, 530, 74, 'lamp', 0.96), light(520, 387, 74, 'lamp', 0.96),
    light(440, 584, 72, 'lamp', 0.96), light(680, 448, 74, 'lamp', 0.96),
    light(1272, 408, 70, 'lamp', 0.95), light(548, 507, 70, 'lamp', 0.96),
    light(303, 458, 46, 'window', 0.84, 4, 5), light(322, 455, 39, 'window', 0.82, 4, 5),
    light(530, 354, 54, 'window', 0.91, 4, 5), light(552, 354, 50, 'window', 0.91, 4, 5),
    light(413, 549, 51, 'window', 0.89, 4, 5), light(431, 549, 47, 'window', 0.89, 4, 5),
    light(559, 184, 57, 'window', 0.89, 4, 5),
    light(315, 468, 59, 'window', 0.75),
  ],
  forest: [
    light(151, 609, 37, 'torch', 0.54), light(208, 462, 56, 'moon', 0.26),
    light(343, 299, 56, 'moon', 0.32), light(115, 207, 47, 'moon', 0.28),
  ],
  beach: [
    light(232, 184, 64, 'window', 0.86), light(344, 248, 61, 'campfire', 0.9),
    light(552, 264, 52, 'torch', 0.78), light(456, 444, 100, 'moon', 0.24),
  ],
  garden: [
    light(136, 32, 60, 'window', 0.78), light(108, 49, 40, 'lamp', 0.84),
    light(180, 52, 42, 'lamp', 0.87), light(213, 138, 35, 'lamp', 0.82),
  ],
  home: [light(38, 43, 66, 'room', 0.67), light(178, 43, 64, 'room', 0.67), light(128, 43, 64, 'room', 0.90)],
};

function makeGlow(cool: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, cool ? 'rgba(133,180,244,0.95)' : 'rgba(255,222,169,1)');
  gradient.addColorStop(0.30, cool ? 'rgba(113,159,220,0.60)' : 'rgba(255,193,119,0.75)');
  gradient.addColorStop(0.68, cool ? 'rgba(94,127,205,0.26)' : 'rgba(255,165,99,0.28)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

function rgb(color: RGB): string {
  return `rgb(${color.join(',')})`;
}

function blend(from: RGB, to: RGB, amount: number): RGB {
  const channel = (i: 0 | 1 | 2) => Math.round(from[i] + (to[i] - from[i]) * amount);
  return [channel(0), channel(1), channel(2)];
}

function ambientAt(biome: RGB, { night, dawn, sunset }: Lighting, weatherDim: number): RGB {
  const twilight = blend([197, 187, 225], [248, 170, 112], sunset / Math.max(dawn + sunset, 0.001));
  const twilightWeight = Math.max(dawn, sunset);
  const skylight = blend(WHITE, twilight, twilightWeight * 0.84);
  const ambient = blend(skylight, biome, night * (1 - dawn * 0.48));
  return blend(ambient, [153, 171, 199], weatherDim * (1 - night * 0.8));
}

/** A world-space texture, composited after the actors and before HUD and weather. */
export class WorldLightmap {
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly image: Phaser.GameObjects.Image;
  private readonly backing: Phaser.GameObjects.Rectangle;
  private readonly fixtures: Phaser.GameObjects.Graphics;
  private readonly panes: Phaser.GameObjects.Graphics;
  private readonly reflections: Phaser.GameObjects.Graphics;
  private readonly art: NightLightArt;
  private readonly glow: Record<'warm' | 'cool', HTMLCanvasElement>;
  private seconds = 0;
  private beach = false;
  private decoded = false;
  private water = new Path2D();
  private sources: readonly Light[] = [];
  private nightColor = DRY_NIGHT;
  private baseBackground: RGB = [0, 0, 0];
  private indoors = false;
  private width = 1;
  private height = 1;
  private lastPaint = '';
  private lighting: Lighting | null = null;
  private repaintIn = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const texture = scene.textures.createCanvas(TEXTURE, 1, 1);
    if (!texture) throw new Error('Cannot create world lightmap');
    this.texture = texture;
    this.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.art = new NightLightArt(scene);
    this.glow = { warm: makeGlow(false), cool: makeGlow(true) };
    this.image = scene.add.image(-PAD, -PAD, TEXTURE).setOrigin(0).setBlendMode(Phaser.BlendModes.MULTIPLY)
      .setDepth(9390).setVisible(false);
    this.backing = scene.add.rectangle(-PAD, -PAD, 1, 1).setOrigin(0).setDepth(-10000);
    this.fixtures = scene.add.graphics().setDepth(2000);
    this.panes = scene.add.graphics().setDepth(9391);
    this.reflections = scene.add.graphics().setDepth(-1);
  }

  bind(mapId: MapId, indoors: boolean, map: Phaser.Tilemaps.Tilemap | null): void {
    const def = getMapDefinition(mapId);
    const tile = getMapTilePixelSize(mapId);
    this.width = def.widthTiles * tile + PAD * 2;
    this.height = def.heightTiles * tile + PAD * 2;
    this.indoors = indoors;
    this.beach = mapId === 'beach';
    this.nightColor = indoors ? INDOOR_NIGHT : NIGHT[mapId] ?? DRY_NIGHT;
    const bg = this.scene.cameras.main.backgroundColor;
    this.baseBackground = [bg.red, bg.green, bg.blue];
    // Within the multiplied area, start with the original background. Outside it the
    // camera supplies the equivalent lit color, so overscroll has no rectangular edge.
    const base = Phaser.Display.Color.GetColor(bg.red, bg.green, bg.blue);
    this.backing.setSize(this.width, this.height).setFillStyle(base);
    this.water = this.buildWaterPath(mapId, map);
    this.sources = SOURCES[mapId] ?? (indoors ? [
      light((this.width - PAD * 2) * 0.5, (this.height - PAD * 2) * 0.28, 90, 'room', 0.64),
    ] : []);
    this.lastPaint = '';
    this.art.bind(mapId, this.sources.flatMap(({ x, y, kind }, phase) =>
      kind === 'lamp' || kind === 'torch' || kind === 'campfire' ? [{ x, y, kind, phase }] : [],
    ));
    this.reflections.clear();
    this.fixtures.clear();
    this.panes.clear();
    for (const { x, y, kind } of this.sources) {
      if (kind === 'campfire') {
        this.fixtures.fillStyle(0x555264).fillEllipse(x, y + 3, 17, 8);
        this.fixtures.fillStyle(0x4a2928).fillRect(x - 4, y + 1, 8, 3);
        continue;
      }
      if (kind !== 'lamp' && kind !== 'torch') continue;
      this.fixtures.fillStyle(0x302733).fillRect(x - 1, y + 2, 2, 7)
        .fillRect(x - 2, y - 3, 4, 6);
      this.fixtures.fillStyle(0x94694a).fillRect(x - 1, y - 2, 2, 4);
    }
  }

  private buildWaterPath(mapId: MapId, map: Phaser.Tilemaps.Tilemap | null): Path2D {
    const path = new Path2D();
    if (!map) {
      // The private garden draws its pond as sprites over an atlas backdrop.
      if (mapId === 'garden') {
        path.rect(PAD + 5 * 16, PAD + 9 * 16, 2 * 16, 3 * 16);
        path.rect(PAD + 9 * 16, PAD + 9 * 16, 3 * 16, 3 * 16);
      }
      return path;
    }
    const land = map.getLayer('land')?.data;
    const sea = map.getLayer('sea')?.data;
    const water = (map.getLayer('water') ?? map.getLayer('Water'))?.data;
    const building = mapId === 'village' ? map.getLayer('building')?.data : undefined;
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const landIndex = land?.[y]?.[x]?.index ?? -1;
        if ((water?.[y]?.[x]?.index ?? -1) > 0 ||
            ((sea?.[y]?.[x]?.index ?? -1) > 0 && landIndex <= 1) ||
            (mapId === 'village' && RIVER.has(landIndex)) ||
            CASCADE.has(building?.[y]?.[x]?.index ?? -1)) {
          path.rect(PAD + x * map.tileWidth, PAD + y * map.tileHeight, map.tileWidth, map.tileHeight);
        }
      }
    }
    return path;
  }

  update(target: Lighting, weatherDim: number, quality: EnvironmentQuality, deltaMs: number): void {
    const dt = Math.max(0, Math.min(deltaMs, 50));
    this.seconds += dt / 1000;
    const smoothing = 1 - Math.exp(-dt / 136);
    const lighting = this.lighting ??= { ...target };
    lighting.night += (target.night - lighting.night) * smoothing;
    lighting.dawn += (target.dawn - lighting.dawn) * smoothing;
    lighting.sunset += (target.sunset - lighting.sunset) * smoothing;
    const strength = smoothstep(0.21, 0.86, lighting.night);
    this.art.update(strength, this.seconds);
    if (this.decoded !== this.art.ready) {
      this.decoded = this.art.ready;
      this.lastPaint = '';
    }
    this.repaintIn -= dt;
    if (!this.lastPaint || this.repaintIn <= 0) {
      this.render(lighting, weatherDim, quality);
      this.repaintIn = quality === 'high' ? 32 : 48;
    }
  }

  private render(lighting: Lighting, weatherDim: number, quality: EnvironmentQuality): void {
    const ambient = ambientAt(this.nightColor, lighting, weatherDim);
    const water = blend(ambient, blend(WATER_NIGHT, this.nightColor, 0.14), smoothstep(0.07, 0.9, lighting.night));
    const strength = Math.round(smoothstep(0.21, 0.86, lighting.night) * 32) / 32;
    const cap = quality === 'high' ? 512 : 320;
    const scale = Math.min(0.5, cap / Math.max(this.width, this.height));
    const key = `${ambient},${water},${strength},${cap}`;
    if (key === this.lastPaint) return;
    this.lastPaint = key;

    const w = Math.ceil(this.width * scale);
    const h = Math.ceil(this.height * scale);
    this.texture.setSize(w, h);
    const ctx = this.texture.context;
    ctx.setTransform(w / this.width, 0, 0, h / this.height, 0, 0);
    ctx.fillStyle = rgb(ambient);
    ctx.fillRect(0, 0, this.width, this.height);
    if (!this.indoors) {
      ctx.fillStyle = rgb(water);
      ctx.fill(this.water);
    }

    this.panes.clear();
    this.reflections.clear();
    if (this.beach && strength > 0) {
      for (let i = 0; i < 13; i += 1) {
        const y = 404 + i * 6;
        const x = 439 + ((i * 41) % 43);
        this.reflections.fillStyle(i % 3 === 0 ? 0x9ab9df : 0x618abd, strength * 0.58)
          .fillRect(x, y, 3 + (i * 7) % 13, 1);
      }
    }
    for (const { x, y, radius, kind, strength: power, width, height } of this.sources) {
      const intensity = power * (kind === 'room' ? 0.4 + strength * 0.6 : strength);
      if (intensity <= 0) continue;
      const px = x + PAD;
      const py = y + PAD;
      const cool = kind === 'moon';
      const reachY = radius * (cool ? 0.72 : 0.85);
      ctx.globalAlpha = intensity;
      ctx.drawImage(this.glow[cool ? 'cool' : 'warm'], px - radius, py - reachY, radius * 2, reachY * 2);
      ctx.globalAlpha = 1;

      if (!this.decoded && (kind === 'lamp' || kind === 'torch')) {
        this.panes.fillStyle(0xffd896, intensity).fillRect(x - 1, y - 2, 2, 4);
      } else if (width && height) {
        this.panes.fillStyle(0xffc181, intensity * 0.75);
        for (const dx of [-width / 2, 0.5]) {
          for (const dy of [-height / 2, 0.5]) {
            this.panes.fillRect(x + dx, y + dy, width / 2 - 0.5, height / 2 - 0.5);
          }
        }
      }
    }
    this.texture.refresh();
    this.image.setDisplaySize(this.width, this.height).setVisible(true);
    const [r, g, b] = this.baseBackground;
    this.scene.cameras.main.setBackgroundColor(rgb([
      Math.round(r * ambient[0] / 255),
      Math.round(g * ambient[1] / 255),
      Math.round(b * ambient[2] / 255),
    ]));
  }

  destroy(): void {
    this.art.destroy();
    this.reflections.destroy();
    this.image.destroy();
    this.backing.destroy();
    this.fixtures.destroy();
    this.panes.destroy();
    this.scene.textures.remove(TEXTURE);
  }
}
