import type { AdvConfig, AdvTier } from './advTypes';

export const ADV_SETTINGS_STORAGE_KEY = 'olw:adv-settings:v1';
export const ADV_SEEN_NODES_STORAGE_KEY = 'olw:adv-seen:v1';

export const DEFAULT_ADV_CONFIG: AdvConfig = {
  tier: 'adv',
  textSpeed: 54,
  autoDelayMs: 1400,
  voiceEnabled: true,
};

function normalizeTier(raw: unknown): AdvTier {
  return raw === 'quick' || raw === 'cinematic' ? raw : 'adv';
}

function boundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

export function normalizeAdvConfig(raw?: Partial<AdvConfig> | null): AdvConfig {
  return {
    tier: normalizeTier(raw?.tier),
    textSpeed: boundedInt(raw?.textSpeed, DEFAULT_ADV_CONFIG.textSpeed, 20, 120),
    autoDelayMs: boundedInt(raw?.autoDelayMs, DEFAULT_ADV_CONFIG.autoDelayMs, 600, 3500),
    voiceEnabled: typeof raw?.voiceEnabled === 'boolean' ? raw.voiceEnabled : DEFAULT_ADV_CONFIG.voiceEnabled,
  };
}

export function loadAdvConfig(storage?: Pick<Storage, 'getItem'>): AdvConfig {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return DEFAULT_ADV_CONFIG;
  try {
    const raw = store.getItem(ADV_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_ADV_CONFIG;
    return normalizeAdvConfig(JSON.parse(raw) as Partial<AdvConfig>);
  } catch {
    return DEFAULT_ADV_CONFIG;
  }
}

export function saveAdvConfig(config: AdvConfig, storage?: Pick<Storage, 'setItem'>): AdvConfig {
  const normalized = normalizeAdvConfig(config);
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (store) {
    try {
      store.setItem(ADV_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* ignore */
    }
  }
  return normalized;
}

export function loadSeenAdvNodeIds(storage?: Pick<Storage, 'getItem'>): Set<string> {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return new Set();
  try {
    const raw = store.getItem(ADV_SEEN_NODES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string').slice(-300));
  } catch {
    return new Set();
  }
}

export function markAdvNodeSeen(
  nodeKey: string,
  current: Set<string>,
  storage?: Pick<Storage, 'setItem'>,
): Set<string> {
  if (!nodeKey || current.has(nodeKey)) return current;
  const next = new Set(current);
  next.add(nodeKey);
  const trimmed = Array.from(next).slice(-300);
  const nextSet = new Set(trimmed);
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (store) {
    try {
      store.setItem(ADV_SEEN_NODES_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      /* ignore */
    }
  }
  return nextSet;
}
