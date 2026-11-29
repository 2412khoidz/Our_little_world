import Phaser from 'phaser';
import {
  PYDEW_RAIN_DROP_TEXTURE_KEYS,
  pydewRainDropCount,
  pydewRainFallSpeedPxPerSec,
  pydewRainGroupAlpha,
} from '../../shared/donor/pydew/pydewRainPresentation';
import type { MapId } from '../../shared/types';
import type { WorldClockPresentation } from '../../shared/world/worldClock';
import { environmentLighting } from '../../shared/world/worldEnvironmentPresentation';
import { WorldLightmap } from '../environment/WorldLightmap';

type RainGfx = Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;

interface RainDrop {
  gfx: RainGfx;
  speed: number;
}

/** Live world presentation. ENV preview uses the same lightmap with its own weather FX. */
export class WorldLightingOverlay {
  private readonly lightmap: WorldLightmap;
  private readonly rainGroup: Phaser.GameObjects.Container;
  private readonly quality = window.matchMedia('(pointer: coarse), (max-width: 600px)');
  private rainDrops: RainDrop[] = [];
  private lastWeather: WorldClockPresentation['weather']['kind'] = 'clear';
  private lastIntensity = -1;
  private indoors = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.lightmap = new WorldLightmap(scene);
    this.rainGroup = scene.add.container(0, 0).setScrollFactor(0).setDepth(9905);
  }

  bind(mapId: MapId, indoors: boolean, map: Phaser.Tilemaps.Tilemap | null): void {
    this.indoors = indoors;
    this.lightmap.bind(mapId, indoors, map);
  }

  destroy(): void {
    this.clearRain();
    this.rainGroup.destroy();
    this.lightmap.destroy();
  }

  apply(presentation: WorldClockPresentation, deltaMs: number): void {
    const weather = this.indoors ? 'clear' : presentation.weather.kind;
    const intensity = this.indoors ? 0 : presentation.weather.intensity;
    const weatherDim = weather === 'drizzle' ? intensity * 0.22 : weather === 'cloudy' ? intensity * 0.14 : 0;
    this.lightmap.update(
      environmentLighting(presentation.hour, presentation.lightMode), weatherDim,
      this.quality.matches ? 'low' : 'high', deltaMs,
    );

    const intensityBucket = weather === 'drizzle' ? Math.round(intensity * 4) / 4 : 0;
    if (weather !== this.lastWeather || intensityBucket !== this.lastIntensity) {
      this.lastWeather = weather;
      this.lastIntensity = intensityBucket;
      this.clearRain();
      if (weather === 'drizzle') this.spawnRain(intensity);
    } else if (weather === 'drizzle') {
      this.tickRain(intensity);
    }
  }

  private pydewRainTexturesReady(): boolean {
    return PYDEW_RAIN_DROP_TEXTURE_KEYS.every((key) => this.scene.textures.exists(key));
  }

  private spawnRain(intensity: number): void {
    const cam = this.scene.cameras.main;
    const usePydew = this.pydewRainTexturesReady();
    const count = pydewRainDropCount(intensity);

    for (let i = 0; i < count; i += 1) {
      const x = Math.random() * cam.width;
      const y = Math.random() * cam.height;
      const speed = pydewRainFallSpeedPxPerSec(intensity) * (0.75 + Math.random() * 0.45);

      if (usePydew) {
        const key =
          PYDEW_RAIN_DROP_TEXTURE_KEYS[Math.floor(Math.random() * PYDEW_RAIN_DROP_TEXTURE_KEYS.length)] ??
          PYDEW_RAIN_DROP_TEXTURE_KEYS[0];
        const img = this.scene.add
          .image(x, y, key)
          .setOrigin(0.5, 0)
          .setAlpha(0.55 + intensity * 0.35);
        this.rainGroup.add(img);
        this.rainDrops.push({ gfx: img, speed });
      } else {
        const gfx = this.scene.add
          .rectangle(x, y, 1, 4 + Math.random() * 5, 0xa8c8e8, 0.35 + intensity * 0.25)
          .setOrigin(0.5);
        this.rainGroup.add(gfx);
        this.rainDrops.push({ gfx, speed });
      }
    }
    this.rainGroup.setAlpha(pydewRainGroupAlpha(intensity));
  }

  private tickRain(intensity: number): void {
    const cam = this.scene.cameras.main;
    const dt = 1 / 30;
    for (const drop of this.rainDrops) {
      drop.gfx.y += drop.speed * dt;
      if (drop.gfx.y > cam.height + 12) {
        drop.gfx.y = -12;
        drop.gfx.x = Math.random() * cam.width;
      }
    }
    this.rainGroup.setAlpha(pydewRainGroupAlpha(intensity));
  }

  private clearRain(): void {
    for (const drop of this.rainDrops) {
      drop.gfx.destroy();
    }
    this.rainDrops = [];
    this.rainGroup.removeAll(true);
  }
}
