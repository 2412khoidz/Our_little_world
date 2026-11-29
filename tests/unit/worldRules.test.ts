import { describe, expect, it } from 'vitest';
import { CALENDAR_SEASONS, DEFAULT_CALENDAR_DAY_MS } from '../../src/shared/world/worldCalendar';
import { DEFAULT_WEATHER_WEIGHTS, DEFAULT_WORLD_RULES, createWorldConditionSource, createWorldRuleRevision, migrateWorldCalendar } from '../../src/shared/world/worldRules';

const worldId = 'calendar-transition-test';
const epochMs = 10_000;
const dayMs = DEFAULT_CALENDAR_DAY_MS;

describe('versioned world conditions', () => {
  it('keeps the default seasonal weather distribution and deterministic outcomes', () => {
    const input = { worldId, epochMs, nowMs: epochMs, actor: 'qa', history: [], weatherOverride: null };
    const custom = createWorldRuleRevision({ ...input, rules: { ...DEFAULT_WORLD_RULES, weatherWeights: DEFAULT_WEATHER_WEIGHTS } });
    const raw = createWorldConditionSource(worldId, epochMs);
    const configured = createWorldConditionSource(worldId, epochMs, [custom]);
    for (let day = 1; day < CALENDAR_SEASONS.length * DEFAULT_WORLD_RULES.daysPerSeason; day++) {
      const now = epochMs + day * dayMs;
      expect(configured(now).weather.id).toBe(raw(now).weather.id);
    }
  });

  it('keeps elapsed days monotonic through changes, advances by the new speed and supports a fixed season', () => {
    const at = epochMs + dayMs / 2;
    const rules = { ...DEFAULT_WORLD_RULES, daysPerSeason: 2, speed: 2 };
    const command = { worldId, epochMs, actor: 'qa', rules, weatherOverride: null };
    const revision = createWorldRuleRevision({ ...command, history: [], nowMs: at, season: 'fall', hour: 18 });
    const before = createWorldConditionSource(worldId, epochMs, [revision]);
    expect(before(at - 1).calendar).toMatchObject({ season: 'spring', totalDay: 1 });
    expect(before(at)).toMatchObject({ hour: 18, calendar: { season: 'fall', dayOfSeason: 1, totalDay: 1 } });
    const winter = at + 5 * dayMs / 8;
    expect(before(winter - 1).calendar).toMatchObject({ season: 'fall', totalDay: 2 });
    expect(before(winter).calendar).toMatchObject({ season: 'winter', dayOfSeason: 1, totalDay: 3 });
    const fixed = createWorldRuleRevision({ ...command, history: [revision], nowMs: winter,
      rules: { ...rules, automaticSeasons: false } });
    const after = createWorldConditionSource(worldId, epochMs, [revision, fixed]);
    expect(after(winter + 2 * dayMs).calendar).toMatchObject({ season: 'winter', dayOfSeason: 1, totalDay: 7 });
  });
});
describe('unified day and hour', () => {
  const base = { worldId, epochMs, actor: 'test', history: [], weatherOverride: null };

  it.each([15, 60, 360])('uses one phase for a %i-minute day at all supported test speeds', (minutes) => {
    const duration = minutes * 60_000;
    for (const speed of [0, 0.5, 1, 2]) {
      const revision = createWorldRuleRevision({ ...base, nowMs: epochMs,
        rules: { ...DEFAULT_WORLD_RULES, dayDurationMs: duration, speed } });
      const read = createWorldConditionSource(worldId, epochMs, [revision]);
      if (!speed) {
        expect(read(epochMs + duration * 10)).toMatchObject({ hour: 0, nextChangeAtMs: Infinity, calendar: { totalDay: 1 } });
        continue;
      }
      const realDay = duration / speed;
      expect(read(epochMs + realDay / 2)).toMatchObject({ hour: 12, calendar: { totalDay: 1 } });
      expect(read(epochMs + realDay - 1).hour).toBeGreaterThan(23.99);
      expect(read(epochMs + realDay)).toMatchObject({ hour: 0, calendar: { totalDay: 2 } });
      expect(read(epochMs + 28 * realDay)).toMatchObject({ hour: 0, calendar: { totalDay: 29, season: 'summer', dayOfSeason: 1 } });
    }
  });

  it('anchors duration and speed changes, pause, resume and manual hour within the current date', () => {
    const start = epochMs + dayMs * 0.75;
    const rules = { ...DEFAULT_WORLD_RULES, dayDurationMs: 60 * 60_000, speed: 0 };
    const paused = createWorldRuleRevision({ ...base, nowMs: start, rules });
    const resume = start + 60 * 60_000;
    const resumed = createWorldRuleRevision({ ...base, history: [paused], nowMs: resume, rules: { ...rules, speed: 0.5 } });
    const read = createWorldConditionSource(worldId, epochMs, [paused, resumed]);
    expect(read(start)).toMatchObject({ hour: 18, calendar: { totalDay: 1 } });
    expect(read(resume)).toMatchObject({ hour: 18, calendar: { totalDay: 1 } });
    expect(read(resume + 30 * 60_000)).toMatchObject({ hour: 0, calendar: { totalDay: 2 } });
    const edited = createWorldRuleRevision({ ...base, nowMs: resume, history: [paused, resumed],
      rules: resumed.rules, hour: 9, season: 'winter' });
    expect(createWorldConditionSource(worldId, epochMs, [paused, resumed, edited])(resume))
      .toMatchObject({ hour: 9, progressionDay: 1, calendar: { totalDay: 1, season: 'winter', dayOfSeason: 1 } });
  });

  it('preserves weather and daily-care history when rebasing an invalid epoch', () => {
    const nowMs = Date.UTC(2026, 10, 29, 4);
    const history = [{
      version: 1, atMs: nowMs - dayMs * 3, actor: 'legacy', rules: DEFAULT_WORLD_RULES,
      totalPosition: 1_995_000.25, seasonPosition: 90.25, hour: 18,
      weatherOverride: { id: 'rain' as const, intensity: 0.5, untilMs: nowMs + dayMs / 2 },
    }];
    const createdAtMs = nowMs - 4 * dayMs;
    const migration = migrateWorldCalendar({ worldId, nowMs, legacyEpochMs: 0, intendedEpochMs: 0, createdAtMs, history });
    const before = createWorldConditionSource(worldId, 0, history);
    const after = createWorldConditionSource(worldId, createdAtMs, history, JSON.parse(JSON.stringify(migration)));
    expect(after(nowMs - 1)).toEqual({ ...before(nowMs - 1), nextChangeAtMs: nowMs });
    for (const at of [nowMs, nowMs + dayMs / 2, nowMs + dayMs * 2]) {
      expect(after(at).weather).toEqual(before(at).weather);
      expect(after(at).progressionDay).toBe(before(at).progressionDay);
    }
    expect(after(nowMs)).toMatchObject({ hour: 6, calendar: { totalDay: 5, year: 1 } });
  });
});
