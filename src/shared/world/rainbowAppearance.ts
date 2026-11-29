import { environmentLighting, smoothstep, type WorldEnvironmentPresentation } from './worldEnvironmentPresentation';

export const RAINBOW_APPEARANCE_MS = 10_000;

/** One visual per observed weather transition. The initial snapshot is only a baseline. */
export class RainbowAppearance {
  private weather: WorldEnvironmentPresentation['weatherId'] | undefined;
  private startedAt: number | undefined;
  private strength = 0;

  cancel(): void {
    this.startedAt = undefined;
  }

  alpha(state: WorldEnvironmentPresentation, nowMs: number, visible: boolean): number {
    const daylight = environmentLighting(state.hour, state.lightMode).daylight;
    const eligible = visible && daylight >= 0.65;
    if (this.weather !== state.weatherId) {
      const afterRain = state.weatherId === 'sunny' && (this.weather === 'rain' || this.weather === 'storm');
      const natural = this.weather !== undefined && state.weatherId === 'rainbow' && state.weatherIntensity > 0;
      this.startedAt = visible && daylight >= 0.75 && (afterRain || natural) ? nowMs : undefined;
      this.strength = natural ? state.weatherIntensity : 0.65;
      this.weather = state.weatherId;
    }
    if (!eligible) this.cancel();
    if (this.startedAt === undefined) return 0;
    const elapsed = nowMs - this.startedAt;
    if (elapsed >= RAINBOW_APPEARANCE_MS) {
      this.cancel();
      return 0;
    }
    return 0.38 * this.strength * smoothstep(0.65, 0.9, daylight) *
      smoothstep(0, 1600, elapsed) * (1 - smoothstep(7000, RAINBOW_APPEARANCE_MS, elapsed));
  }
}
