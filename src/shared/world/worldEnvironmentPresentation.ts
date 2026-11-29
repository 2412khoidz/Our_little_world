import type { WeatherId } from '../donor/webfarmville-c420bc2/weatherRules';
import type { CalendarSeason } from './worldCalendar';

export type EnvironmentWeather = WeatherId | 'fog';
export type EnvironmentQuality = 'off' | 'low' | 'high';

/** Snapshot supplied by the caller. The renderer neither advances time nor rolls weather. */
export interface WorldEnvironmentPresentation {
  readonly season: CalendarSeason;
  /** World time in fractional hours, e.g. 18.5 for 18:30. */
  readonly hour: number;
  readonly weather: EnvironmentWeather;
  /** Strength of the supplied weather from 0 to 1. */
  readonly intensity: number;
}

export function unitInterval(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function smoothstep(from: number, to: number, value: number): number {
  const t = unitInterval((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

export function environmentLighting(hour: number) {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const daylight = smoothstep(4.6, 7.8, h) * (1 - smoothstep(16.8, 21.5, h));
  const dawn = smoothstep(4.5, 6, h) * (1 - smoothstep(6.1, 8.2, h));
  const sunset = smoothstep(16.5, 18.7, h) * (1 - smoothstep(18.8, 21.3, h));
  return { daylight, night: 1 - daylight, dawn, sunset };
}

export function environmentWeather(state: WorldEnvironmentPresentation, indoors: boolean) {
  const strength = indoors ? 0 : unitInterval(state.intensity);
  const { weather } = state;
  return {
    rain: weather === 'rain' || weather === 'storm' ? strength : 0,
    storm: weather === 'storm' ? strength : 0,
    snow: weather === 'snow' ? strength : 0,
    wind: weather === 'windy' ? strength : weather === 'storm' ? strength * 0.75 : 0,
    fog: weather === 'fog' ? strength : 0,
    cloud: weather === 'cloudy' ? strength : 0,
    rainbow: weather === 'rainbow' ? strength : 0,
  };
}
