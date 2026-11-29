import { AVATAR_DIRECTIONS, AVATAR_FRAME_COUNT, AVATAR_FRAME_HEIGHT, AVATAR_FRAME_WIDTH } from '../../game/art/worldAvatarCanvas';
import { OUTFIT_COLOR_OPTIONS, SKIN_TONE_OPTIONS } from '../../shared/avatar';
import { RANCH_FISHING_URL, fishingAtlasFrame, ranchFishingFrame } from '../../shared/art/ranchActionAtlas';
import { fishingReelMotion } from '../../shared/art/fishingReelMotion';
import type { Facing8 } from '../../shared/movement/facing8';
import type { AvatarConfig } from '../../shared/types';
import type { FishingLoadout, FishingLocation } from '../../shared/fishing/progression/catalog';
import type { FishingEncounter } from '../../shared/fishing/progression/encounter';
import type { FishingState } from '../../shared/fishing/progression/engine';
import { castAngles, fishingDirection, fishingGrip, fishingPose } from './fishingAnimation';
import { loadFishingAtlas, loadFishingAvatar, loadFishingImage } from './fishingAssets';

export const SCENE_WIDTH = 320;
export const SCENE_HEIGHT = 184;
const SURFACE = 68;
const BANKS: Record<FishingLocation, readonly [string, string, string, string]> = {
  meadow_pond: ['#d9e6be', '#91aa60', '#477e68', '#1c504e'],
  east_stream: ['#ceded0', '#738e62', '#498e91', '#254c63'],
  gull_bay: ['#e3e5cc', '#d6bb85', '#478a9d', '#194862'],
};

// Length, shaft tint and handle tint for each equipment SKU.
export const fishingRods: Record<FishingLoadout['rod'], readonly [number, string, string]> = {
  rod_basic: [25, '#b67749', '#684139'],
  rod_precision: [28, '#d6b78d', '#4f6c70'],
  rod_sturdy: [29, '#b18154', '#54433a'],
  rod_bamboo: [30, '#a8b66b', '#5e6143'],
  rod_heavy: [31, '#a9a7a0', '#51494e'],
  rod_coastal: [36, '#e2b28c', '#437c86'],
  rod_deep: [34, '#80b6bc', '#344d6b'],
  rod_crafted: [32, '#dfae68', '#84506c'],
};

type Rect = { x: number; y: number; w: number; h: number };
function blit(ctx: CanvasRenderingContext2D, source: CanvasImageSource, frame: Rect, x: number, y: number, scale = 1) {
  ctx.drawImage(source, frame.x, frame.y, frame.w, frame.h, Math.round(x), Math.round(y), frame.w * scale, frame.h * scale);
}

let scenery: Promise<readonly [HTMLImageElement | null, HTMLImageElement | null]> | undefined;

export async function loadFishingSceneArt(avatar: AvatarConfig, avatarSheet?: CanvasImageSource) {
  scenery ??= Promise.all([loadFishingImage(RANCH_FISHING_URL), loadFishingImage('/assets/unified/world-props.png')])
    .then((result) => {
      if (result.some((image) => !image)) scenery = undefined;
      return result;
    });
  const [[ranch, props], fish, body] = await Promise.all([
    scenery,
    loadFishingAtlas(),
    avatarSheet ?? loadFishingAvatar(avatar).catch(() => null),
  ]);
  return { ranch, fish, body, props };
}

export type FishingSceneArt = Awaited<ReturnType<typeof loadFishingSceneArt>>;

export function createFishingScene(
  ctx: CanvasRenderingContext2D, encounter: FishingEncounter, avatar: AvatarConfig, facing: Facing8,
) {
  const [sky, bank, water, deep] = BANKS[encounter.location];
  const direction = fishingDirection(facing);
  const side = direction === 'left' ? -1 : 1;
  const origin = side < 0 ? 274 : 46;
  const feet = 69;
  const [gripX, gripY] = fishingGrip[direction];
  const skin = SKIN_TONE_OPTIONS.find((option) => option.id === avatar.skinTone)?.baseHex ?? '#f5caa8';
  const sleeve = OUTFIT_COLOR_OPTIONS.find((option) => option.id === avatar.outfitColor)?.baseHex ?? '#8ead75';
  const [rodLength, shaft, handle] = fishingRods[encounter.equipment.rod];
  const avatarFrame = { x: AVATAR_DIRECTIONS.indexOf(direction) * AVATAR_FRAME_COUNT * AVATAR_FRAME_WIDTH,
    y: 0, w: AVATAR_FRAME_WIDTH, h: AVATAR_FRAME_HEIGHT };
  const tile = ranchFishingFrame('panel_water');
  const ripples = Array.from({ length: 6 }, (_, index) => ranchFishingFrame('water_ripple', index));
  const reed = { x: encounter.location === 'east_stream' ? 90 : 72, y: 50, w: 16, h: 16 };
  const lily = { x: 54, y: 50, w: 16, h: 16 };
  const backdrop = ctx.createLinearGradient(0, SURFACE, 0, SCENE_HEIGHT);
  backdrop.addColorStop(0, water);
  backdrop.addColorStop(1, deep);
  const artFrame = (art: FishingSceneArt | null, sku: string) => art?.fish?.manifest.frames[sku];
  let lastFightX: number | undefined;
  let lastFightY: number | undefined;

  return (state: FishingState, art: FishingSceneArt | null, time: number, terminalMs = 0, cancelled = false) => {
    const pose = fishingPose(state, terminalMs, cancelled);
    const activity = state.activity;
    const tension = activity?.mode === 'tension' ? activity.state : null;
    const tracking = activity?.mode === 'tracking' ? activity.state : null;
    const dive = activity?.mode === 'underwater' ? activity.state : null;
    const track = tracking?.fight ?? tension?.fight ?? dive?.fight;
    const underwater = Boolean(dive && state.phase === 'fight' && !cancelled);
    const reel = fishingReelMotion(tension?.progress ?? tracking?.progress ?? 0, time, state.controls.action);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, SCENE_WIDTH, SURFACE);
    ctx.fillStyle = bank;
    ctx.fillRect(0, SURFACE - 16, SCENE_WIDTH, 16);
    ctx.fillStyle = '#82664e';
    ctx.fillRect(origin - 22, SURFACE - 3, 44, 5);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, underwater ? 0 : SURFACE, SCENE_WIDTH, SCENE_HEIGHT);
    if (art?.ranch) {
      ctx.globalAlpha = underwater ? .14 : .28;
      for (let y = underwater ? 0 : SURFACE; y < SCENE_HEIGHT; y += 64) {
        for (let x = 0; x < SCENE_WIDTH; x += 64) blit(ctx, art.ranch, tile, x, y);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 8; i++) {
        const frame = ripples[(Math.floor(time / 112) + i) % ripples.length]!;
        ctx.globalAlpha = underwater ? .22 : .45;
        blit(ctx, art.ranch, frame, (83 * i + 46) % SCENE_WIDTH, (underwater ? 16 : 82) + (29 * i) % 85);
      }
      ctx.globalAlpha = 1;
    }

    if (!underwater && art?.props && encounter.location !== 'gull_bay') {
      for (const x of [6, 105, 228, 291]) blit(ctx, art.props, reed, x, SURFACE - 13);
      if (encounter.location === 'meadow_pond') {
        blit(ctx, art.props, lily, 124, 78);
        blit(ctx, art.props, lily, 259, 94);
      }
    }
    if (dive && underwater) {
      for (const obstacle of dive.obstacles) {
        ctx.fillStyle = obstacle.kind === 'weed' ? '#376b5a' : '#47575b';
        ctx.beginPath();
        ctx.ellipse(obstacle.x * SCENE_WIDTH, obstacle.y * SCENE_HEIGHT,
          obstacle.radius * SCENE_WIDTH, obstacle.radius * SCENE_HEIGHT, 0, 0, Math.PI * 2);
        ctx.fill();
        if (obstacle.kind === 'weed' && art?.props) {
          blit(ctx, art.props, reed, obstacle.x * SCENE_WIDTH - 8, obstacle.y * SCENE_HEIGHT - 13);
        }
        ctx.strokeStyle = '#91a681';
        ctx.stroke();
      }
    }

    const castFrame = Math.min(3, Math.floor(state.phaseTicks / 6));
    const casting = state.phase === 'cast';
    const bend = tension ? tension.tension : reel.bend * .55;
    const shake = pose === 'danger' ? Math.sin(time / 31) * 1.25 : 0;
    const lean = casting ? (castFrame - 1.5) * 1.15 : pose === 'pull' ? -2 : 0;
    const shoulderX = origin + gripX + lean * side;
    const shoulderY = feet + gripY;
    const handX = shoulderX + side * (casting ? castFrame + 1 : 2);
    const handY = shoulderY - (casting ? 3 : Math.round(reel.liftPx / 2));
    const angle = casting ? castAngles[castFrame]! : pose === 'lift' || pose === 'presentation' ? -1.28 : -.67 - bend * .2;
    const broken = pose === 'rod-break';
    const angleX = side * Math.cos(angle);
    const angleY = Math.sin(angle);
    const tipX = handX + angleX * rodLength;
    const tipY = handY + angleY * rodLength + bend * 8 + shake;

    if (!underwater && art?.body) {
      blit(ctx, art.body, avatarFrame, origin - AVATAR_FRAME_WIDTH + lean * side, feet - AVATAR_FRAME_HEIGHT * 2, 2);
      ctx.strokeStyle = sleeve;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(shoulderX - side * 2, shoulderY);
      ctx.lineTo(handX, handY);
      ctx.stroke();
      ctx.fillStyle = skin;
      ctx.fillRect(Math.round(handX) - 1, Math.round(handY) - 1, 3, 3);
    }
    if (!underwater && art?.body && !cancelled) {
      ctx.strokeStyle = shaft;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.quadraticCurveTo(handX + angleX * rodLength * .61, handY + angleY * rodLength * .65,
        broken ? handX + angleX * rodLength * .51 : tipX, broken ? handY + angleY * rodLength * .54 : tipY);
      ctx.stroke();
      if (broken) {
        ctx.beginPath();
        ctx.moveTo(tipX - 8 * side, tipY + 9 + terminalMs / 13);
        ctx.lineTo(tipX + 1 * side, tipY + 17 + terminalMs / 13);
        ctx.stroke();
      }
      ctx.fillStyle = handle;
      ctx.fillRect(Math.round(handX) - 2, Math.round(handY), 5, 3);
    }

    const progress = Math.min(1, Math.max(0, (state.phaseTicks - 10) / 23));
    const distance = 97 + state.castDistance * 106;
    const struggle = (track?.load ?? .17) * Math.sin(time / 96);
    let x = origin + side * (distance * (casting ? progress : 1) * (1 - reel.lineShorten * .6) + struggle * 10);
    let y = SURFACE + 31 + (state.phase === 'bite' ? 5 : 0);
    if (casting) y = tipY + (y - tipY) * progress - 52 * progress * (1 - progress);
    if (tracking) x = 62 + tracking.fish * 198;
    if (underwater && dive) {
      x = dive.hook.x * SCENE_WIDTH;
      y = dive.hook.y * SCENE_HEIGHT;
    }

    const followUp = state.phase === 'hook' && state.stageIndex > 0;
    if (followUp && lastFightX !== undefined && lastFightY !== undefined) {
      x = lastFightX;
      y = lastFightY;
    }
    if (state.phase === 'fight') {
      lastFightX = underwater && dive ? dive.fish.x * SCENE_WIDTH : x;
      lastFightY = underwater && dive ? dive.fish.y * SCENE_HEIGHT - 12 : y;
    }
    const fishOnLine = followUp || (state.phase === 'fight' && (tracking !== null || tension !== null));
    const swimFrame = artFrame(art, encounter.fish.sku + '_swim_0');
    const frameDuration = swimFrame?.durationMs ?? 105;
    const swim = artFrame(art, encounter.fish.sku + '_swim_' + Math.floor(time / frameDuration) % 4);
    const fish = swim ?? artFrame(art, encounter.fish.sku);
    const lift = Math.min(1, terminalMs / 420);
    const fishX = state.phase === 'landed' ? x + (origin + side * 32 - x) * lift : underwater && dive ? dive.fish.x * SCENE_WIDTH : x;
    const fishY = (state.phase === 'landed' ? y + (feet - 29 - y) * lift : underwater && dive ? dive.fish.y * SCENE_HEIGHT : y + 12)
      + 1.5 * Math.sin(time / 102);
    const fishFacing = fishOnLine ? -side : ((track?.direction ?? side) < 0 ? -1 : 1);
    const tilt = struggle * .22;
    const scale = swim ? 1 : 2;
    const hookX = fish?.hook && fishOnLine ? (fish.hook[0] - fish.pivot[0]) * scale : 0;
    const hookY = fish?.hook && fishOnLine ? (fish.hook[1] - fish.pivot[1]) * scale : 0;
    const lineX = fishOnLine ? Math.round(fishX) + fishFacing * (hookX * Math.cos(tilt) - hookY * Math.sin(tilt)) : x;
    const lineY = fishOnLine ? Math.round(fishY) + hookX * Math.sin(tilt) + hookY * Math.cos(tilt) : y;
    const terminal = state.phase === 'landed' || state.phase === 'escaped' || state.phase === 'equipment_failure';
    if (!cancelled && !terminal && (state.castCommitted || pose === 'flight') && (underwater || art?.body)) {
      const startX = underwater ? SCENE_WIDTH / 2 : tipX;
      const startY = underwater ? 0 : tipY;
      ctx.strokeStyle = tension?.zone === 'overload' ? '#edaa89' : '#eee9c4';
      ctx.lineWidth = .85;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo((startX + lineX) / 2, (startY + lineY) / 2 + (1 - bend) * 13, lineX, lineY);
      ctx.stroke();
    }

    if (art?.ranch && !underwater && !fishOnLine && !terminal && (state.castCommitted || pose === 'flight') && !cancelled) {
      const strip = pose === 'nibble' || pose === 'bite' ? 'bobber_bite' : 'bobber_float';
      blit(ctx, art.ranch, fishingAtlasFrame(strip, time), x - 8, y - 8);
      if (pose === 'landing' || pose === 'nibble') {
        blit(ctx, art.ranch, fishingAtlasFrame('fishing_spot_bubbles', time), x - 8, y - 4);
      }
    }

    if (fish && art?.fish && !cancelled && (state.phase === 'fight' || followUp || state.phase === 'landed' || pose === 'escape')) {
      if (state.phase === 'landed' && encounter.fish.rarity === 'legendary') {
        ctx.fillStyle = '#ffe6a044';
        ctx.fillRect(Math.round(fishX) - 18, Math.round(fishY) - 17, 36, 33);
      }
      ctx.save();
      ctx.translate(Math.round(fishX), Math.round(fishY));
      ctx.scale(fishFacing, 1);
      ctx.rotate(tilt);
      blit(ctx, art.fish.image, fish.frame, -fish.pivot[0] * scale, -fish.pivot[1] * scale, scale);
      ctx.restore();
    }
    const splash = artFrame(art, 'jump_' + Math.min(3, Math.floor((terminal ? terminalMs : state.phaseTicks * 16.67) / 72)));
    if (splash && art?.fish && ((pose === 'landing' && !underwater) || pose === 'escape' || pose === 'line-break')) {
      blit(ctx, art.fish.image, splash.frame, x - splash.pivot[0], y - splash.pivot[1]);
    }
    if (underwater) {
      ctx.strokeStyle = '#e6c695';
      ctx.beginPath();
      ctx.arc(x + 2, y + 1, 2.2, 0, Math.PI * 1.5);
      ctx.stroke();
    }
    return pose;
  };
}
