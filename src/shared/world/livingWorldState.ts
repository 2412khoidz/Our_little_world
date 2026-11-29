import type { PetAnimState } from '../petLiving/petVisualTypes';
import type { Direction, MapId } from '../types';
import type { WeatherId } from '../donor/webfarmville-c420bc2/weatherRules';
import type { CalendarSeason, WorldCalendarState } from './worldCalendar';
import type { WorldWeatherKind } from './worldWeatherPresentation';

export const LIVING_WORLD_SNAPSHOT_MS = 250;

export interface LivingPoint {
  x: number;
  y: number;
}

export interface LivingReaction {
  id: string;
  kind: 'pet' | 'feed' | 'water' | 'collect' | 'greet' | 'ambient';
  untilMs: number;
  text?: string;
}

export interface LivingEntity extends LivingPoint {
  id: string;
  mapId: MapId;
  kind: string;
  facing: Direction;
  activity: string;
  phase?: string;
  status?: string;
  destination?: LivingPoint;
  targetId?: string;
  animation?: PetAnimState;
}

export type LivingWorldEvent =
  | { type: 'entity_reaction'; entityId: string; reaction: LivingReaction }
  | { type: 'environment_changed'; id: string; atMs: number; calendarDay: number; weatherId: WeatherId; night: boolean };

export type LivingWorldLightMode = 'auto' | 'day' | 'night';

export interface LivingWorldEnvironment {
  rulesVersion?: number;
  lightMode?: LivingWorldLightMode;
  serverNowMs: number;
  worldEpochMs: number;
  hour: number;
  night: boolean;
  calendarDay: number;
  calendar?: WorldCalendarState;
  dayOfSeason: number;
  year: number;
  season: CalendarSeason;
  weatherId: WeatherId;
  weatherKind: WorldWeatherKind;
  weatherIntensity: number;
  wet: boolean;
}

interface LivingWorldRevision {
  worldId: string;
  epoch: string;
  sequence: number;
  mapId: MapId;
  environment: LivingWorldEnvironment;
  catMapId: MapId | null;
  followTargetPlayerId?: string | null;
  recallReadyAtMs?: number;
  caregiverId: string | null;
  caregiverSessionId: string | null;
  careReady: boolean;
  events: LivingWorldEvent[];
}

export interface LivingWorldFrame extends LivingWorldRevision {
  entities: LivingEntity[];
}

export interface LivingWorldDelta extends LivingWorldRevision {
  baseSequence: number;
  upsert: LivingEntity[];
  remove: string[];
}

export interface LivingWorldCheckpoint {
  version: 1;
  entities: LivingEntity[];
  companion?: { petId: string; followTargetPlayerId: string | null; recallReadyAtMs: number };
  lightMode?: LivingWorldLightMode;
}

export type LivingInteraction =
  | { kind: 'wildlife_pet'; entityId: string }
  | { kind: 'dialogue'; entityId: string | null }
  | { kind: 'pet_care'; active: boolean }
  | { kind: 'call_pet' }
  | { kind: 'world_light'; mode: LivingWorldLightMode }
  | { kind: 'tool_swing' }
  | { kind: 'dev_food_preview' };
