import { afterEach, expect, it, vi } from 'vitest';
import { createFishingCastId } from '../../src/shared/fishing/fishingCastId';

afterEach(() => vi.unstubAllGlobals());

it('creates cryptographically random v4 cast IDs on HTTP without randomUUID', () => {
  const getRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  vi.stubGlobal('crypto', { getRandomValues });
  const ids = Array.from({ length: 100 }, createFishingCastId);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
