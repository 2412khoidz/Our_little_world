import { describe, expect, it } from 'vitest';
import { resolveWorldClockPresentation } from '../../src/shared/world/worldClock';

describe('worldClock presentation authority', () => {
  const base = {
    worldId: 'world-a',
    worldCreatedAtMs: Date.UTC(2026, 0, 1),
  };

  it('derives calendar day from world createdAt', () => {
    const day3Noon = Date.UTC(2026, 0, 1) + 2 * 15 * 60_000 + 60_000;
    const p = resolveWorldClockPresentation({ ...base, nowMs: day3Noon });
    expect(p.calendarDay).toBe(3);
    expect(p.timeLabelVi).toBe('01:36');
  });

  it('keeps weather stable for the same world day', () => {
    const a = resolveWorldClockPresentation({ ...base, nowMs: Date.UTC(2026, 0, 1, 1, 1) });
    const b = resolveWorldClockPresentation({ ...base, nowMs: Date.UTC(2026, 0, 1, 1, 14) });
    expect(a.calendarDay).toBe(b.calendarDay);
    expect(a.weather.kind).toBe(b.weather.kind);
  });

  it('uses game noon for daylight and game midnight for darkness', () => {
    const p = resolveWorldClockPresentation({
      ...base,
      nowMs: base.worldCreatedAtMs + 450_000,
    });
    expect(p.lighting.night).toBe(0);
    expect(p.clockIcon).toBe('sun');
    expect(resolveWorldClockPresentation({ ...base, nowMs: base.worldCreatedAtMs }).clockIcon).toBe('moon');
  });
});