import type { LivingEntity, LivingReaction } from '../../shared/world/livingWorldState';
import { buildWalkableNpcWaypoints } from '../../shared/world/livingWorldSpawns';
import Phaser from 'phaser';
import { getIdleFrameIndex } from '../art/avatarSpriteBuilder';
import { ensurePhaserAvatarTexture } from '../art/phaserAvatarTexture';
import { avatarWalkAnimKey } from '../art/avatarAtlasLayout';
import { createCompactNameTag, placeSoftShadow } from '../artDemos/demoHelpers';
import { TILE_SIZE } from '../../shared/maps';
import type { CouplePostureKind } from '../../shared/couple/coupleTypes';
import type { AvatarConfig, Direction, MapId } from '../../shared/types';
import { getParsedTiledWorld } from '../../shared/world/tiledMapRegistry';
import {
  createNpcRoutineState,
  stepNpcRoutine,
  type NpcRoutineState,
} from '../../shared/world/emergentWorldBehavior';
import type { ActorCollider } from '../../shared/movement/actorCollision';
import { NPC_PROFILES } from '../../shared/npc/npcDialogueRegistry';

export interface TiledWorldNpcEntity {
  id: string;
  labelVi: string;
  dialogueVi: string;
  role: string;
  tileX: number;
  tileY: number;
  texKey: string;
  body: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Container;
  emoteBadge: Phaser.GameObjects.Text;
  homeX: number;
  homeY: number;
  routine: NpcRoutineState;
  phase: number;
  lastWasNear: boolean;
  lastReactionId?: string;
  emoteUntilMs: number;
  greetHopUntilMs: number;
  lastAmbientEmoteAtMs: number;
}

export interface NpcTickContext {
  authority?: (id: string) => (LivingEntity & { reaction?: LivingReaction }) | undefined;
  playerX: number | null;
  playerY: number | null;
  playerPosture?: CouplePostureKind;
  isNight?: boolean;
  weatherKind?: string;
  activeDialogueNpcId?: string | null;
  partnerInSameRoom?: boolean;
  isTileBlocked?: (tx: number, ty: number) => boolean;
  canStepTile?: (fromTx: number, fromTy: number, toTx: number, toTy: number) => boolean;
  actorObstacles?: readonly ActorCollider[];
}

function npcAvatarForSpawn(id: string, role: string): AvatarConfig {
  const known = (NPC_PROFILES as Record<string, { avatarConfig: AvatarConfig } | undefined>)[id];
  if (known) return known.avatarConfig;
  if (role.includes('fish')) return NPC_PROFILES.ong_minh.avatarConfig;
  if (role.includes('bakery') || role.includes('cafe')) return NPC_PROFILES.co_lan.avatarConfig;
  if (role.includes('tool')) return NPC_PROFILES.chu_tu.avatarConfig;
  if (role.includes('mayor')) return NPC_PROFILES.thi_truong.avatarConfig;
  if (role.includes('forest')) return NPC_PROFILES.be_na.avatarConfig;
  return NPC_PROFILES.bac_hai.avatarConfig;
}

const IDLE_GLANCE_SEQ: readonly Direction[] = ['down', 'left', 'down', 'right', 'down'];

export function spawnTiledWorldNpcs(
  scene: Phaser.Scene,
  mapId: MapId,
  pushLayer: (obj: Phaser.GameObjects.GameObject) => void,
): TiledWorldNpcEntity[] {
  const parsed = getParsedTiledWorld(mapId);
  if (!parsed || parsed.npcSpawns.length === 0) return [];

  const npcs: TiledWorldNpcEntity[] = [];
  for (const [index, spawn] of parsed.npcSpawns.entries()) {
    const px = (spawn.tileX + 0.5) * TILE_SIZE;
    const py = (spawn.tileY + 0.85) * TILE_SIZE;
    const depth = Math.round(py);
    const shadow = placeSoftShadow(scene, px, py - 1, 14, 5, depth - 1, 0.4);
    const avatar = npcAvatarForSpawn(spawn.id, spawn.role);
    const texKey = ensurePhaserAvatarTexture(scene, avatar);
    const body = scene.add
      .sprite(px, py, texKey, getIdleFrameIndex('down'))
      .setOrigin(0.5, 0.88)
      .setDepth(depth);
    const labelText = spawn.labelVi ?? spawn.id;
    const label = createCompactNameTag(scene, px, py - 28, labelText, '#d8b46e');
    label.setDepth(9450);
    const emoteBadge = scene.add
      .text(px, py - 37, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '8px',
        color: '#ffeec2',
        backgroundColor: '#261a20cc',
        padding: { x: 3, y: 1 },
        resolution: 4,
      })
      .setOrigin(0.5, 1)
      .setDepth(9455)
      .setVisible(false);
    pushLayer(shadow);
    pushLayer(body);
    pushLayer(label);
    pushLayer(emoteBadge);

    const waypoints = buildWalkableNpcWaypoints(mapId, spawn.tileX, spawn.tileY, px, py);
    const phase = (index + 1) * 1.4;
    npcs.push({
      id: spawn.id,
      labelVi: labelText,
      dialogueVi: spawn.dialogueVi,
      role: spawn.role,
      tileX: spawn.tileX,
      tileY: spawn.tileY,
      texKey,
      body,
      shadow,
      label,
      emoteBadge,
      homeX: px,
      homeY: py,
      routine: createNpcRoutineState(px, py, waypoints, phase),
      phase,
      lastWasNear: false,
      emoteUntilMs: 0,
      greetHopUntilMs: 0,
      lastAmbientEmoteAtMs: 0,
    });
  }
  return npcs;
}

export function tickTiledWorldNpcs(
  scene: Phaser.Scene,
  npcs: readonly TiledWorldNpcEntity[],
  timeMs: number,
  dtSec: number,
  ctx?: NpcTickContext,
): void {
  const t = timeMs / 1000;
  for (const npc of npcs) {
    const authoritative = ctx?.authority?.(npc.id);
    if (ctx?.authority) {
      npc.body.setVisible(Boolean(authoritative));
      npc.shadow.setVisible(Boolean(authoritative));
      npc.label.setVisible(Boolean(authoritative));
      if (!authoritative) {
        npc.emoteBadge.setVisible(false);
        continue;
      }
      const { x, y, facing, activity } = authoritative;
      Object.assign(npc.routine, { x, y, facing, activity, moving: activity === 'wandering' });
    } else stepNpcRoutine(npc.routine, {
      nowMs: timeMs,
      dtSec,
      tilePx: TILE_SIZE,
      playerX: ctx?.playerX ?? null,
      playerY: ctx?.playerY ?? null,
      playerPosture: ctx?.playerPosture ?? 'none',
      isNight: Boolean(ctx?.isNight),
      weatherKind: ctx?.weatherKind ?? 'sunny',
      talkingToPlayer: ctx?.activeDialogueNpcId === npc.id,
      isTileBlocked: ctx?.isTileBlocked,
      canStepTile: ctx?.canStepTile,
      actorObstacles: ctx?.actorObstacles,
    });

    const isTalking = authoritative ? authoritative.activity === 'talking' : ctx?.activeDialogueNpcId === npc.id;
    const isNear = isTalking || npc.routine.activity === 'interacting';

    const greeting = authoritative?.reaction;
    if (greeting && greeting.id !== npc.lastReactionId) {
      npc.lastReactionId = greeting.id;
      npc.greetHopUntilMs = timeMs + 380;
      npc.emoteUntilMs = timeMs + 2400;
      npc.emoteBadge.setText(greeting.text ?? '👋');
    } else if (!authoritative && isNear && !npc.lastWasNear) {
      npc.greetHopUntilMs = timeMs + 380;
      npc.emoteUntilMs = timeMs + 2400;
      npc.emoteBadge.setText(
        ctx?.partnerInSameRoom ? '💕' : npc.routine.bubbleText || '👋',
      );
    } else if (
      !isNear &&
      !npc.routine.moving &&
      !ctx?.isNight &&
      timeMs - npc.lastAmbientEmoteAtMs > 9500 + Math.round(npc.phase * 1100)
    ) {
      npc.lastAmbientEmoteAtMs = timeMs;
      npc.emoteUntilMs = timeMs + 1600;
      npc.emoteBadge.setText(
        npc.role.includes('bakery') ? '🥐' : npc.role.includes('fish') ? '🐟' : npc.role.includes('mayor') ? '📜' : '♪',
      );
    }
    npc.lastWasNear = isNear;

    // Zelda Ocarina-of-Time style expressive gestures: rhythmic breathing bob, periodic glancing, greet hop, active chat nod
    const hopOffset =
      timeMs < npc.greetHopUntilMs
        ? -Math.sin(((npc.greetHopUntilMs - timeMs) / 380) * Math.PI) * 3.4
        : isTalking
          ? -Math.abs(Math.sin(t * 7.2 + npc.phase)) * 1.4
          : 0;
    const idleBob = npc.routine.moving ? 0 : Math.sin(t * 2.1 + npc.phase) * 0.55;
    const nx = npc.routine.x;
    const ny = npc.routine.y;
    const drawY = ny + idleBob + hopOffset;

    npc.body.setPosition(nx, drawY);
    npc.body.setDepth(Math.round(ny));
    const breatheScaleY = npc.routine.moving ? 1 : 1 + Math.sin(t * 2.4 + npc.phase) * 0.025;
    npc.body.setScale(1, breatheScaleY);
    npc.shadow.setPosition(nx, ny - 1);
    npc.shadow.setDepth(Math.round(ny) - 1);
    npc.label.setPosition(nx, drawY - 28);

    const idleFacing =
      !authoritative && !npc.routine.moving && !isNear && !isTalking && !ctx?.isNight
        ? IDLE_GLANCE_SEQ[Math.floor((timeMs + npc.phase * 1500) / 3100) % IDLE_GLANCE_SEQ.length]!
        : npc.routine.facing;

    if (npc.routine.moving) {
      const walkKey = avatarWalkAnimKey(npc.texKey, npc.routine.facing);
      if (scene.anims.exists(walkKey)) {
        if (!npc.body.anims.isPlaying || npc.body.anims.currentAnim?.key !== walkKey) {
          npc.body.play(walkKey, true);
        }
      } else {
        npc.body.stop();
        npc.body.setFrame(getIdleFrameIndex(npc.routine.facing));
      }
    } else {
      npc.body.stop();
      npc.body.setFrame(getIdleFrameIndex(idleFacing));
    }

    if (timeMs < npc.emoteUntilMs) {
      npc.emoteBadge.setPosition(nx, drawY - 37).setVisible(true);
    } else {
      npc.emoteBadge.setVisible(false);
    }
  }
}

export function nearestTiledNpc(
  npcs: readonly TiledWorldNpcEntity[],
  tileX: number,
  tileY: number,
  radiusTiles = 3.1,
): TiledWorldNpcEntity | null {
  let best: TiledWorldNpcEntity | null = null;
  let bestD = radiusTiles;
  for (const npc of npcs) {
    if (!npc.body.visible) continue;
    const curTx = npc.body ? npc.body.x / TILE_SIZE : npc.tileX + 0.5;
    const curTy = npc.body ? (npc.body.y - 2) / TILE_SIZE : npc.tileY + 0.5;
    const d = Math.hypot(tileX + 0.5 - curTx, tileY + 0.5 - curTy);
    if (d <= bestD) {
      bestD = d;
      best = npc;
    }
  }
  return best;
}
