import { describe, expect, it } from 'vitest';
import { splitVietnameseGraphemes } from '../../src/shared/adv/advGrapheme';
import {
  DEFAULT_ADV_CONFIG,
  loadAdvConfig,
  loadSeenAdvNodeIds,
  markAdvNodeSeen,
  normalizeAdvConfig,
  saveAdvConfig,
} from '../../src/shared/adv/advSettings';

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe('ADV.1 Vietnamese grapheme slicer & settings persistence', () => {
  it('keeps composed Vietnamese diacritics and emoji intact per grapheme cluster', () => {
    const clusters = splitVietnameseGraphemes('Chào Bác Hai 🌱!');
    expect(clusters.join('')).toBe('Chào Bác Hai 🌱!');
    expect(clusters).toContain('🌱');
    expect(splitVietnameseGraphemes('')).toEqual([]);
  });

  it('normalizes and persists ADV config safely', () => {
    const store = createMemoryStorage();
    expect(loadAdvConfig(store)).toEqual(DEFAULT_ADV_CONFIG);

    const saved = saveAdvConfig(
      normalizeAdvConfig({ tier: 'cinematic', textSpeed: 240, autoDelayMs: 100, voiceEnabled: false }),
      store,
    );
    expect(saved).toEqual({
      tier: 'cinematic',
      textSpeed: 120,
      autoDelayMs: 600,
      voiceEnabled: false,
    });
    expect(loadAdvConfig(store)).toEqual(saved);
  });

  it('tracks seen ADV nodes for Skip Read without duplicating entries', () => {
    const store = createMemoryStorage();
    const initial = loadSeenAdvNodeIds(store);
    expect(initial.size).toBe(0);

    const s1 = markAdvNodeSeen('bac_hai:root:warm_1', initial, store);
    const s2 = markAdvNodeSeen('bac_hai:root:warm_1', s1, store);
    expect(s2).toBe(s1);
    expect(loadSeenAdvNodeIds(store).has('bac_hai:root:warm_1')).toBe(true);
  });
});
