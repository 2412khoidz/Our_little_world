import {
  clockIconKind,
  hourFromTimestamp,
  lighting,
  type LightingPresentationState,
  type TimeOfDayMode,
} from '../donor/ai-farm-xay-nha/dayCyclePresentation';
import { resolveWorldCalendar, type WorldCalendarState } from './worldCalendar';
import type { LivingWorldEnvironment } from './livingWorldState';
import { weatherPresentationForId, weatherPresentationForDay, type WorldWeatherPresentation } from './worldWeatherPresentation';

export type { TimeOfDayMode };
export { loadTimeOfDayMode, saveTimeOfDayMode } from '../donor/ai-farm-xay-nha/dayCyclePresentation';

export interface WorldClockPresentation {
  nowMs: number;
  hour: number;
  lightMode?: TimeOfDayMode;
  timeLabelVi: string;
  calendarDay: number;
  calendar?: WorldCalendarState;
  lighting: LightingPresentationState;
  weather: WorldWeatherPresentation;
  clockIcon: 'sun' | 'moon';
}

function formatTimeVi(nowMs: number, sharedTime?: boolean): string {
  return new Date(nowMs).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: sharedTime ? 'Asia/Ho_Chi_Minh' : undefined });
}

/**
 * Single presentation authority: callers pass wall/server `nowMs` from App shell only.
 */
export function resolveWorldClockPresentation(input: {
  nowMs: number;
  worldId: string;
  worldCreatedAtMs: number;
  mode: TimeOfDayMode;
  sharedTime?: boolean;
  environment?: LivingWorldEnvironment;
}): WorldClockPresentation {
  const shared = input.environment;
  if (shared) {
    const { serverNowMs, worldEpochMs, hour, calendarDay, season, dayOfSeason, year } = shared;
    const lightingState = lighting(hour, shared.lightMode ?? 'auto');
    return {
      nowMs: serverNowMs,
      hour,
      lightMode: shared.lightMode ?? 'auto',
      timeLabelVi: formatTimeVi(serverNowMs, true),
      calendarDay,
      calendar: { ...resolveWorldCalendar(serverNowMs, worldEpochMs), totalDay: calendarDay, season, dayOfSeason, year },
      lighting: lightingState,
      weather: {
        ...weatherPresentationForId(shared.weatherId),
        kind: shared.weatherKind, intensity: shared.weatherIntensity, wet: shared.wet,
      },
      clockIcon: shared.night ? 'moon' : 'sun',
    };
  }
  const vietnamDayMs = (input.nowMs + 7 * 3_600_000) % 86_400_000;
  const hour = input.sharedTime ? vietnamDayMs / 3_600_000 : hourFromTimestamp(input.nowMs);
  const lightingState = lighting(hour, input.mode);
  const calendar = resolveWorldCalendar(input.nowMs, input.worldCreatedAtMs);
  const calendarDay = calendar.totalDay;
  const weather = weatherPresentationForDay(
    input.worldId,
    calendarDay,
    input.nowMs,
    input.worldCreatedAtMs,
  );
  return {
    nowMs: input.nowMs,
    hour,
    lightMode: input.mode,
    timeLabelVi: formatTimeVi(input.nowMs, input.sharedTime),
    calendarDay,
    calendar,
    lighting: lightingState,
    weather,
    clockIcon: clockIconKind(hour, lightingState.night),
  };
}

/** Map donor background + night factor to a Phaser-friendly fullscreen tint. */
export function phaserLightingOverlayFromPresentation(
  presentation: WorldClockPresentation,
): { color: number; alpha: number; weatherDim: number } {
  const { night, backgroundColor } = presentation.lighting;
  const hex = backgroundColor.replace('#', '');
  const color = Number.parseInt(hex, 16);
  const alpha = Math.min(0.42, night * 0.38 + (presentation.weather.kind === 'drizzle' ? 0.08 : 0));
  const weatherDim =
    presentation.weather.kind === 'cloudy' ? 0.06 : presentation.weather.kind === 'drizzle' ? 0.12 : 0;
  return { color, alpha: alpha + weatherDim, weatherDim };
}
