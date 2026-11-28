import type { LivingEntity, LivingWorldDelta, LivingWorldFrame } from './livingWorldState';

function sameEntity(a: LivingEntity, b: LivingEntity): boolean {
  return a.x === b.x && a.y === b.y && a.facing === b.facing && a.activity === b.activity &&
    a.phase === b.phase && a.status === b.status && a.kind === b.kind && a.mapId === b.mapId && a.targetId === b.targetId && a.animation === b.animation &&
    a.destination?.x === b.destination?.x && a.destination?.y === b.destination?.y;
}

export function buildLivingWorldDelta(previous: LivingWorldFrame, next: LivingWorldFrame): LivingWorldDelta {
  const previousById = new Map(previous.entities.map(entity => [entity.id, entity]));
  const { entities, ...revision } = next;
  const upsert: LivingEntity[] = [];
  for (const entity of entities) {
    const before = previousById.get(entity.id);
    if (!before || !sameEntity(before, entity)) upsert.push(entity);
    previousById.delete(entity.id);
  }
  return { ...revision, baseSequence: previous.sequence, upsert, remove: Array.from(previousById.keys()) };
}

export function applyLivingWorldDelta(previous: LivingWorldFrame | null, delta: LivingWorldDelta): LivingWorldFrame | null {
  if (!previous || previous.worldId !== delta.worldId || previous.epoch !== delta.epoch ||
      previous.mapId !== delta.mapId || previous.sequence !== delta.baseSequence || delta.sequence <= delta.baseSequence) {
    return null;
  }
  const { upsert, remove, baseSequence: _baseSequence, ...revision } = delta;
  const entities = new Map(previous.entities.map(entity => [entity.id, entity]));
  for (const id of remove) entities.delete(id);
  for (const entity of upsert) entities.set(entity.id, entity);
  return { ...revision, entities: Array.from(entities.values()) };
}
