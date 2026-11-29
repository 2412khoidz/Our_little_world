import { getMapDefinition, TILE_SIZE } from '../maps';
import type { MapId } from '../types';
import {
  createChickenActorState, createCrabActorState, createDuckActorState,
  createSheepActorState, createSnailActorState, type NpcWaypoint,
} from './emergentWorldBehavior';

const FARM_DUCKS = [
      { id: 'farm_pond_duck_0', x: 32.3, y: 6.1, bounds: { minX: 31.4 * TILE_SIZE, maxX: 34.6 * TILE_SIZE, minY: 5.4 * TILE_SIZE, maxY: 7.4 * TILE_SIZE }, phase: 0.4 },
      { id: 'farm_pond_duck_1', x: 33.7, y: 6.9, bounds: { minX: 31.4 * TILE_SIZE, maxX: 34.6 * TILE_SIZE, minY: 5.4 * TILE_SIZE, maxY: 7.4 * TILE_SIZE }, phase: 1.9 },
      { id: 'farm_pond_duck_2', x: 51.3, y: 9.1, bounds: { minX: 50.4 * TILE_SIZE, maxX: 53.6 * TILE_SIZE, minY: 8.4 * TILE_SIZE, maxY: 10.4 * TILE_SIZE }, phase: 1.1 },
      { id: 'farm_pond_duck_3', x: 52.7, y: 9.8, bounds: { minX: 50.4 * TILE_SIZE, maxX: 53.6 * TILE_SIZE, minY: 8.4 * TILE_SIZE, maxY: 10.4 * TILE_SIZE }, phase: 2.7 },
    ] as const;
const VILLAGE_DUCKS = [
      { id: 'village_pond_duck_0', x: 38.0, y: 9.2 },
      { id: 'village_pond_duck_1', x: 41.2, y: 9.4 },
    ] as const;
const GARDEN_DUCKS = [
      { id: 'garden_pond_duck_0', x: 168, y: 168, bounds: { minX: 146, maxX: 174, minY: 154, maxY: 174 }, phase: 1.1 },
      { id: 'garden_pond_duck_1', x: 96, y: 160, bounds: { minX: 86, maxX: 108, minY: 150, maxY: 170 }, phase: 3.4 },
    ];

export function createAmbientDucks(mapId: MapId) {
  if (mapId === 'farm') return FARM_DUCKS.map(d => createDuckActorState(d.id, d.x * TILE_SIZE, d.y * TILE_SIZE, d.bounds, d.phase));
  if (mapId === 'garden') return GARDEN_DUCKS.map(d => createDuckActorState(d.id, d.x, d.y, d.bounds, d.phase));
  if (mapId === 'village') return VILLAGE_DUCKS.map((d, i) => createDuckActorState(d.id, d.x * TILE_SIZE, d.y * TILE_SIZE, {
    minX: 36.8 * TILE_SIZE, maxX: 43 * TILE_SIZE, minY: 8.9 * TILE_SIZE, maxY: 9.7 * TILE_SIZE,
  }, i * 2.1));
  return [];
}

const FARM_CHICKEN = [
        [10, 14],
        [12, 16],
        [15, 24],
        [24, 25],
        [35, 17],
        [44, 19],
      ] as const;
const VILLAGE_CHICKEN = [
        [23, 32],
        [24, 30],
        [47, 30],
        [52, 28],
      ] as const;
const FARM_SHEEP = [
        [37, 6],
        [42, 7],
        [46, 14],
        [55, 16],
      ] as const;
const GARDEN_CHICKENS = [
      { id: 'garden_chicken_0', x: 184, y: 144, phase: 0.9 },
      { id: 'garden_chicken_1', x: 48, y: 108, phase: 2.7 },
    ];

export function createAmbientChickens(mapId: MapId) {
  if (mapId === 'garden') return GARDEN_CHICKENS.map(c => createChickenActorState(c.id, c.x, c.y, c.phase));
  const tiles = mapId === 'farm' ? FARM_CHICKEN : mapId === 'village' ? VILLAGE_CHICKEN : [];
  return tiles.map(([x, y], i) => createChickenActorState(mapId + '_chicken_' + i, x * TILE_SIZE, y * TILE_SIZE, i * (mapId === 'farm' ? 1.5 : 1.8)));
}

export function createAmbientSheep(mapId: MapId) {
  return mapId === 'farm' ? FARM_SHEEP.map(([x, y], i) => createSheepActorState('farm_sheep_' + i, x * TILE_SIZE, y * TILE_SIZE, i * 1.9)) : [];
}

const BEACH_CRABS = [
        [24.4, 10, 'y', 24],
        [26.2, 12, 'y', 26],
        [25.2, 13, 'y', 22],
        [24.4, 18, 'y', 24],
        [23.2, 22, 'y', 24],
        [22.4, 26, 'y', 22],
      ] as const;

export function createAmbientCrabs(mapId: MapId) {
  return mapId === 'beach' ? BEACH_CRABS.map(([x, y, axis, span], i) => createCrabActorState('beach_crab_' + i, x * TILE_SIZE, y * TILE_SIZE, axis, span, i * 1.4)) : [];
}

const SNAIL_TILES: Partial<Record<MapId, readonly (readonly [number, number, 'x' | 'y', number])[]>> = {
  farm: [
        [35, 8, 'x', 20],
        [51, 12, 'x', 18],
      ],
  village: [
        [46, 27, 'x', 18],
        [44, 13, 'x', 20],
      ],
  beach: [
        [19, 12, 'y', 20],
        [20, 19, 'x', 18],
        [19, 25, 'y', 18],
        [21, 28, 'x', 20],
      ],
  forest: [
        [12, 26, 'y', 20],
        [11, 18, 'x', 16],
        [15, 32, 'y', 18],
      ],
};

const GARDEN_SNAILS = [
        { id: 'garden_snail_0', x: 92, y: 134, axis: 'x', span: 16, phase: 0.6 },
        { id: 'garden_snail_1', x: 206, y: 174, axis: 'y', span: 14, phase: 2.1 },
      ] as const;

export function createAmbientSnails(mapId: MapId) {
  if (mapId === 'garden') return GARDEN_SNAILS.map(s => createSnailActorState(s.id, s.x, s.y, s.axis, s.span, s.phase));
  return (SNAIL_TILES[mapId] ?? []).map(([x, y, axis, span], i) =>
    createSnailActorState(mapId + '_snail_' + i, x * TILE_SIZE + 8, y * TILE_SIZE + 12, axis, span, i * 1.5));
}

export function buildWalkableNpcWaypoints(
  mapId: MapId,
  spawnTileX: number,
  spawnTileY: number,
  homeX: number,
  homeY: number,
): NpcWaypoint[] {
  // Indoor shopkeepers hold their shop counter post cleanly and perform animated Zelda idle gestures.
  if (mapId === 'shop' || mapId.startsWith('shop_')) {
    return [{ x: homeX, y: homeY }];
  }
  const def = getMapDefinition(mapId);
  const waypoints: NpcWaypoint[] = [{ x: homeX, y: homeY }];
  const offsets: readonly [number, number][] = [
    [-2, 0],
    [2, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of offsets) {
    const tx = spawnTileX + dx;
    const ty = spawnTileY + dy;
    if (tx < 1 || ty < 1 || tx >= def.widthTiles - 1 || ty >= def.heightTiles - 1) continue;
    if (!def.isStaticBlocked(tx, ty) && (!def.canStepElevation || def.canStepElevation(spawnTileX, spawnTileY, tx, ty))) {
      waypoints.push({ x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.85) * TILE_SIZE });
      if (waypoints.length >= 3) break;
    }
  }
  return waypoints;
}
