import type { LivingEntity, LivingReaction, LivingWorldCheckpoint } from '../shared/world/livingWorldState';
import type { MapId } from '../shared/types';

export type SimulatedEntity = LivingEntity & { reaction?: LivingReaction };

export interface LivingEntityController<Context> {
  entity: SimulatedEntity;
  step(context: Context): void;
  restore?(saved: LivingEntity): void;
}

/** Maintains registration, persistence and map membership independently of behavior. */
export class LivingEntityRegistry<Context> {
  private readonly controllers = new Map<string, LivingEntityController<Context>>();
  private readonly saved = new Map<string, LivingEntity>();

  constructor(checkpoint?: LivingWorldCheckpoint) {
    if (checkpoint?.version !== 1 || !Array.isArray(checkpoint.entities)) return;
    for (const entity of checkpoint.entities) {
      if (entity && typeof entity.id === 'string' && Number.isFinite(entity.x) && Number.isFinite(entity.y)) {
        this.saved.set(this.key(entity.mapId, entity.id), entity);
      }
    }
  }

  private key(mapId: MapId, id: string): string {
    return mapId + '/' + id;
  }

  takeSavedEntity(id: string, kind: string): LivingEntity | undefined {
    let saved: LivingEntity | undefined;
    for (const [key, entity] of this.saved) {
      if (entity.id === id && entity.kind === kind) {
        saved ??= entity;
        this.saved.delete(key);
      }
    }
    return saved;
  }

  register(controller: LivingEntityController<Context>, key = this.key(controller.entity.mapId, controller.entity.id)): void {
    const { entity } = controller;
    const saved = this.saved.get(this.key(entity.mapId, entity.id));
    if (saved?.kind === entity.kind) controller.restore?.(saved);
    this.saved.delete(this.key(entity.mapId, entity.id));
    this.controllers.set(key, controller);
  }

  remove(key: string): void {
    this.controllers.delete(key);
  }

  onMap(mapId: MapId): LivingEntityController<Context>[] {
    return Array.from(this.controllers.values()).filter(controller => controller.entity.mapId === mapId);
  }

  checkpoint(): LivingWorldCheckpoint {
    const entities = new Map(this.saved);
    for (const { entity } of this.controllers.values()) {
      const { reaction: _reaction, targetId: _targetId, ...durable } = entity;
      entities.set(this.key(entity.mapId, entity.id), durable);
    }
    return { version: 1, entities: Array.from(entities.values()) };
  }
}
