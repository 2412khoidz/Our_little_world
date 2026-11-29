import type Phaser from 'phaser';
import type { MapId } from '../../shared/types';
import type { EnvironmentQuality, WorldEnvironmentPresentation } from '../../shared/world/worldEnvironmentPresentation';
import { FarmSeasonalArt } from './FarmSeasonalArt';
import { EnvironmentAtmosphere } from './EnvironmentAtmosphere';
import { EnvironmentAudio } from './EnvironmentAudio';
import { DonorSeasonalGround } from './DonorSeasonalGround';
import { SeasonalScenery, seasonalZone } from './SeasonalScenery';

export class WorldEnvironmentRenderer {
  private readonly art: FarmSeasonalArt;
  private readonly scenery: SeasonalScenery;
  private readonly donorGround: DonorSeasonalGround;
  private readonly atmosphere: EnvironmentAtmosphere;
  private readonly audio = new EnvironmentAudio();
  private indoors = true;
  private cabacos = false;

  constructor(scene: Phaser.Scene) {
    this.art = new FarmSeasonalArt(scene);
    this.scenery = new SeasonalScenery(scene);
    this.donorGround = new DonorSeasonalGround(scene);
    this.atmosphere = new EnvironmentAtmosphere(scene);
  }

  get appliedSeason() { return this.cabacos && this.scenery.applied !== this.art.applied ? null : this.scenery.applied; }
  get assetFailed() { return this.art.failed || this.scenery.failed; }

  bind(mapId: MapId, indoors: boolean, map: Phaser.Tilemaps.Tilemap | null, garden: Phaser.GameObjects.Image | null): void {
    this.indoors = indoors;
    this.cabacos = Boolean(map?.getTileset('ts_map') && (mapId === 'farm' || mapId === 'village' || mapId === 'beach'));
    this.art.bind(this.cabacos ? map : null, mapId === 'farm');
    this.scenery.bind(seasonalZone(mapId), map);
    this.donorGround.bind(mapId, map, garden);
    this.atmosphere.bind(mapId, indoors, map);
    if (indoors) this.audio.silence();
  }

  setPaused(paused: boolean): void { this.audio.setPaused(paused); }
  setRenderSuspended(suspended: boolean): void { this.audio.setRenderSuspended(suspended); }

  update(state: WorldEnvironmentPresentation, quality: EnvironmentQuality, deltaMs: number): void {
    this.art.request(state.season);
    this.scenery.request(state.season);
    this.donorGround.request(state.season);
    const { weather, thunder } = this.atmosphere.update(state, quality, deltaMs);
    this.scenery.sway(quality === 'off' ? 0 : weather.wind, deltaMs);
    if (!this.indoors) {
      this.audio.update(weather);
      if (thunder) this.audio.thunder();
    }
  }

  destroy(): void {
    this.audio.destroy();
    this.atmosphere.destroy();
    this.art.destroy();
    this.scenery.destroy();
    this.donorGround.destroy();
  }
}
