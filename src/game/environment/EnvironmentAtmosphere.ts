import Phaser from 'phaser';
import { pydewRainDropCount, pydewRainFallSpeedPxPerSec } from '../../shared/donor/pydew/pydewRainPresentation';
import { getStaticZonePropBlockedTiles } from '../../shared/world/zonePropColliders';
import { environmentLighting, environmentWeather, smoothstep, type EnvironmentQuality, type WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import type { MapId } from '../../shared/types';

type Conditions = ReturnType<typeof environmentWeather>;
type Lighting = ReturnType<typeof environmentLighting>;
type Season = WorldEnvironmentPresentation['season'];
type Spot = { x: number; y: number; seed: number };
const PLANTS = {
  spring: [0x548d61, 0xffb7cc, 0xffeed6], summer: [0x418351, 0xe8d371, 0xfcf0a6],
  fall: [0x94744c, 0xc8754d, 0xf1c374], winter: [0x99b7bb, 0xc1dbe5, 0xf5ffff],
} as const;
const RAINBOW = [0xf3a1a1, 0xf4c18c, 0xf7dfa0, 0xcbe2aa, 0xb0d9e5, 0xc7b9e9];

function farmFeatures(map: Phaser.Tilemaps.Tilemap | null) {
  const plants: Spot[] = [];
  const puddles: Spot[] = [];
  if (!map) return { plants, puddles };
  const props = getStaticZonePropBlockedTiles('farm');
  const paths = map.getLayer('paths')?.data;
  const excluded = ['water', 'soil', 'decoration_01', 'building', 'Collision'].map((name) => map.getLayer(name)?.data);
  for (let y = 1; y < map.height - 1; y += 1) {
    for (let x = 1; x < map.width - 1; x += 1) {
      if (props.has(`${x},${y}`) || excluded.some((layer) => (layer?.[y]?.[x]?.index ?? 0) > 0)) continue;
      const seed = (Math.imul(x + 3, 73856093) ^ Math.imul(y + 2, 19349663)) >>> 0;
      const spot = { x: x * 16 + 4 + (seed & 7), y: y * 16 + 5 + ((seed >>> 4) & 7), seed };
      if ((paths?.[y]?.[x]?.index ?? 0) > 0) {
        if (seed % 7 === 0) puddles.push(spot);
      } else if ((seed & 7) === 1) {
        plants.push(spot);
      }
    }
  }
  return { plants, puddles };
}

export class EnvironmentAtmosphere {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly wash: Phaser.GameObjects.Graphics;
  private readonly air: Phaser.GameObjects.Graphics;
  private readonly screen: Phaser.GameObjects.Container[];
  private readonly particles = Array.from({ length: 88 }, () => ({
    u: Math.random(), v: Math.random(), phase: Math.random() * Math.PI * 2, variation: Math.random(),
  }));
  private features = farmFeatures(null);
  private lights: { glow: Phaser.GameObjects.Image; core?: Phaser.GameObjects.Rectangle }[] = [];
  private fixtures: Phaser.GameObjects.Rectangle[] = [];
  private elapsed = 0;
  private stormTime = 0;
  private snowCover = 0;
  private rainCover = 0;
  private lighting: Lighting | null = null;
  private weather: Conditions | null = null;
  private indoors = false;
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly scene: Phaser.Scene) {
    this.ground = scene.add.graphics().setDepth(-1);
    this.wash = scene.add.graphics();
    this.air = scene.add.graphics();
    this.screen = [this.wash, this.air].map((graphics, i) =>
      scene.add.container(0, 0, [graphics]).setScrollFactor(0).setDepth(9880 + i * 20),
    );
  }

  bind(mapId: MapId, indoors: boolean, farm: Phaser.Tilemaps.Tilemap | null): void {
    this.clearLights();
    this.ground.clear();
    this.air.clear();
    this.indoors = indoors;
    this.snowCover = this.rainCover = 0;
    this.features = farmFeatures(farm);
    if (farm) {
      this.addLight(216, 88, 37);
      this.addLight(472, 320, 42);
      this.addLight(1000, 354, 39, 2, 3);
      this.fixtures.push(
        this.scene.add.rectangle(1000, 358, 2, 9, 0x604446).setDepth(364),
        this.scene.add.rectangle(1000, 354, 4, 5, 0x7e5050).setDepth(364),
      );
      // Pane centers on the existing Hollowmere farmhouse sprite.
      for (const x of [115, 119, 151, 155]) {
        for (const y of [116, 121]) this.addLight(x, y, 11, 3, 4);
      }
    } else if (mapId === 'home') {
      this.addLight(38, 43, 34);
      this.addLight(178, 43, 34);
      this.addLight(128, 43, 48);
    }
  }

  private addLight(x: number, y: number, radius: number, width = 0, height = 0): void {
    const glow = this.scene.add.image(x, y, 'demo-warm-glow').setDepth(9890)
      .setDisplaySize(radius * 2, radius * 1.5).setTint(0xffca85).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    const core = width ? this.scene.add.rectangle(x, y, width, height, 0xffd39a).setDepth(9891).setAlpha(0) : undefined;
    this.lights.push({ glow, core });
  }

  update(state: WorldEnvironmentPresentation, quality: EnvironmentQuality, deltaMs: number): Conditions {
    const dt = Math.min(Math.max(deltaMs, 0), 50) / 1000;
    this.elapsed += dt;
    const target = environmentLighting(state.hour);
    const desired = environmentWeather(state, this.indoors);
    const blend = Math.min(1, dt * 4);
    const lighting = this.lighting ??= { ...target };
    lighting.night += (target.night - lighting.night) * blend;
    lighting.dawn += (target.dawn - lighting.dawn) * blend;
    lighting.sunset += (target.sunset - lighting.sunset) * blend;
    const weather = this.weather ??= { ...desired };
    for (const effect of Object.keys(desired) as (keyof Conditions)[]) {
      weather[effect] = this.indoors ? 0 : weather[effect] + (desired[effect] - weather[effect]) * blend;
    }
    this.rainCover += (desired.rain - this.rainCover) * Math.min(1, dt * (desired.rain > 0 ? 0.75 : 0.23));
    this.snowCover += (desired.snow - this.snowCover) * Math.min(1, dt * (desired.snow > 0 ? 0.34 : 0.12));
    this.stormTime = desired.storm > 0 ? this.stormTime + dt : 0;
    this.renderLighting(lighting, weather);
    this.renderGround(state.season, weather, quality);
    this.renderAir(state.season, weather, quality, dt);
    return weather;
  }

  private renderLighting({ night, dawn, sunset }: Lighting, weather: Conditions): void {
    const { width: w, height: h, zoom } = this.scene.cameras.main;
    for (const layer of this.screen) layer.setPosition(w / 2, h / 2).setScale(1 / zoom);
    this.wash.clear();
    this.wash.fillStyle(this.indoors ? 0x62477b : 0x1d3067, night * (this.indoors ? 0.16 : 0.5))
      .fillRect(-w / 2, -h / 2, w, h);
    this.wash.fillStyle(this.indoors ? 0xffbd72 : 0xff9e83, (dawn * 0.13 + sunset * 0.19) * (this.indoors ? 0.52 : 1))
      .fillRect(-w / 2, -h / 2, w, h);
    const overcast = Math.max(weather.rain * 0.18, weather.storm * 0.24, weather.cloud * 0.12, weather.snow * 0.07);
    if (overcast > 0.005) this.wash.fillStyle(0x526786, overcast).fillRect(-w / 2, -h / 2, w, h);
    const intensity = this.indoors ? 0.28 + 0.32 * night : smoothstep(0.24, 0.91, night);
    for (const { glow, core } of this.lights) {
      const flicker = this.motion.matches ? 1 : 0.95 + 0.05 * Math.sin(this.elapsed * 2.5 + glow.x);
      glow.setAlpha(intensity * flicker * 0.74);
      core?.setAlpha(intensity * 0.84);
    }
  }

  private renderGround(season: Season, weather: Conditions, quality: EnvironmentQuality): void {
    this.ground.clear();
    if (quality === 'off') return;
    const view = this.scene.cameras.main.worldView;
    const colors = PLANTS[season];
    for (const [i, { x, y, seed }] of this.features.plants.entries()) {
      if (quality === 'low' && i % 2 !== 0) continue;
      if (!view.contains(x, y)) continue;
      if (season === 'winter' || this.snowCover > 0.18) {
        const cover = season === 'winter' ? 0.65 + this.snowCover * 0.35 : this.snowCover;
        const spread = this.snowCover > 0.45 ? 2 : 0;
        this.ground.fillStyle(0xb3cdd8, cover).fillRect(x - 2, y + 1, 6 + spread, 1);
        this.ground.fillStyle(0xf4ffff, cover).fillRect(x - 1, y - 1, 4 + spread, 2).fillRect(x, y - 2, 2, 1);
      } else {
        const sway = this.motion.matches ? 0 : Math.round((0.35 + weather.wind * 1.4) * Math.sin(this.elapsed * (1.2 + weather.wind * 2) + seed % 101));
        this.ground.fillStyle(colors[0], 0.85).fillRect(x, y, 1, 2).fillRect(x + sway - 1, y - 1, 2, 1);
        this.ground.fillStyle(colors[(seed >>> 8) % 3] ?? colors[1], 0.9).fillRect(x + sway, y - 2, 2, 1);
      }
    }
    if (this.rainCover < 0.025) return;
    for (const { x, y, seed } of this.features.puddles) {
      if (!view.contains(x, y)) continue;
      this.ground.fillStyle(0x65788d, this.rainCover * 0.7).fillRect(x - 4, y - 1, 9, 3).fillRect(x - 2, y - 2, 5, 5);
      this.ground.fillStyle(0xbad7e4, this.rainCover * 0.8).fillRect(x - 2, y - 1, 4, 1);
      const ripple = (this.elapsed * (0.7 + weather.rain) + (seed % 101) * 0.13) % 1;
      if (ripple < 0.4 && weather.rain > 0.15 && !this.motion.matches) {
        const spread = 1 + Math.floor(ripple * 8);
        this.ground.fillStyle(0xe4f3fa, weather.rain * (0.4 - ripple))
          .fillRect(x - spread, y + 1, 2, 1).fillRect(x + spread, y, 2, 1);
        if (ripple < 0.17) this.ground.fillRect(x, y - 3, 1, 2);
      }
    }
  }

  private renderAir(season: Season, weather: Conditions, quality: EnvironmentQuality, dt: number): void {
    this.air.clear();
    if (this.indoors || quality === 'off') return;
    const { width: w, height: h } = this.scene.cameras.main;
    const { rain, snow, wind, storm } = weather;
    const density = quality === 'high' && !this.motion.matches ? 1 : 0.42;
    const rainCount = rain > 0.025 ? Math.round(pydewRainDropCount(rain) * density) : 0;
    const snowCount = snow > 0.025 ? Math.round((18 + snow * 45) * density) : 0;
    const driftCount = Math.round(((season === 'spring' || season === 'fall' ? 10 : 0) + wind * 23) * density);
    const pace = this.motion.matches ? dt * 0.42 : dt;
    const velocity = pydewRainFallSpeedPxPerSec(rain);
    for (const [i, p] of this.particles.entries()) {
      if (i >= rainCount + snowCount + driftCount) break;
      const fallingRain = i < rainCount;
      const fallingSnow = !fallingRain && i < rainCount + snowCount;
      const sway = Math.sin(this.elapsed * 1.2 + p.phase);
      const down = fallingRain ? velocity * (0.8 + p.variation * 0.5) : fallingSnow ? 15 + p.variation * 24 : 9;
      const across = fallingRain ? -22 - wind * 95 : -14 - wind * 65 + sway * 12;
      p.u = (p.u + across * pace / Math.max(w, 1) + 1) % 1;
      p.v = (p.v + down * pace / Math.max(h, 1) + 1) % 1;
      const x = Math.round((w + 24) * (p.u - 0.5));
      const y = Math.round((h + 24) * (p.v - 0.5));
      if (fallingRain) {
        const length = 5 + p.variation * 6 + rain * 8;
        this.air.lineStyle(1 + rain * 0.5, 0xb7dcf3, 0.22 + rain * 0.36)
          .lineBetween(x, y, x - 1 - wind * 5, y + length);
      } else if (fallingSnow) {
        this.air.fillStyle(0xf2fcff, 0.46 + snow * 0.44).fillRect(x, y, p.variation > 0.72 ? 3 : 2, 2);
      } else {
        const color = season === 'spring' ? 0xffc3d6 : season === 'fall' ? 0xe9a761 : 0xcbe3c2;
        this.air.fillStyle(color, 0.62).fillRect(x, y, 2, 2).fillRect(x + (sway > 0 ? 2 : -1), y - 1, 1, 2);
        if (wind > 0.28 && i % 4 === 0) this.air.fillStyle(0xeaf3db, wind * 0.2).fillRect(x, y + 4, 14, 1);
      }
    }
    this.renderSky(weather, w, h);
    const flash = (this.stormTime + 9.5) % 12;
    if (storm > 0.1 && this.stormTime > 0 && flash < 0.65 && quality === 'high' && !this.motion.matches) {
      this.air.fillStyle(0xd2e3ff, storm * 0.20 * (1 - flash / 0.65)).fillRect(-w / 2, -h / 2, w, h);
    }
  }

  private renderSky({ fog, rainbow }: Conditions, w: number, h: number): void {
    if (fog > 0.015) {
      for (let i = 0; i < 4; i += 1) {
        const drift = this.motion.matches ? 0 : Math.sin(this.elapsed * 0.12 + i * 2) * w * 0.28;
        for (let band = 0; band < 4; band += 1) {
          this.air.fillStyle(0xe0ecf0, fog * 0.048)
            .fillEllipse(drift, h * (-0.32 + i * 0.20), w * (1.5 - band * 0.15), h * (0.29 - band * 0.04));
        }
      }
    }
    if (rainbow > 0.015) {
      const radius = Math.min(w * 0.30, h * 0.28);
      RAINBOW.forEach((color, i) => {
        this.air.lineStyle(Math.max(2, radius * 0.035), color, rainbow * (0.48 - (this.lighting?.night ?? 0) * 0.32))
          .beginPath().arc(w * 0.19, -h * 0.03, radius * (1 - i * 0.035), Math.PI * 1.05, Math.PI * 1.96)
          .strokePath();
      });
    }
  }

  private clearLights(): void {
    for (const { glow, core } of this.lights) {
      glow.destroy();
      core?.destroy();
    }
    for (const fixture of this.fixtures) fixture.destroy();
    this.lights = [];
    this.fixtures = [];
  }

  destroy(): void {
    this.clearLights();
    this.ground.destroy();
    for (const layer of this.screen) layer.destroy();
  }
}
