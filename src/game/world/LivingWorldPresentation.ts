import {
  LIVING_WORLD_SNAPSHOT_MS, type LivingEntity, type LivingPoint, type LivingWorldFrame, type LivingReaction,
} from '../../shared/world/livingWorldState';

interface EntityTrack {
  entity: LivingEntity;
  from: LivingPoint;
  reaction?: LivingReaction;
}

export class LivingWorldPresentation {
  private tracks = new Map<string, EntityTrack>();
  private frame: LivingWorldFrame | null = null;
  private receivedAtMs = 0;
  private blendMs = LIVING_WORLD_SNAPSHOT_MS;

  clear(): void {
    this.frame = null;
    this.tracks.clear();
  }

  receive(frame: LivingWorldFrame, nowMs: number): void {
    const previous = this.frame;
    const sameStream = previous?.epoch === frame.epoch && previous.mapId === frame.mapId;
    if (sameStream && frame.sequence <= previous.sequence) return;
    const gap = sameStream ? frame.environment.serverNowMs - previous.environment.serverNowMs : Infinity;
    const tracks = new Map<string, EntityTrack>();
    const reactions = new Map(frame.events.flatMap(event =>
      event.type === 'entity_reaction' ? [[event.entityId, event.reaction] as const] : []));
    for (const entity of frame.entities) {
      const track = sameStream && gap <= 700 ? this.tracks.get(entity.id) : undefined;
      const from = track ? this.position(track, nowMs) : entity;
      tracks.set(entity.id, { entity, from, reaction: reactions.get(entity.id) });
    }
    this.tracks = tracks;
    this.frame = frame;
    this.receivedAtMs = nowMs;
    this.blendMs = Math.min(400, Math.max(LIVING_WORLD_SNAPSHOT_MS, gap));
  }

  private position({ entity, from }: EntityTrack, nowMs: number): LivingPoint {
    const t = Math.min(1, Math.max(0, (nowMs - this.receivedAtMs) / this.blendMs));
    return { x: from.x + (entity.x - from.x) * t, y: from.y + (entity.y - from.y) * t };
  }

  get(id: string, nowMs: number) {
    const track = this.tracks.get(id);
    return track ? { ...track.entity, ...this.position(track, nowMs), reaction: track.reaction } : undefined;
  }

  cat(nowMs: number) {
    for (const track of this.tracks.values()) {
      if (track.entity.kind === 'pet') return { ...track.entity, ...this.position(track, nowMs), reaction: track.reaction };
    }
    return undefined;
  }

  serverNow(nowMs: number): number {
    return (this.frame?.environment.serverNowMs ?? 0) + Math.max(0, nowMs - this.receivedAtMs);
  }

  get night(): boolean {
    return this.frame?.environment.night ?? false;
  }
}
