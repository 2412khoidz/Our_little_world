import type Phaser from 'phaser';
import { getMapDefinition, getMapTilePixelSize } from '../../shared/maps';
import type { MapId } from '../../shared/types';
import { environmentLighting, environmentWeather, type EnvironmentQuality, type WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import { WeatherParticles } from './WeatherParticles';
import { WorldLightmap } from './WorldLightmap';

type Conditions = ReturnType<typeof environmentWeather>;
type Spot = { x: number; y: number; seed: number };

function splashSpots(mapId: MapId, map: Phaser.Tilemaps.Tilemap | null): Spot[] {
  const def = getMapDefinition(mapId);
  const tileSize = getMapTilePixelSize(mapId);
  const paths = (map?.getLayer('paths') ?? map?.getLayer('Paths'))?.data;
  const spots: Spot[] = [];
  for (let y = 1; y < def.heightTiles - 1; y += 1) {
    for (let x = 1; x < def.widthTiles - 1; x += 1) {
      const seed = (Math.imul(x + 3, 73856093) ^ Math.imul(y + 2, 19349663)) >>> 0;
      if (seed % 8 !== 0 || def.isStaticBlocked(x, y)) continue;
      const path = (paths?.[y]?.[x]?.index ?? 0) > 1;
      if (path || seed % 3 === 0) spots.push({ x: x * tileSize + 4 + (seed & 7), y: y * tileSize + 4 + ((seed >>> 4) & 7), seed });
    }
  }
  return spots;
}

export class EnvironmentAtmosphere {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly lightmap: WorldLightmap;
  private readonly particles: WeatherParticles;
  private spots: Spot[] = [];
  private elapsed = 0;
  private snowCover = 0;
  private rainCover = 0;
  private lighting: ReturnType<typeof environmentLighting> | null = null;
  private weather: Conditions | null = null;
  private indoors = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(12);
    this.lightmap = new WorldLightmap(scene);
    this.particles = new WeatherParticles(scene);
  }

  bind(mapId: MapId, indoors: boolean, map: Phaser.Tilemaps.Tilemap | null): void {
    this.particles.clear();
    this.ground.clear();
    this.lightmap.bind(mapId, indoors, map);
    this.indoors = indoors;
    this.snowCover = this.rainCover = 0;
    this.weather = null;
    this.spots = indoors ? [] : splashSpots(mapId, map);
  }

  update(state: WorldEnvironmentPresentation, quality: EnvironmentQuality, deltaMs: number) {
    const dt = Math.min(Math.max(deltaMs, 0), 50) / 1000;
    this.elapsed += dt;
    const target = environmentLighting(state.hour, state.lightMode);
    const desired = environmentWeather(state, this.indoors);
    const blend = Math.min(1, dt * 7);
    const lighting = this.lighting ??= { ...target };
    lighting.night += (target.night - lighting.night) * blend;
    lighting.dawn += (target.dawn - lighting.dawn) * blend;
    lighting.sunset += (target.sunset - lighting.sunset) * blend;
    const weather = this.weather ??= { ...desired };
    for (const effect of Object.keys(desired) as (keyof Conditions)[]) {
      weather[effect] = this.indoors ? 0 : weather[effect] + (desired[effect] - weather[effect]) * blend;
    }
    this.rainCover += (desired.rain - this.rainCover) * Math.min(1, dt * (desired.rain > 0 ? 1.9 : 0.45));
    this.snowCover += (desired.snow - this.snowCover) * Math.min(1, dt * (desired.snow > 0 ? 0.45 : 0.17));
    this.lightmap.render(lighting, weather, quality);
    this.renderGround(weather, quality);
    const thunder = this.particles.update(state, desired, quality, this.indoors, dt);
    return { weather, thunder };
  }

  private renderGround(weather: Conditions, quality: EnvironmentQuality): void {
    this.ground.clear();
    if (quality === 'off' || (this.rainCover < 0.04 && this.snowCover < 0.07)) return;
    const view = this.scene.cameras.main.worldView;
    for (const { x, y, seed } of this.spots) {
      if (!view.contains(x, y) || (quality === 'low' && seed % 3 === 1)) continue;
      if (this.snowCover > 0.07) {
        const width = 3 + Math.round(this.snowCover * (2 + seed % 6));
        this.ground.fillStyle(0xb8d5df, this.snowCover * 0.88).fillRect(x - 2, y, width + 2, 2);
        this.ground.fillStyle(0xf3fbff, this.snowCover).fillRect(x - 1, y - 1, width, 2);
      }
      if (this.rainCover < 0.04) continue;
      const cover = this.rainCover;
      this.ground.fillStyle(0x415b75, cover * 0.78).fillRect(x - 5, y - 1, 11, 3).fillRect(x - 3, y - 2, 7, 5);
      this.ground.fillStyle(0xaacbe0, cover * 0.85).fillRect(x - 3, y - 1, 5, 1);
      const ripple = (this.elapsed * (1.7 + weather.rain) + (seed % 101) * 0.13) % 1;
      if (ripple >= 0.46 || weather.rain < 0.08) continue;
      const spread = 1 + Math.floor(ripple * 12);
      this.ground.fillStyle(0xddf4ff, weather.rain * (1 - ripple * 1.7))
        .fillRect(x - spread, y + 1, 2, 1).fillRect(x + spread, y, 2, 1);
      if (ripple < 0.16) this.ground.fillRect(x, y - 4, 1, 3);
    }
  }

  destroy(): void {
    this.ground.destroy();
    this.particles.destroy();
    this.lightmap.destroy();
  }
}
