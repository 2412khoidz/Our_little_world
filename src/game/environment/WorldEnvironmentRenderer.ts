import type Phaser from 'phaser';
import type { MapId } from '../../shared/types';
import type { EnvironmentQuality, WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import { FarmSeasonalArt } from './FarmSeasonalArt';
import { EnvironmentAtmosphere } from './EnvironmentAtmosphere';
import { EnvironmentAudio } from './EnvironmentAudio';

export class WorldEnvironmentRenderer {
  private readonly art: FarmSeasonalArt;
  private readonly atmosphere: EnvironmentAtmosphere;
  private readonly audio = new EnvironmentAudio();
  private indoors = true;

  constructor(scene: Phaser.Scene) {
    this.art = new FarmSeasonalArt(scene);
    this.atmosphere = new EnvironmentAtmosphere(scene);
  }

  get appliedSeason() { return this.art.applied; }
  get assetFailed() { return this.art.failed; }

  bind(mapId: MapId, indoors: boolean, map: Phaser.Tilemaps.Tilemap | null): void {
    const farm = mapId === 'farm' ? map : null;
    this.indoors = indoors;
    this.art.bind(farm);
    this.atmosphere.bind(mapId, indoors, farm);
    if (indoors) this.audio.silence();
  }

  setPaused(paused: boolean): void { this.audio.setPaused(paused); }
  setRenderSuspended(suspended: boolean): void { this.audio.setRenderSuspended(suspended); }

  update(state: WorldEnvironmentPresentation, quality: EnvironmentQuality, deltaMs: number): void {
    this.art.request(state.season);
    const conditions = this.atmosphere.update(state, quality, deltaMs);
    if (!this.indoors) this.audio.update(conditions);
  }

  destroy(): void {
    this.audio.destroy();
    this.atmosphere.destroy();
    this.art.destroy();
  }
}
