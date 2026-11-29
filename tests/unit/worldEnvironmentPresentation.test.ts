import { describe, expect, it } from 'vitest';
import { environmentLighting, environmentWeather, type EnvironmentWeather } from '../../src/shared/world/worldEnvironmentPresentation';

describe('environment visual presentation', () => {
  it('wraps midnight and blends morning and evening with full midday light', () => {
    expect(environmentLighting(-1)).toEqual(environmentLighting(23));
    expect(environmentLighting(24)).toEqual(environmentLighting(0));
    expect(environmentLighting(6).dawn).toBeGreaterThan(0.9);
    expect(environmentLighting(12).daylight).toBe(1);
    expect(environmentLighting(18.75).sunset).toBeGreaterThan(0.9);
    expect(environmentLighting(22).night).toBe(1);
    expect(environmentLighting(12, 'night')).toEqual(environmentLighting(23));
    expect(environmentLighting(22, 'day')).toEqual(environmentLighting(12));
  });

  it('uses the supplied weather directly and distinguishes rain, storm, snow, fog and rainbow', () => {
    const read = (weather: EnvironmentWeather, intensity = 0.8, indoors = false) =>
      environmentWeather({ season: 'winter', hour: 17, weatherId: weather, weatherIntensity: intensity }, indoors);
    expect(read('rain', 0.35)).toMatchObject({ rain: 0.35, storm: 0, snow: 0 });
    expect(read('rain', 1.3).rain).toBe(1);
    expect(read('storm')).toMatchObject({ rain: 0.8, storm: 0.8, snow: 0 });
    expect(read('storm').wind).toBeCloseTo(0.6);
    expect(read('snow')).toMatchObject({ rain: 0, snow: 0.8 });
    expect(read('fog').fog).toBe(0.8);
    expect(read('rainbow').rainbow).toBe(0.8);
    expect(read('windy').wind).toBe(0.8);
    expect(read('cloudy').cloud).toBe(0.8);
    expect(read('rain', NaN).rain).toBe(0);
    for (const weather of ['snow', 'storm', 'fog', 'rainbow', 'windy'] as const) {
      expect(Object.values(read(weather, 1, true))).toEqual(Array(7).fill(0));
    }
  });
});
