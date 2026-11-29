import { randomUUID } from 'node:crypto';
import { LivingEntityRegistry, type LivingEntityController, type SimulatedEntity } from './LivingEntityRegistry';
import { buildLivingWorldDelta } from '../shared/world/livingWorldDelta';
import { farmPlotIndexForTile } from '../shared/farming/farmPlotIndex';
import { DEFAULT_LIVESTOCK_TILES } from '../shared/farming/farmEntityTiles';
import { projectLivestock, type LivestockCycleStatus, type LivestockState } from '../shared/farming/livestock';
import { getMapDefinition, getMapTilePixelSize, MAP_IDS, TILE_SIZE } from '../shared/maps';
import { PLAYER_ACTOR_RADIUS_PX } from '../shared/movement/actorCollision';
import { PetLivingMainGameDriver, pickWalkableFollowTarget } from '../shared/petLiving/mainGame/PetLivingMainGameDriver';
import { buildMainGameBlockedGrid } from '../shared/petLiving/mainGame/petMainGameAffordances';
import type { WorldConditionSource } from '../shared/world/worldRules';
import { resolveWorldCalendar } from '../shared/world/worldCalendar';
import { getParsedTiledWorld } from '../shared/world/tiledMapRegistry';
import {
  createNpcRoutineState, stepNpcRoutine, stepEmergentChicken, stepEmergentCrab,
  stepEmergentDuck, stepEmergentSheep, stepEmergentSnail, type EmergentChickenContext,
} from '../shared/world/emergentWorldBehavior';
import {
  buildWalkableNpcWaypoints, createAmbientChickens, createAmbientCrabs, createAmbientDucks,
  createAmbientSheep, createAmbientSnails,
} from '../shared/world/livingWorldSpawns';
import { weatherPresentationForId } from '../shared/world/worldWeatherPresentation';
import { resolveWorldClockPresentation } from '../shared/world/worldClock';
import type {
  LivingEntity, LivingInteraction, LivingPoint, LivingWorldCheckpoint, LivingWorldEvent, LivingWorldFrame, LivingWorldLightMode,
} from '../shared/world/livingWorldState';
import type { SharedPetCareSession } from '../shared/petLiving/petCare/sharedPetCareSession';
import type { PetCareBowlSnapshot, PetSnapshot } from '../shared/pet/petTypes';
import type { Direction, FurniturePlacement, MapId, PresencePayload } from '../shared/types';

export { buildLivingWorldDelta };

type Player = PresencePayload & LivingPoint & {
  running?: boolean;
  transition?: { to: MapId; sequence: number };
};
type ActorContext = EmergentChickenContext & { players: Player[]; cat: LivingEntity | null };
type Actor = LivingEntityController<ActorContext>;

interface WorldInput {
  placements: FurniturePlacement[];
  pet: PetSnapshot | null;
  bowl?: Pick<PetCareBowlSnapshot, 'foodPortions' | 'waterVolume'>;
  petCare?: SharedPetCareSession['physical'];
  livestock?: LivestockState;
  calendarEpochMs: number;
  conditionsAt?: WorldConditionSource;
}

const STEP_MS = 50;
const CARE_READY_RANGE = 29;
const RECALL_COOLDOWN_MS = 8_000;
const CARE_APPROACH_TIMEOUT_MS = 9_000;
const CARDINAL = { north: 'up', south: 'down', east: 'right', west: 'left' } as const;

function distance(a: LivingPoint, b: LivingPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function point(x: number, y: number): LivingPoint {
  return { x: Math.round(x * 4) / 4, y: Math.round(y * 4) / 4 };
}

function nearest(players: readonly Player[], position: LivingPoint, priority?: (p: Player, d: number) => number) {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const player of players) {
    const d = distance(position, player);
    const score = priority ? priority(player, d) : d;
    if (score < bestScore) {
      best = player;
      bestScore = score;
    }
  }
  return best;
}

function direction(dx: number, dy: number): Direction {
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
}

function createActor(mapId: MapId, kind: LivingEntity['kind'], state: LivingPoint & { id: string }): SimulatedEntity {
  return { id: state.id, mapId, kind, ...point(state.x, state.y), facing: 'down', activity: 'idle' };
}

function isSeed(player: Player) {
  return Boolean(player.heldItemSku?.startsWith('seed_'));
}

type Wildlife = ReturnType<typeof createAmbientChickens>[number] | ReturnType<typeof createAmbientDucks>[number]
  | ReturnType<typeof createAmbientSheep>[number] | ReturnType<typeof createAmbientCrabs>[number]
  | ReturnType<typeof createAmbientSnails>[number];

function addWildlife<T extends Wildlife>(
  mapId: MapId, kind: LivingEntity['kind'], states: T[], step: (state: T, ctx: ActorContext) => void,
  toolSwings: Map<string, number>,
): Actor[] {
  return states.map((state) => {
    const entity = createActor(mapId, kind, state);
    return { entity, restore(saved) {
      if (distance(saved, { x: state.homeX, y: state.homeY }) > 100) return;
      Object.assign(entity, { x: saved.x, y: saved.y, facing: saved.facing });
      Object.assign(state, { x: saved.x, y: saved.y, facing: saved.facing === 'left' ? 'left' : 'right' });
    }, step(ctx) {
      const swinging = (p: Player) => (toolSwings.get(p.sessionId) ?? 0) > ctx.nowMs;
      const player = nearest(ctx.players, state, (p, d) => {
        if (kind === 'chicken') {
          if (((p.running || swinging(p)) && d < 48) || (!isSeed(p) && d < 22)) return d - 300;
          if (isSeed(p) && d < 92) return d - 150;
        }
        if (kind === 'sheep' && ((swinging(p) && d < 60) || (p.running && d < 46) || d < 22)) return d - 150;
        if (kind === 'duck' && p.running && d < 52) return d - 150;
        return d;
      });
      const activityBefore = entity.activity;
      const phaseBefore = state.stateUntilMs;
      step(state, {
        ...ctx, playerX: player?.x ?? null, playerY: player?.y ?? null,
        playerRunning: player?.running ?? false, toolSwinging: player ? swinging(player) : false,
        heldItemSku: player?.heldItemSku ?? null, catX: ctx.cat?.x, catY: ctx.cat?.y,
      });
      Object.assign(entity, point(state.x, state.y));
      entity.facing = state.facing;
      entity.activity = state.activity;
      // Wildlife steers by velocity until its next behavior decision.
      const moving = Math.hypot(state.vx, state.vy) > 0.05;
      const horizon = Math.max(0, Math.max(state.stateUntilMs, state.nextThinkAtMs) - ctx.nowMs) / 1000;
      entity.destination = moving ? point(state.x + state.vx * horizon, state.y + state.vy * horizon) : undefined;
      const reactsToPlayer = ['startled_hop', 'startled_splash', 'curious_seed', 'curious_player', 'fleeing_player'].includes(state.activity);
      if (entity.reaction?.kind === 'pet' && entity.reaction.untilMs > ctx.nowMs) return;
      const ongoingFlee = ['startled_hop', 'startled_splash', 'fleeing_player'].includes(state.activity) &&
        activityBefore === state.activity && phaseBefore === state.stateUntilMs && entity.reaction?.kind !== 'pet';
      if (!ongoingFlee) {
        entity.targetId = kind === 'chicken' && state.activity === 'startled_hop' && ctx.cat && distance(state, ctx.cat) < 34
          ? ctx.cat.id : reactsToPlayer ? player?.userId : undefined;
      }
      const text = 'bubbleText' in state ? state.bubbleText : null;
      if (!text) entity.reaction = undefined;
      else if (entity.reaction?.kind !== 'ambient' || entity.reaction.text !== text) {
        entity.reaction = { id: String(ctx.nowMs), kind: 'ambient', text, untilMs: Number.MAX_SAFE_INTEGER };
      }
    } };
  });
}

function seedFor(id: string, index: number) {
  let seed = 2166136261 ^ index;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  return (seed >>> 0) % 10_000;
}

function nextSeed(seed: number) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

class RanchAnimal {
  readonly entity: SimulatedEntity;
  private seed: number;
  private untilMs: number;
  private position: LivingPoint;
  status: LivestockCycleStatus = 'hungry';
  lastCareAtMs: number;
  collectionsCount: number;

  constructor(readonly id: string, readonly index: number, readonly home: LivingPoint, readonly bee: boolean, nowMs: number, careAtMs: number, collectionsCount: number) {
    this.entity = createActor('farm', 'livestock', { id, ...home });
    this.seed = seedFor(id, index);
    this.untilMs = nowMs + 700 + this.seed % 1200;
    this.position = { ...home };
    this.lastCareAtMs = careAtMs;
    this.collectionsCount = collectionsCount;
  }

  restore(saved: LivingEntity) {
    if (distance(this.home, saved) > 10) return;
    this.position = { x: saved.x, y: saved.y };
    Object.assign(this.entity, this.position, { facing: saved.facing });
  }

  step(nowMs: number, players: Player[]) {
    const state = this.entity;
    if (this.bee) return;
    const observer = nearest(players, this.position);
    if (state.reaction && state.reaction.untilMs > nowMs) {
      const target = players.find(p => p.userId === state.targetId);
      if (target) state.facing = direction(target.x - state.x, target.y - state.y);
      return;
    }
    if (state.reaction) {
      state.reaction = undefined;
      state.targetId = undefined;
    }
    const goal = state.destination;
    if (state.activity === 'walk' && goal) {
      const d = distance(this.position, goal);
      const step = 11 * STEP_MS / 1000;
      if (d <= step) {
        this.position = { ...goal };
        state.activity = 'idle';
        state.destination = undefined;
        this.untilMs = nowMs + 1100 + this.seed % 900;
      } else {
        this.position.x += (goal.x - this.position.x) * step / d;
        this.position.y += (goal.y - this.position.y) * step / d;
      }
      Object.assign(state, point(this.position.x, this.position.y));
    }
    if (nowMs < this.untilMs) return;

    this.seed = nextSeed(this.seed);
    const roll = this.seed % 100;
    const dirs = ['down', 'left', 'right'] as const;
    state.destination = undefined;
    state.targetId = undefined;
    if (observer && distance(this.position, observer) <= 25 && roll < 36) {
      state.activity = 'idle';
      state.facing = direction(observer.x - state.x, observer.y - state.y);
      state.targetId = observer.userId;
      this.untilMs = nowMs + 1500;
    } else if (roll < 36) {
      state.activity = 'walk';
      this.seed = nextSeed(this.seed);
      const x = this.home.x + (((this.seed % 201) - 100) / 100) * 7;
      this.seed = nextSeed(this.seed);
      const y = this.home.y + (((this.seed % 201) - 100) / 100) * 3.5;
      state.destination = point(x, y);
      state.facing = direction(x - state.x, y - state.y);
      this.untilMs = nowMs + 1200 + this.seed % 1000;
    } else if (roll < 64 || this.status === 'hungry') {
      state.activity = 'eat';
      state.facing = dirs[this.seed % dirs.length]!;
      this.untilMs = nowMs + 1600 + this.seed % 1400;
    } else if (roll >= 88 && this.status === 'ready') {
      state.activity = 'sleep';
      state.facing = this.seed % 2 === 0 ? 'left' : 'right';
      this.untilMs = nowMs + 2400 + this.seed % 1600;
    } else {
      state.activity = 'idle';
      state.facing = dirs[this.seed % dirs.length]!;
      this.untilMs = nowMs + 1400 + this.seed % 1600;
    }
  }
}

export class DevLanLivingWorld {
  readonly epoch = randomUUID();
  private sequence = 0;
  private lastTickMs = 0;
  private nowMs = 0;
  private readonly maps = new Map<MapId, Actor[]>();
  private readonly registry: LivingEntityRegistry<ActorContext>;
  private readonly ranch = new Map<string, RanchAnimal>();
  private readonly dialogue = new Map<string, string>();
  private readonly toolSwings = new Map<string, number>();
  private readonly blocked = new Map<MapId, Set<string>>();
  private placements: FurniturePlacement[] | null = null;
  private care: { userId: string; sessionId: string; requestedAtMs: number; ready: boolean } | null = null;
  private followTargetPlayerId: string | null = null;
  private handledTravelSequence = 0;
  private recallReadyAtMs = 0;
  private recalledPlayerId: string | null = null;
  private lightMode: LivingWorldLightMode;
  private clockLightMode: LivingWorldLightMode | null = null;
  private cat: SimulatedEntity | null = null;
  private catDriver: PetLivingMainGameDriver | null = null;
  private petVersion: number | null = null;
  private petReactionAtMs = 0;
  private clock: ReturnType<typeof resolveWorldClockPresentation> | null = null;
  private clockRulesVersion = 0;
  private calendarEpochMs = 0;
  private environmentEvent: LivingWorldEvent | null = null;

  constructor(readonly worldId: string, private readonly savedCheckpoint?: LivingWorldCheckpoint) {
    this.lightMode = savedCheckpoint?.lightMode ?? 'auto';
    this.registry = new LivingEntityRegistry(savedCheckpoint);
  }

  checkpoint(): LivingWorldCheckpoint {
    return {
      ...this.registry.checkpoint(),
      lightMode: this.lightMode,
      companion: this.catDriver && this.cat ? {
        petId: this.cat.id,
        followTargetPlayerId: this.followTargetPlayerId,
        recallReadyAtMs: this.recallReadyAtMs,
      } : undefined,
    };
  }

  private navigation(mapId: MapId, placements: readonly FurniturePlacement[]) {
    const def = getMapDefinition(mapId);
    if (!this.blocked.has(mapId)) this.blocked.set(mapId, buildMainGameBlockedGrid(mapId, placements));
    const blocked = this.blocked.get(mapId)!;
    return {
      def,
      isTileBlocked: (x: number, y: number) => x < 0 || y < 0 || x >= def.widthTiles || y >= def.heightTiles
        || def.isStaticBlocked(x, y) || blocked.has(x + ',' + y),
    };
  }

  private getActors(mapId: MapId) {
    const existing = this.maps.get(mapId);
    if (existing) return existing;
    const actors: Actor[] = (getParsedTiledWorld(mapId)?.npcSpawns ?? []).map((spawn, i) => {
      const x = (spawn.tileX + 0.5) * TILE_SIZE;
      const y = (spawn.tileY + 0.85) * TILE_SIZE;
      const state = createNpcRoutineState(x, y, buildWalkableNpcWaypoints(mapId, spawn.tileX, spawn.tileY, x, y), (i + 1) * 1.4);
      const entity = createActor(mapId, 'npc', { x, y, id: spawn.id });
      return { entity, restore(saved) {
        if (distance(saved, { x, y }) > 48) return;
        Object.assign(entity, { x: saved.x, y: saved.y, facing: saved.facing });
        Object.assign(state, { x: saved.x, y: saved.y, facing: saved.facing });
      }, step: (ctx: ActorContext) => {
        const talking = nearest(ctx.players.filter(p => this.dialogue.get(p.sessionId) === entity.id && distance(p, state) <= 62), state);
        const player = talking ?? nearest(ctx.players, state);
        stepNpcRoutine(state, {
          ...ctx, playerX: player?.x ?? null, playerY: player?.y ?? null, playerPosture: player?.posture ?? 'none',
          talkingToPlayer: Boolean(talking), canStepTile: getMapDefinition(mapId).canStepElevation,
          actorObstacles: ctx.players.map(p => ({ id: p.userId, x: p.x, y: p.y, radiusPx: PLAYER_ACTOR_RADIUS_PX, kind: 'player' })),
        });
        if (state.activity === 'interacting' && entity.activity !== 'interacting' && entity.activity !== 'talking') {
          entity.reaction = { id: String(ctx.nowMs), kind: 'greet', untilMs: ctx.nowMs + 2400,
            text: ctx.players.length > 1 ? '💕' : state.bubbleText ?? '👋' };
        }
        if (entity.reaction && (state.activity !== 'interacting' || ctx.nowMs >= entity.reaction.untilMs)) entity.reaction = undefined;
        Object.assign(entity, point(state.x, state.y));
        entity.facing = state.facing;
        entity.activity = talking ? 'talking' : state.activity;
        entity.targetId = state.activity === 'interacting' ? player?.userId : undefined;
        const goal = ctx.isNight ? { x, y } : state.waypoints[state.waypointIndex];
        entity.destination = goal && state.activity !== 'interacting' ? point(goal.x, goal.y) : undefined;
      } };
    });
    actors.push(
      ...addWildlife(mapId, 'chicken', createAmbientChickens(mapId), stepEmergentChicken, this.toolSwings),
      ...addWildlife(mapId, 'duck', createAmbientDucks(mapId), stepEmergentDuck, this.toolSwings),
      ...addWildlife(mapId, 'sheep', createAmbientSheep(mapId), stepEmergentSheep, this.toolSwings),
      ...addWildlife(mapId, 'crab', createAmbientCrabs(mapId), stepEmergentCrab, this.toolSwings),
      ...addWildlife(mapId, 'snail', createAmbientSnails(mapId), stepEmergentSnail, this.toolSwings),
    );
    for (const actor of actors) this.registry.register(actor);
    this.maps.set(mapId, actors);
    return actors;
  }

  private stepCat(input: WorldInput, players: Player[], nowMs: number) {
    const pet = input.pet;
    if (!pet) {
      if (this.cat?.id !== 'unadopted-cat') {
        this.cat = createActor('home', 'pet', { id: 'unadopted-cat', x: 13.6 * TILE_SIZE, y: 10.3 * TILE_SIZE });
        this.cat.activity = 'sleep';
        this.cat.animation = 'sleep';
        this.registry.register({ entity: this.cat, step() {} }, 'world-pet');
      }
      this.catDriver = null;
      this.petVersion = null;
      this.followTargetPlayerId = null;
      this.handledTravelSequence = 0;
      this.recallReadyAtMs = 0;
      this.recalledPlayerId = null;
      this.care = null;
      return;
    }
    if (!this.catDriver || !this.cat || this.cat.id !== pet.id) {
      const saved = this.registry.takeSavedEntity(pet.id, 'pet');
      const savedMap = saved && MAP_IDS.includes(saved.mapId) ? saved.mapId : undefined;
      const nav = savedMap && this.navigation(savedMap, input.placements);
      const canRestore = saved && nav && !nav.isTileBlocked(Math.floor(saved.x / TILE_SIZE), Math.floor(saved.y / TILE_SIZE));
      const mapId = canRestore && savedMap ? savedMap : pet.mapId;
      const x = canRestore ? saved.x : (pet.anchorTileX + 0.5) * TILE_SIZE;
      const y = canRestore ? saved.y : (pet.anchorTileY + 0.2) * TILE_SIZE;
      this.cat = createActor(mapId, 'pet', { id: pet.id, x, y });
      this.registry.register({ entity: this.cat, step() {} }, 'world-pet');
      this.catDriver = new PetLivingMainGameDriver(x, y);
      this.catDriver.resetMapPosition(mapId, x, y);
      this.petVersion = null;
      this.petReactionAtMs = 0;
      const savedCompanion = this.savedCheckpoint?.companion;
      if (savedCompanion?.petId === pet.id) {
        this.followTargetPlayerId = savedCompanion.followTargetPlayerId;
        this.recallReadyAtMs = savedCompanion.recallReadyAtMs;
        this.handledTravelSequence = 0;
      } else {
        // New adoptions still greet and follow the nearest player in the same area.
        this.followTargetPlayerId = saved ? null : nearest(players.filter(p => p.mapId === mapId), this.cat)?.userId ?? null;
        this.recallReadyAtMs = 0;
        this.handledTravelSequence = players.find(p => p.userId === this.followTargetPlayerId)?.transition?.sequence ?? 0;
      }
      this.recalledPlayerId = null;
    }
    const cat = this.cat;
    const driver = this.catDriver;
    const care = this.care;
    const caregiver = care && (care.ready || nowMs - care.requestedAtMs < CARE_APPROACH_TIMEOUT_MS) && players.find(p => p.userId === care.userId && p.sessionId === care.sessionId && p.mapId === cat.mapId);
    if (!caregiver) this.care = null;
    const follower = players.find(p => p.userId === this.followTargetPlayerId);
    if (this.petVersion !== pet.version) {
      this.petVersion = pet.version;
      driver.seedFromSnapshot(pet);
    }
    const events = [
      ['pet', Math.max(pet.lastPettedAtMs ?? 0, input.petCare?.lastPettedAtMs ?? 0), '❤️'],
      ['feed', Math.max(pet.lastFedAtMs ?? 0, input.petCare?.lastFedAtMs ?? 0), '🐟'],
      ['water', pet.lastWateredAtMs ?? 0, '💧'],
    ] as const;
    const recent = events.find(([, at]) => at > this.petReactionAtMs && at > nowMs - 2600 &&
      at <= nowMs && events.every(([, other]) => other <= at));
    if (recent) {
      this.petReactionAtMs = recent[1];
      cat.reaction = { id: recent[0] + recent[1], kind: recent[0], untilMs: recent[1] + 2600, text: recent[2] };
    }
    if (cat.reaction && cat.reaction.untilMs <= nowMs) cat.reaction = undefined;
    const clock = this.clock!;
    const nav = this.navigation(cat.mapId, input.placements);
    const target = follower?.mapId === cat.mapId ? follower : undefined;
    const transition = follower?.transition;
    if (follower && transition && transition.sequence > this.handledTravelSequence) {
      this.handledTravelSequence = transition.sequence;
      if (!care && transition.to === follower.mapId && cat.mapId !== follower.mapId &&
          this.moveCatTo(follower, input.placements, true)) return;
    }
    const anchor = caregiver || target;
    const recalled = this.recalledPlayerId === target?.userId && target && nowMs < this.recallReadyAtMs;
    if (recalled && distance(target, cat) <= CARE_READY_RANGE) this.recalledPlayerId = null;
    const output = driver.update({
      mapId: cat.mapId, placements: input.placements, nowMs, dtMs: STEP_MS,
      tilePx: getMapTilePixelSize(cat.mapId), isTileBlocked: nav.isTileBlocked, canStepTile: nav.def.canStepElevation,
      isStudying: target?.posture === 'sit_study',
      partnersSittingSofa: players.filter(p => p.mapId === cat.mapId && p.posture === 'sit_sofa').length > 0,
      localPlayerX: anchor?.x ?? null, localPlayerY: anchor?.y ?? null,
      caregiverIds: [players[0]?.userId ?? 'partner-a', players[1]?.userId ?? 'partner-b'],
      foodOffer: null, bowlFoodPortions: input.bowl?.foodPortions ?? 0, waterBowlVolume: input.bowl?.waterVolume ?? 60,
      playerPosture: target?.posture, isNight: clock.lighting.night >= 0.45,
      weatherKind: clock.weather.kind, playerFarmingActive: cat.mapId === 'farm' &&
        Boolean(target && (target.heldItemSku === 'tool_hoe' || isSeed(target) || (this.toolSwings.get(target.sessionId) ?? 0) > nowMs)),
      nearestChickenDistPx: this.getActors(cat.mapId).reduce((min, a) =>
        a.entity.kind === 'chicken' ? Math.min(min, distance(cat, a.entity)) : min, Infinity),
      careActive: Boolean(caregiver),
      sharedTravel: true,
      approachPoint: recalled && this.recalledPlayerId ? this.catArrival(target, input.placements) : undefined,
      reaction: cat.reaction?.kind === 'pet' ? 'pet_purr' : cat.reaction?.kind === 'feed' ? 'eat'
        : cat.reaction?.kind === 'water' ? 'drink' : undefined,
    });
    Object.assign(cat, point(output.loco.x, output.loco.y));
    if (care && caregiver && distance(caregiver, cat) <= CARE_READY_RANGE) care.ready = true;
    cat.facing = CARDINAL[output.loco.facing];
    cat.animation = output.loco.animState;
    cat.phase = driver.getBrainPhase();
    cat.activity = care?.ready && caregiver ? 'care' : output.loco.committedIntent;
    cat.destination = output.destination ? point(output.destination.x, output.destination.y) : undefined;
    cat.targetId = anchor?.userId ?? output.targetId;
    if (output.ambientBubble && !cat.reaction) {
      cat.reaction = { id: String(nowMs), kind: 'ambient', untilMs: nowMs + 1800, text: output.ambientBubble };
    }
  }

  private catArrival(player: Player, placements: readonly FurniturePlacement[]) {
    const { def, isTileBlocked } = this.navigation(player.mapId, placements);
    const tile = getMapTilePixelSize(player.mapId);
    return pickWalkableFollowTarget(player.x, player.y, def.widthTiles * tile, def.heightTiles * tile, tile, isTileBlocked) ?? undefined;
  }

  private moveCatTo(player: Player, placements: readonly FurniturePlacement[], allowMapSpawn = false): boolean {
    if (!this.cat || !this.catDriver) return false;
    let spawn = this.catArrival(player, placements);
    if (!spawn && allowMapSpawn) {
      const { defaultSpawn } = getMapDefinition(player.mapId);
      const tile = getMapTilePixelSize(player.mapId);
      spawn = this.catArrival({
        ...player, x: (defaultSpawn.tileX + 0.5) * tile, y: (defaultSpawn.tileY + 0.65) * tile,
      }, placements);
    }
    if (!spawn) return false;
    this.catDriver.resetMapPosition(player.mapId, spawn.x, spawn.y);
    Object.assign(this.cat, point(spawn.x, spawn.y), {
      mapId: player.mapId, activity: 'idle', animation: 'idle_south',
      targetId: player.userId, destination: undefined, reaction: undefined,
    });
    return true;
  }

  tick(presences: Player[], input: WorldInput, nowMs: number) {
    if (presences.length === 0) {
      this.lastTickMs = 0;
      this.care = null;
      this.recalledPlayerId = null;
      this.dialogue.clear();
      this.toolSwings.clear();
      return;
    }
    const players = [...presences].sort((a, b) => a.userId.localeCompare(b.userId));
    const sessions = new Set(players.map(p => p.sessionId));
    for (const id of this.dialogue.keys()) if (!sessions.has(id)) this.dialogue.delete(id);
    for (const [id, until] of this.toolSwings) if (nowMs >= until) this.toolSwings.delete(id);
    const elapsed = this.lastTickMs ? Math.max(STEP_MS, Math.min(300, nowMs - this.lastTickMs)) : STEP_MS;
    this.lastTickMs = nowMs;
    this.nowMs = nowMs;
    if (input.placements !== this.placements) {
      this.blocked.clear();
      this.placements = input.placements;
    }
    const conditions = input.conditionsAt?.(nowMs);
    const day = (conditions?.calendar ?? resolveWorldCalendar(nowMs, input.calendarEpochMs)).totalDay;
    const rulesVersion = conditions?.rulesVersion ?? 0;
    const weather = conditions && weatherPresentationForId(conditions.weather.id);
    const intensity = conditions?.weatherIntensity ?? weather?.intensity;
    if (!this.clock || this.clockRulesVersion !== rulesVersion || this.clockLightMode !== this.lightMode ||
        this.calendarEpochMs !== input.calendarEpochMs || this.clock.calendarDay !== day ||
        (weather && (weather.weatherId !== this.clock.weather.weatherId || intensity !== this.clock.weather.intensity)) ||
        nowMs - this.clock.nowMs >= 1000) {
      this.clockRulesVersion = rulesVersion;
      this.calendarEpochMs = input.calendarEpochMs;
      const previous = this.clock;
      this.clockLightMode = this.lightMode;
      this.clock = resolveWorldClockPresentation({
        nowMs, worldId: this.worldId, worldCreatedAtMs: this.calendarEpochMs, mode: this.lightMode, sharedTime: true, conditions,
      });
      const night = this.clock.lighting.night >= 0.45;
      if (previous && (previous.calendarDay !== this.clock.calendarDay || previous.weather.weatherId !== this.clock.weather.weatherId ||
          (previous.lighting.night >= 0.45) !== night)) {
        this.environmentEvent = {
          type: 'environment_changed', id: String(nowMs), atMs: nowMs, calendarDay: this.clock.calendarDay,
          weatherId: this.clock.weather.weatherId ?? 'sunny', night,
        };
      }
    }
    const maps = new Set(players.map(p => p.mapId));
    if (this.cat) maps.add(this.cat.mapId);
    const contexts = [...maps].map(mapId => {
      this.getActors(mapId);
      const onMap = players.filter(p => p.mapId === mapId);
      return {
        mapId, players: onMap,
        dtSec: STEP_MS / 1000, tilePx: getMapTilePixelSize(mapId),
        playerX: null, playerY: null, playerRunning: false, toolSwinging: false, heldItemSku: null,
        isNight: this.clock!.lighting.night >= 0.45, weatherKind: this.clock!.weather.kind,
        isTileBlocked: this.navigation(mapId, input.placements).isTileBlocked,
        isForbiddenTile: mapId === 'farm' ? (x: number, y: number) => farmPlotIndexForTile(x, y) !== null : undefined,
      };
    });
    if (maps.has('farm')) this.syncRanch(input, nowMs, players);
    const steps = Math.max(1, Math.round(elapsed / STEP_MS));
    const controllers = new Map(contexts.map(ctx => [ctx.mapId, this.registry.onMap(ctx.mapId)]));
    for (let i = steps - 1; i >= 0; i--) {
      const stepMs = nowMs - i * STEP_MS;
      this.stepCat(input, players, stepMs);
      for (const ctx of contexts) {
        const frame = { ...ctx, nowMs: stepMs, cat: this.cat?.mapId === ctx.mapId ? this.cat : null };
        for (const actor of controllers.get(ctx.mapId) ?? []) actor.step(frame);
      }
    }
    this.sequence++;
  }

  private syncRanch(input: WorldInput, nowMs: number, players: Player[]) {
    const animals = input.livestock ? projectLivestock(input.livestock, nowMs, input.calendarEpochMs, this.clock?.calendarDay) : [];
    const ids = new Set<string>();
    animals.forEach(({ animal, status }, index) => {
      const tile = DEFAULT_LIVESTOCK_TILES[index];
      if (!tile) return;
      ids.add(animal.animalId);
      let entry = this.ranch.get(animal.animalId);
      if (!entry || entry.index !== index) {
        entry = new RanchAnimal(animal.animalId, index,
          point((tile[0] + 0.5) * TILE_SIZE, (tile[1] + 0.88) * TILE_SIZE), animal.speciesId === 'bee', nowMs, animal.lastCareAtMs, animal.collectionsCount);
        const ranchAnimal = entry;
        this.registry.register({
          entity: ranchAnimal.entity,
          step: ctx => ranchAnimal.step(ctx.nowMs, ctx.players),
          restore: saved => ranchAnimal.restore(saved),
        }, 'ranch/' + animal.animalId);
        this.ranch.set(animal.animalId, entry);
      }
      const collected = entry.collectionsCount < animal.collectionsCount;
      if (collected || (entry.lastCareAtMs < animal.lastCareAtMs && nowMs - animal.lastCareAtMs <= 2200)) {
        const kind = collected ? 'collect' : animal.fedAtMs === animal.lastCareAtMs ? 'feed' : 'pet';
        const atMs = collected ? nowMs : animal.lastCareAtMs;
        entry.entity.reaction = { id: kind + atMs, kind, untilMs: atMs + 2200 };
        entry.entity.activity = kind === 'feed' ? 'eat' : 'idle';
        entry.entity.destination = undefined;
        entry.entity.targetId = kind === 'pet' ? animal.petByActors.at(-1) :
          nearest(players.filter(p => p.mapId === 'farm'), entry.entity)?.userId;
      }
      entry.lastCareAtMs = animal.lastCareAtMs;
      entry.collectionsCount = animal.collectionsCount;
      entry.status = status;
      entry.entity.status = status;
    });
    for (const id of this.ranch.keys()) {
      if (ids.has(id)) continue;
      this.ranch.delete(id);
      this.registry.remove('ranch/' + id);
    }
  }

  interact(player: Player, input: LivingInteraction, nowMs: number): boolean {
    if (input.kind === 'world_light') {
      this.lightMode = input.mode;
      return true;
    }
    if (input.kind === 'call_pet') {
      if (!this.catDriver || !this.cat || this.care || nowMs < this.recallReadyAtMs) return false;
      if (this.cat.mapId !== player.mapId && !this.moveCatTo(player, this.placements ?? [])) return false;
      this.followTargetPlayerId = player.userId;
      this.handledTravelSequence = player.transition?.sequence ?? 0;
      this.recallReadyAtMs = nowMs + RECALL_COOLDOWN_MS;
      this.recalledPlayerId = player.userId;
      return true;
    }
    if (input.kind === 'dev_food_preview') {
      if (!this.catDriver || !this.cat || this.cat.mapId !== player.mapId ||
          (this.care && this.care.userId !== player.userId) || distance(this.cat, player) > 120) return false;
      this.cat.reaction = { id: 'preview-' + nowMs, kind: 'feed', untilMs: nowMs + 2600, text: '🐟' };
      return true;
    }
    if (input.kind === 'tool_swing') {
      this.toolSwings.set(player.sessionId, nowMs + 500);
      return true;
    }
    if (input.kind === 'pet_care') {
      if (!input.active) {
        if (this.care?.sessionId === player.sessionId) this.care = null;
        return true;
      }
      if (!this.catDriver || !this.cat || this.cat.mapId !== player.mapId) return false;
      if (this.care && this.care.sessionId !== player.sessionId) return false;
      this.care ??= { userId: player.userId, sessionId: player.sessionId, requestedAtMs: nowMs, ready: false };
      return true;
    }
    if (input.kind === 'dialogue' && input.entityId === null) {
      this.dialogue.delete(player.sessionId);
      return true;
    }
    const actor = this.getActors(player.mapId).find(a => a.entity.id === input.entityId)?.entity;
    if (!actor) return false;
    if (input.kind === 'dialogue') {
      if (actor.kind !== 'npc' || distance(player, actor) > 62) return false;
      this.dialogue.set(player.sessionId, actor.id);
      return true;
    }
    if (!['chicken', 'duck', 'sheep'].includes(actor.kind) || distance(player, actor) > 34) return false;
    if (actor.reaction?.kind === 'pet' && actor.reaction.untilMs > nowMs) return true;
    actor.reaction = { id: String(nowMs), kind: 'pet', untilMs: nowMs + 1800, text: '♥' };
    actor.targetId = player.userId;
    return true;
  }

  frame(mapId: MapId): LivingWorldFrame | undefined {
    const clock = this.clock;
    if (!clock?.calendar) return undefined;
    this.getActors(mapId);
    const events: LivingWorldEvent[] = [];
    if (this.environmentEvent?.type === 'environment_changed' && this.nowMs - this.environmentEvent.atMs < 1500) {
      events.push(this.environmentEvent);
    }
    const entities = this.registry.onMap(mapId).map(({ entity }) => {
      const { reaction, ...state } = entity;
      if (reaction && reaction.untilMs > this.nowMs) events.push({ type: 'entity_reaction', entityId: entity.id, reaction });
      return state;
    });
    return {
      worldId: this.worldId, epoch: this.epoch, sequence: this.sequence, mapId,
      environment: {
        rulesVersion: this.clockRulesVersion, lightMode: this.clockLightMode ?? 'auto', serverNowMs: this.nowMs, worldEpochMs: this.calendarEpochMs, hour: clock.hour,
        night: clock.lighting.night >= 0.45, calendarDay: clock.calendarDay, calendar: clock.calendar, dayOfSeason: clock.calendar.dayOfSeason,
        year: clock.calendar.year, season: clock.calendar.season, weatherId: clock.weather.weatherId ?? 'sunny',
        weatherKind: clock.weather.kind, weatherIntensity: clock.weather.intensity, wet: clock.weather.wet ?? false,
      },
      catMapId: this.cat?.mapId ?? null, followTargetPlayerId: this.followTargetPlayerId,
      recallReadyAtMs: this.recallReadyAtMs, caregiverId: this.care?.userId ?? null,
      caregiverSessionId: this.care?.sessionId ?? null, careReady: this.care?.ready ?? false, entities, events,
    };
  }
}
