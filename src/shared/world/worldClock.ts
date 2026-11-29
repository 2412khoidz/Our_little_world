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
    lightMode: input.sharedTime?.lightMode ?? input.mode,
    timeLabelVi: formatTimeVi(input.nowMs, input.sharedTime),
}