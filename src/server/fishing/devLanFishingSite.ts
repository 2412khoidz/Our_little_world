import { NIGHT_PHASES } from '../../shared/donor/ai-farm-xay-nha/dayCyclePresentation';
import { resolveDonorFishingSpotId } from '../../shared/interaction/economyInteractablePolicy';
import { buildMainGameInteractables } from '../../shared/interaction/mainGameInteractables';
import { getMapDefinition, getMapTilePixelSize } from '../../shared/maps';
import { buildMovementCollisionGrid } from '../../shared/placement';
import { buildTiledWorldInteractableTargets } from '../../shared/world/tiledWorldInteractables';
import { TILED_MAP_RAW_JSON_BY_PHASER_KEY } from '../../shared/world/tiledMapRegistry';
import type { FurniturePlacement } from '../../shared/types';
import type { WorldConditions } from '../../shared/world/worldRules';
import type { FishingLocation } from '../../shared/fishing/progression/catalog';
import type { FishingEnvironment } from '../../shared/fishing/progression/encounter';

export function fishingEnvironmentAt({ calendar, hour, weather }: WorldConditions): FishingEnvironment {
  const { duskStart, nightStart, nightEnd, dawnEnd } = NIGHT_PHASES;
  const light = hour < nightEnd || hour >= nightStart ? 'night' : hour < dawnEnd || hour >= duskStart ? 'dusk' : 'day';
  return { season: calendar.season === 'fall' ? 'autumn' : calendar.season, light,
    weather: weather.id === 'rain' || weather.id === 'storm' ? 'rain' : 'clear' };
}

type CastTile = { x: number; y: number };
export type FishingPosition = { mapId: string; x?: number; y?: number; atMs?: number };
const MAX_POSITION_AGE_MS = 8_000;
const DEPTH_IN_TILES = 8;

export function resolveFishingSite(
  position: FishingPosition | null, nowMs: number, location: FishingLocation, range: number,
  placements: readonly FurniturePlacement[], intended?: CastTile, preferredDepth = 0,
) {
  if (!position || position.atMs === undefined || nowMs - position.atMs > MAX_POSITION_AGE_MS ||
      position.x === undefined || position.y === undefined || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    throw new RangeError('Chưa có vị trí mới. Hãy bước tới bờ nước rồi thử lại.');
  }
  const { x, y, mapId } = position;
  if (mapId !== 'outdoor' && mapId !== 'farm' && mapId !== 'forest' && mapId !== 'beach') {
    throw new RangeError('Bạn cần đứng gần một điểm câu.');
  }
  const map = getMapDefinition(mapId);
  const size = getMapTilePixelSize(mapId);
  const targets = [
    ...buildMainGameInteractables({ mapId, placements: [], petWorldPosition: null, petVisible: false,
      mailboxUnread: 0, donorEconomyDev: true, physicalHomeStorage: true }),
    ...buildTiledWorldInteractableTargets(mapId, true),
  ];
  if (!targets.some((target) => target.kind === 'fishing_spot' && resolveDonorFishingSpotId(target) === location
      && Math.hypot(x - target.x, y - target.y) <= target.maxRadiusPx)) throw new RangeError('Bạn cần đứng gần đúng điểm câu.');

  const raw = TILED_MAP_RAW_JSON_BY_PHASER_KEY['map-' + mapId];
  const layer = (name: string) => raw?.layers.find((entry) => entry.name.toLowerCase() === name)?.data;
  const canopy = layer('above player');
  const water = layer(mapId === 'beach' ? 'sea' : 'water');
  const land = layer('land');
  const paths = layer('paths');
  const buildings = layer('building');
  const wet = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 0 || tx >= map.widthTiles || ty >= map.heightTiles || !map.isStaticBlocked(tx, ty)) return false;
    if (mapId === 'outdoor') return tx >= 23 && tx <= 29 && ty >= 28 && ty <= 30 && ty !== 29;
    const index = ty * map.widthTiles + tx;
    // The Tuxemon water layer also contains banks and reeds with no water at their centers.
    if (mapId === 'forest') return (water?.[index] ?? 0) >= 12212 && (water?.[index] ?? 0) <= 12553;
    return Boolean(water?.[index] && (mapId !== 'beach' || !land?.[index]) && !paths?.[index] && !buildings?.[index]);
  };
  const blocked = buildMovementCollisionGrid(mapId, placements);
  const originX = Math.floor(x / size);
  const originY = Math.floor(y / size);
  if (x < 0 || y < 0 || x >= map.widthTiles * size || y >= map.heightTiles * size || blocked.has(`${originX},${originY}`)) {
    throw new RangeError('Hãy đứng ở phần bờ có thể đi được.');
  }
  const rangePx = range * size * DEPTH_IN_TILES;
  function candidate(tile: CastTile) {
    if (!wet(tile.x, tile.y)) return null;
    if (mapId === 'forest') {
      const at = tile.y * map.widthTiles + tile.x;
      if (![12354, 12355, 12356].includes(water?.[at] ?? 0) || canopy?.[at]) return null;
    }
    const dx = (tile.x + .5) * size - x;
    const dy = (tile.y + .5) * size - y;
    const distance = Math.hypot(dx, dy);
    if (distance > rangePx) return null;
    const samples = Math.ceil(distance / (size / 4));
    let enteredWater = false;
    for (let i = 1; i < samples; i++) {
      const tx = Math.floor((x + dx * i / samples) / size);
      const ty = Math.floor((y + dy * i / samples) / size);
      if (wet(tx, ty)) enteredWater = true;
      else if (enteredWater || blocked.has(`${tx},${ty}`)) return null;
    }
    return { tile, point: { x: x + dx, y: y + dy }, depth: distance / (size * DEPTH_IN_TILES), mapId };
  }
  if (intended) {
    const result = candidate(intended);
    if (result) return result;
  } else {
    let nearest: ReturnType<typeof candidate> = null;
    const requestedDepth = Math.min(range, preferredDepth);
    const radius = Math.ceil(rangePx / size);
    for (let ty = originY - radius; ty <= originY + radius; ty++) {
      for (let tx = originX - radius; tx <= originX + radius; tx++) {
        const result = candidate({ x: tx, y: ty });
        if (result && (!nearest || Math.abs(result.depth - requestedDepth) < Math.abs(nearest.depth - requestedDepth))) nearest = result;
      }
    }
    if (nearest) return nearest;
  }
  throw new RangeError('Điểm ném cần ở trong nước, trong tầm cần và không vướng vật cản.');
}
