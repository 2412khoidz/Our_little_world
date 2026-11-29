import { describe, expect, it } from 'vitest';
import { CALENDAR_SEASONS, DEFAULT_CALENDAR_DAY_MS } from '../../src/shared/world/worldCalendar';
import { DEFAULT_WEATHER_WEIGHTS, DEFAULT_WORLD_RULES, createWorldConditionSource, createWorldRuleRevision } from '../../src/shared/world/worldRules';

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
    const winter = at + 3 * dayMs / 4;
    expect(before(winter - 1).calendar).toMatchObject({ season: 'fall', totalDay: 2 });
    expect(before(winter).calendar).toMatchObject({ season: 'winter', dayOfSeason: 1, totalDay: 3 });
    const fixed = createWorldRuleRevision({ ...command, history: [revision], nowMs: winter,
      rules: { ...rules, automaticSeasons: false } });
    const after = createWorldConditionSource(worldId, epochMs, [revision, fixed]);
    expect(after(winter + 2 * dayMs).calendar).toMatchObject({ season: 'winter', dayOfSeason: 1, totalDay: 7 });
  });
});