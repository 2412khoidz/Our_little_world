import { describe, expect, it } from 'vitest';
import { LivingEntityRegistry } from '../../src/server/LivingEntityRegistry';
import { applyLivingWorldDelta, buildLivingWorldDelta } from '../../src/shared/world/livingWorldDelta';
import type { LivingEntity, LivingWorldFrame } from '../../src/shared/world/livingWorldState';

function entity(id: string, x: number): LivingEntity {
  return { id, x, y: 24, mapId: 'farm', kind: 'example', facing: 'right', activity: 'idle' };
}

function frame(sequence: number, entities: LivingEntity[]): LivingWorldFrame {
  return {
    worldId: 'world-a', epoch: 'run-a', mapId: 'farm', sequence, entities, events: [],
    catMapId: null, caregiverId: null, caregiverSessionId: null, careReady: false,
    environment: {
      serverNowMs: sequence * 250, worldEpochMs: 0, hour: 7, night: false,
      calendarDay: 1, dayOfSeason: 1, year: 1, season: 'spring',
      weatherId: 'rain', weatherKind: 'drizzle', weatherIntensity: 0.56, wet: true,
    },
  };
}

describe('Shared living world transport and persistence', () => {
  it('round-trips changes and removals, and rejects an out-of-order, wrong-map or previous-epoch delta', () => {
    const before = frame(1, [entity('stay', 10), entity('walk', 20), entity('leave', 30)]);
    const after = frame(2, [entity('stay', 10), entity('walk', 22), entity('join', 40)]);
    const delta = buildLivingWorldDelta(before, after);
    expect(delta.upsert.map(e => e.id)).toEqual(['walk', 'join']);
    expect(delta.remove).toEqual(['leave']);
    expect(applyLivingWorldDelta(before, delta)).toEqual(after);
    expect(applyLivingWorldDelta(after, delta)).toBeNull();
    expect(applyLivingWorldDelta({ ...before, mapId: 'village' }, delta)).toBeNull();
    expect(applyLivingWorldDelta({ ...before, epoch: 'run-before' }, delta)).toBeNull();
  });

  it('registers a new entity type and restores checkpoint position without the previous transient reaction', () => {
    const registry = new LivingEntityRegistry<number>();
    const migrating = { ...entity('new-kind', 18), targetId: 'may', reaction: { id: 'one', kind: 'pet', untilMs: 250 } as const };
    registry.register({ entity: migrating, step: ms => { migrating.x += ms / 10; } }, 'unique');
    registry.onMap('farm')[0]!.step(50);
    migrating.mapId = 'garden';
    expect(registry.onMap('farm')).toHaveLength(0);
    const checkpoint = registry.checkpoint();
    expect(checkpoint.entities).toEqual([{ ...entity('new-kind', 23), mapId: 'garden' }]);
    const restored = new LivingEntityRegistry<number>(JSON.parse(JSON.stringify(checkpoint)));
    const fresh = { ...entity('new-kind', 8), mapId: 'garden' } as const;
    restored.register({
      entity: fresh, step() {},
      restore: saved => Object.assign(fresh, { x: saved.x, y: saved.y }),
    }, 'unique');
    expect(restored.onMap('garden')[0]!.entity.x).toBe(23);
  });
});
