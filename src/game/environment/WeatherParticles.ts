import Phaser from 'phaser';
import { PYDEW_RAIN_DROP_TEXTURE_KEYS } from '../../shared/donor/pydew/pydewRainPresentation';
import type { EnvironmentQuality, WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import { environmentLighting, environmentWeather } from '../../shared/world/worldEnvironmentPresentation';

type Weather = ReturnType<typeof environmentWeather>;
const PARTICLE = 'env-weather-pixel';
const MIST = 'env-mist';
const RAINBOW = [0xff9b9b, 0xffc282, 0xffee9d, 0xcaf09d, 0x8de2ef, 0xc3a9fa];

export class WeatherParticles {
  private readonly rain: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly snow: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly drift: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly sky: Phaser.GameObjects.Graphics;
  private readonly mist: Phaser.GameObjects.Image[];
  private readonly emitters: Phaser.GameObjects.Particles.ParticleEmitter[];
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private clock = 0;
  private previous = '';
  private lastWeather: WorldEnvironmentPresentation['weatherId'] | null = null;
  private untilBurst = 0;
  private stormDuration = 0;
  private nextThunder = 0;
  private flash = 0;
  private rainbowFade = 0;
  private afterRain = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const textures = scene.textures;
    const pixel = textures.createCanvas(PARTICLE, 5, 5);
    if (!pixel) throw new Error('Cannot create environment particle texture');
    pixel.context.fillStyle = '#fff';
    pixel.context.fillRect(1, 0, 2, 5);
    pixel.context.fillRect(0, 1, 5, 2);
    pixel.refresh();
    const mist = textures.createCanvas(MIST, 160, 48);
    if (!mist) throw new Error('Cannot create environment mist texture');
    const ctx = mist.context;
    ctx.translate(80, 24);
    ctx.scale(3.4, 1);
    const gradient = ctx.createRadialGradient(0, 0, 1, 0, 0, 23);
    gradient.addColorStop(0, 'rgba(214,230,236,0.66)');
    gradient.addColorStop(0.45, 'rgba(209,229,237,0.34)');
    gradient.addColorStop(1, 'rgba(188,205,222,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(-24, -24, 48, 48);
    mist.refresh();
    const drop = PYDEW_RAIN_DROP_TEXTURE_KEYS[0];
    this.rain = scene.add.particles(0, 0, textures.exists(drop) ? drop : PARTICLE, {
      emitting: false, maxAliveParticles: 180, lifespan: { min: 470, max: 850 },
      scale: { min: 0.9, max: 1.35 }, tint: 0xcceaff, alpha: { start: 0.92, end: 0.53 },
      speedX: { onEmit: () => -22 - Math.random() * 20 }, speedY: 180, gravityY: 85,
    }).setDepth(9720);
    this.snow = scene.add.particles(0, 0, PARTICLE, {
      emitting: false, maxAliveParticles: 100, lifespan: { min: 1100, max: 2400 },
      scale: { min: 0.35, max: 0.85 }, tint: 0xf3fbff, alpha: { start: 0.92, end: 0.55 },
      speedX: { min: -30, max: 10 }, speedY: { min: 18, max: 48 }, rotate: { min: 0, max: 160 },
    }).setDepth(9721);
    this.drift = scene.add.particles(0, 0, PARTICLE, {
      emitting: false, maxAliveParticles: 85, lifespan: { min: 850, max: 1850 },
      scaleX: { min: 0.55, max: 1.0 }, scaleY: { min: 0.34, max: 0.65 },
      alpha: { start: 0.9, end: 0.35 }, speedY: { min: -6, max: 28 }, speedX: { onEmit: () => this.driftSpeed },
      rotate: { start: -20, end: 120 },
    }).setDepth(9722);
    this.emitters = [this.rain, this.snow, this.drift];
    this.sky = scene.add.graphics().setDepth(9725);
    this.mist = Array.from({ length: 6 }, () => scene.add.image(0, 0, MIST).setDepth(9710).setVisible(false));
  }

  private driftSpeed = -25;

  clear(): void {
    for (const emitter of this.emitters) emitter.killAll();
    for (const patch of this.mist) patch.setVisible(false);
    this.sky.clear();
    this.previous = '';
    this.lastWeather = null;
    this.stormDuration = this.nextThunder = this.flash = this.rainbowFade = this.afterRain = 0;
  }

  update(state: WorldEnvironmentPresentation, weather: Weather, quality: EnvironmentQuality, indoors: boolean, dt: number): boolean {
    if (indoors || quality === 'off') {
      if (this.previous) this.clear();
      return false;
    }

    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    if (view.width < 1 || view.height < 1) return false;
    const { rain, snow, wind, storm, fog, rainbow } = weather;
    const key = `${state.weatherId}:${quality}`;
    const density = quality === 'high' && !this.motion.matches ? 1 : 0.52;
    const drift = Math.max(wind, state.season === 'fall' ? 0.21 : state.season === 'spring' ? 0.15 : 0);
    const changed = key !== this.previous;
    if (changed) {
      for (const emitter of this.emitters) emitter.killAll();
      this.previous = key;
      this.untilBurst = 0;
      this.stormDuration = this.nextThunder = this.flash = 0;
    }
    if (state.weatherId !== this.lastWeather) {
      this.afterRain = state.weatherId === 'sunny' && (this.lastWeather === 'rain' || this.lastWeather === 'storm') ? 8 : 0;
      this.lastWeather = state.weatherId;
    }
    this.clock += dt;
    this.untilBurst -= dt;
    if (this.untilBurst <= 0) {
      this.untilBurst = 0.085;
      this.rain.setParticleSpeed(-20 - storm * 75, 155 + rain * 170 + storm * 62);
      this.driftSpeed = -18 - wind * 95;
      this.drift.setParticleTint(state.season === 'fall' ? 0xf2a052 : state.season === 'spring' ? 0xffc4d6 : 0xd6e5a3);
      const rainBurst = rain > 0.03 ? Math.ceil((3 + rain * 14 + storm * 7) * density * (changed ? 2 : 1)) : 0;
      const snowBurst = snow > 0.03 ? Math.ceil((1 + snow * 7) * density * (changed ? 3 : 1)) : 0;
      const driftBurst = drift > 0.03 ? Math.ceil(drift * 5 * density) : 0;
      this.scatter(this.rain, rainBurst, view, 0.86, false);
      this.scatter(this.snow, snowBurst, view, 0.91, false);
      this.scatter(this.drift, driftBurst, view, 1, wind > 0.4);
    }

    let thunder = false;
    if (storm > 0.15) {
      this.stormDuration += dt;
      if (this.nextThunder === 0) this.nextThunder = 1.2;
      if (this.stormDuration >= this.nextThunder) {
        thunder = true;
        this.flash = 1;
        this.nextThunder += 6 + Math.random() * 5;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 2.4);
    this.afterRain = Math.max(0, this.afterRain - dt);
    const postRain = Math.min(1, this.afterRain / 3) * environmentLighting(state.hour, state.lightMode).daylight * 0.78;
    this.rainbowFade += (Math.max(rainbow, postRain) - this.rainbowFade) * Math.min(1, dt * 2.4);
    this.paintSky(view, fog, density);
    return thunder;
  }

  private scatter(emitter: Phaser.GameObjects.Particles.ParticleEmitter, count: number, view: Phaser.Geom.Rectangle, height: number, sideways: boolean): void {
    for (let i = 0; i < count; i += 1) {
      const x = view.x + view.width * Math.random() + (sideways ? view.width * 0.20 : 0);
      const y = view.y - 20 + view.height * height * Math.random();
      emitter.emitParticleAt(x, y);
    }
  }

  private paintSky(view: Phaser.Geom.Rectangle, fog: number, density: number): void {
    for (const [i, patch] of this.mist.entries()) {
      const visible = fog > 0.025 && i < (density === 1 ? 6 : 4);
      patch.setVisible(visible);
      if (!visible) continue;
      const sway = this.motion.matches ? 0 : Math.sin(this.clock * 0.36 + i * 1.9) * 0.37;
      patch.setPosition(view.x + view.width * (0.5 + sway), view.y + view.height * (0.18 + i * 0.16))
        .setDisplaySize(view.width * (1.15 + i * 0.14), view.height * (0.22 + (i % 3) * 0.08))
        .setAlpha(fog * (0.66 + (i % 3) * 0.10));
    }

    this.sky.clear();
    if (this.rainbowFade > 0.025) {
      const radius = Math.min(view.width * 0.38, view.height * 0.35);
      for (const [i, color] of RAINBOW.entries()) {
        this.sky.lineStyle(Math.max(1, radius * 0.042), color, this.rainbowFade * 0.83)
          .beginPath().arc(view.x + view.width * 0.64, view.y + view.height * 0.53, radius * (1 - i * 0.042), Math.PI * 1.05, Math.PI * 1.96)
          .strokePath();
      }
    }
    if (this.flash > 0 && !this.motion.matches) {
      this.sky.fillStyle(0xcbddff, this.flash * this.flash * 0.28).fillRect(view.x, view.y, view.width, view.height);
    }
  }

  destroy(): void {
    for (const emitter of this.emitters) emitter.destroy();
    for (const patch of this.mist) patch.destroy();
    this.sky.destroy();
    this.scene.textures.remove(PARTICLE);
    this.scene.textures.remove(MIST);
  }
}
