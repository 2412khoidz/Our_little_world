import type Phaser from 'phaser';
import type { MapId } from '../../shared/types';
import type { TimeOfDayMode, WorldClockPresentation } from '../../shared/world/worldClock';
import { CALENDAR_SEASONS, SEASON_SHORT_VI } from '../../shared/world/worldCalendar';
import type { EnvironmentQuality, EnvironmentWeather, WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import { gameEventBus } from '../eventBus';
import { seasonalZone } from './SeasonalScenery';
import { WorldEnvironmentRenderer } from './WorldEnvironmentRenderer';

const WEATHER_LABELS: Record<EnvironmentWeather, string> = {
  sunny: 'Trời quang', cloudy: 'Nhiều mây', rain: 'Mưa', storm: 'Mưa giông',
  windy: 'Gió lớn', snow: 'Tuyết', fog: 'Sương mù', rainbow: 'Cầu vồng',
};
const QUALITY_LABELS: Record<EnvironmentQuality, string> = {
  off: 'Tắt hạt', low: 'Nhẹ', high: 'Đầy đủ',
};

function select<T extends string>(parent: HTMLElement, label: string, values: readonly T[], labels: Record<T, string>, initial: T, change: (value: T) => void): void {
  const field = document.createElement('label');
  const input = document.createElement('select');
  for (const value of values) input.add(new Option(labels[value], value));
  input.value = initial;
  input.setAttribute('aria-label', label);
  Object.assign(input.style, {
    minHeight: '2.1rem', background: '#fff1d6', color: '#30251c',
    border: '1px solid #b98f5d', borderRadius: '0.4rem', paddingInline: '0.4rem',
  });
  input.addEventListener('change', () => {
    const value = values.find((entry) => entry === input.value);
    if (value) change(value);
  });
  field.textContent = label;
  field.append(input);
  field.style.display = 'grid';
  parent.append(field);
}

function range(parent: HTMLElement, label: string, max: number, step: number, initial: number, change: (value: number) => void): (value: number) => void {
  const field = document.createElement('label');
  const input = document.createElement('input');
  const value = document.createElement('output');
  input.type = 'range';
  input.setAttribute('aria-label', label);
  input.min = '0';
  input.max = String(max);
  input.step = String(step);
  input.value = String(initial);
  function paint() {
    if (max === 1) {
      value.textContent = `${Math.round(input.valueAsNumber * 100)}%`;
    } else {
      const minutes = Math.round(input.valueAsNumber * 60);
      value.textContent = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    }
  }
  paint();
  input.addEventListener('input', () => {
    paint();
    change(input.valueAsNumber);
  });
  field.append(label, ' ', value, input);
  input.style.display = 'block';
  input.style.width = '100%';
  input.style.accentColor = '#efb760';
  value.style.color = '#ffdd9f';
  parent.append(field);
  return (next) => {
    input.value = String(next);
    paint();
  };
}

export function createEnvironmentPreview(scene: Phaser.Scene) {
  if (!import.meta.env.DEV || new URLSearchParams(location.search).get('env-preview') !== '1') return null;
  const renderer = new WorldEnvironmentRenderer(scene);
  let state: WorldEnvironmentPresentation = { season: 'spring', hour: 12, weatherId: 'sunny', weatherIntensity: 0.65 };
  let quality: EnvironmentQuality = window.matchMedia('(pointer: coarse), (max-width: 600px)').matches ? 'low' : 'high';
  let currentMap: MapId | undefined;
  let applied: WorldEnvironmentPresentation['season'] | null = null;
  let failed = false;
  let indoors = true;
  let clock: WorldClockPresentation | null = null;
  let clockMode: TimeOfDayMode | null = null;
  let adjustedHour = false;

  const panel = document.createElement('details');
  panel.className = 'olw-environment-preview';
  panel.dataset.testid = 'env-preview';
  const title = document.createElement('summary');
  title.textContent = 'Mùa & thời tiết · DEV';
  Object.assign(title.style, { cursor: 'pointer', minHeight: '1.75rem', fontWeight: '600' });
  const fields = document.createElement('div');
  Object.assign(panel.style, {
    position: 'absolute', insetBlockStart: 'calc(3.9rem + env(safe-area-inset-top))',
    insetInlineEnd: 'max(0.65rem, env(safe-area-inset-right))', zIndex: '40',
    width: 'max-content', maxWidth: 'min(14rem, 75vw)', padding: '0.65rem 0.85rem',
    border: '1px solid #8f7d61', borderRadius: '0.8rem', background: '#201e29',
    color: '#fff4df', font: '500 0.9rem system-ui, sans-serif',
    boxShadow: '0 6px 20px #17132266', maxHeight: 'min(70dvh, calc(100% - 4.25rem - env(safe-area-inset-top)))', overflow: 'auto',
  });
  Object.assign(fields.style, { display: 'grid', gap: '0.48rem', minWidth: '10.5rem' });
  panel.append(title, fields);
  panel.addEventListener('keydown', (event) => event.stopPropagation());
  panel.addEventListener('keyup', (event) => event.stopPropagation());
  select(fields, 'Mùa', CALENDAR_SEASONS, SEASON_SHORT_VI, state.season, (season) => { state = { ...state, season }; });
  const paintHour = range(fields, 'Giờ', 23.75, 0.25, state.hour, (hour) => {
    adjustedHour = true;
    clockMode = null;
    state = { ...state, hour, lightMode: 'auto' };
  });
  select(fields, 'Thời tiết', Object.keys(WEATHER_LABELS) as EnvironmentWeather[], WEATHER_LABELS, state.weatherId, (weatherId) => { state = { ...state, weatherId }; });
  range(fields, 'Cường độ', 1, 0.05, state.weatherIntensity, (weatherIntensity) => { state = { ...state, weatherIntensity }; });
  select(fields, 'Hiệu ứng', ['off', 'low', 'high'] as const, QUALITY_LABELS, quality, (value) => { quality = value; });
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  status.style.color = '#f4d8aa';
  fields.append(status);
  (scene.game.canvas.closest('.stage-area') ?? scene.game.canvas.parentElement ?? document.body).append(panel);

  function paintStatus() {
    panel.dataset.atlas = applied ?? '';
    panel.dataset.weather = indoors ? 'indoor' : state.weatherId;
    panel.dataset.quality = quality;
    const message = failed ? 'Chưa tải được hình ảnh theo mùa.' : currentMap && seasonalZone(currentMap)
      ? applied ? `Mùa ${SEASON_SHORT_VI[applied]}` : 'Đang tải ảnh mùa…'
      : 'Ra ngoài trời để xem ảnh theo mùa.';
    if (status.textContent !== message) status.textContent = message;
  }

  function applyClockMode(mode: TimeOfDayMode) {
    clockMode = mode;
    const hour = mode === 'night' ? 22 : mode === 'day' ? 12 : clock?.hour ?? state.hour;
    state = { ...state, hour, lightMode: mode };
    paintHour(Math.min(23.75, hour));
  }

  const subscriptions = [
    gameEventBus.on('cmd:set-lighting-mode', applyClockMode),
    gameEventBus.on('cmd:set-paused', ({ paused }) => renderer.setPaused(paused)),
    gameEventBus.on('cmd:set-render-suspended', ({ suspended }) => renderer.setRenderSuspended(suspended)),
  ];
  return {
    syncClock(presentation: WorldClockPresentation) {
      const first = clock === null;
      clock = presentation;
      if (first && !adjustedHour && clockMode === null && presentation.lightMode && presentation.lightMode !== 'auto') {
        applyClockMode(presentation.lightMode);
      } else if (clockMode === 'auto') {
        applyClockMode('auto');
      }
    },
    bind(mapId: MapId, isIndoor: boolean, map: Phaser.Tilemaps.Tilemap | null, garden: Phaser.GameObjects.Image | null) {
      currentMap = mapId;
      indoors = isIndoor;
      renderer.bind(mapId, isIndoor, map, garden);
      applied = null;
      failed = false;
      paintStatus();
    },
    update(deltaMs: number) {
      renderer.update(state, quality, deltaMs);
      if (applied !== renderer.appliedSeason || failed !== renderer.assetFailed ||
          panel.dataset.weather !== (indoors ? 'indoor' : state.weatherId) || panel.dataset.quality !== quality) {
        applied = renderer.appliedSeason;
        failed = renderer.assetFailed;
        paintStatus();
      }
    },
    destroy() {
      for (const unsubscribe of subscriptions) unsubscribe();
      panel.remove();
      renderer.destroy();
    },
  };
}

export type EnvironmentPreview = NonNullable<ReturnType<typeof createEnvironmentPreview>>;
