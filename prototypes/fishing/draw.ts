import type { FishingFrenzyArtBundle } from '../../src/shared/donor/fishing-frenzy/fishingFrenzyArt';
import type { FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import type { FishingState } from '../../src/shared/fishing/progression/engine';

export function drawWater(
  ctx: CanvasRenderingContext2D, encounter: FishingEncounter, state: FishingState,
  art: FishingFrenzyArtBundle | null, motionSeconds: number,
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.imageSmoothingEnabled = false;
  const underwater = state.activity?.mode === 'underwater' ? state.activity.state : null;
  const tension = state.activity?.mode === 'tension' ? state.activity.state : null;
  const tracking = state.activity?.mode === 'tracking' ? state.activity.state : null;
  const coast = encounter.location === 'gull_bay';
  const top = underwater ? 0 : 68;
  const seconds = motionSeconds;
  ctx.fillStyle = coast ? '#496c73' : '#5c8179';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#d1c494';
  ctx.fillRect(0, top - 8, w, 10);
  const gradient = ctx.createLinearGradient(0, top, 0, h);
  gradient.addColorStop(0, coast ? '#378586' : '#437f76');
  gradient.addColorStop(1, '#112c38');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, top, w, h - top);

  for (let n = 0; n < 45; n++) {
    const x = ((n * 197) % w + Math.round(seconds * (3 + n % 4))) % w;
    const y = top + 5 + ((n * 73) % (h - top - 9));
    ctx.fillStyle = n % 4 ? '#86c3ad25' : '#b8e5bb48';
    ctx.fillRect(x, y, 9 + (n % 5) * 5, 2);
    if (n % 4 === 0) ctx.fillRect(x + 5, y + 4, 10, 1);
  }

  const fighting = state.phase === 'fight';
  const floatX = 165 + state.castDistance * 230;
  const floatY = top + 49 + Math.round(2 * Math.sin(seconds * 5))
    + (state.phase === 'bite' ? 15 : state.phase === 'nibble' ? 5 : 0);
  let endX = floatX;
  let endY = floatY;
  let fishX = floatX;
  let fishY = floatY + 29;
  if (underwater) {
    endX = underwater.hook.x * w;
    endY = underwater.hook.y * h;
    fishX = underwater.fish.x * w;
    fishY = underwater.fish.y * h;
    for (const obstacle of underwater.obstacles) {
      ctx.fillStyle = obstacle.kind === 'rock' ? '#4c5b5b' : '#246855';
      ctx.strokeStyle = obstacle.kind === 'rock' ? '#a4aa85' : '#76aa76';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(obstacle.x * w, obstacle.y * h, obstacle.radius * w, obstacle.radius * h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const x = obstacle.x * w;
      const y = obstacle.y * h;
      ctx.fillStyle = '#ceead44d';
      ctx.fillRect(x - 9, y - 6, 12, 2);
      ctx.fillRect(x + 3, y + 5, 10, 2);
    }
  } else if (tension) {
    fishX = 135 + (1 - tension.progress) * 168 + Math.sin(seconds * (3 + tension.fight.load * 8)) * (8 + 30 * tension.fight.load);
    fishY = top + 75 + (tension.fight.phase === 'dive' ? 48 : 0) + Math.sin(seconds * 4) * 6;
    endX = fishX;
    endY = fishY;
  } else if (tracking) {
    fishX = w * (.11 + tracking.fish * .75);
    fishY = top + 85 + Math.sin(seconds * 4) * 8;
    endX = fishX;
    endY = fishY;
  }

  if (art && !underwater) {
    const fisher = fighting || state.phase === 'hook' ? art.fisherReel : state.phase === 'cast' ? art.fisherCast : art.fisherIdle;
    ctx.drawImage(fisher, 12, 10, 88, 75);
  }
  if (state.castCommitted && state.phase !== 'escaped' && state.phase !== 'equipment_failure') {
    const rodX = underwater ? w / 2 : 46;
    const rodY = underwater ? 0 : 27;
    const overloadJitter = tension?.zone === 'overload' ? Math.sin(seconds * 52) * (1.5 + tension.lineLoad * 3) : 0;
    ctx.strokeStyle = tension?.zone === 'overload' ? '#ff6f59' : tension?.zone === 'slack' ? '#8ec0d6' : tension ? '#d9f2b3' : '#e9ebbbbd';
    ctx.lineWidth = tension?.zone === 'overload' ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(rodX, rodY);
    const sag = tension?.zone === 'slack' ? Math.max(rodY, endY) + 26 : Math.max(rodY, endY) - (tension?.tension ?? .25) * 62 + overloadJitter;
    ctx.quadraticCurveTo((endX + rodX) / 2, sag, endX, endY);
    ctx.stroke();
    if (!underwater && art && !fighting) ctx.drawImage(art.bobber, floatX - 9, floatY - 9, 18, 18);
    if (underwater) {
      ctx.strokeStyle = underwater.contactCooldown ? '#ffa686' : '#f8e8bd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(endX + 3, endY, 3, 0, Math.PI * 1.65);
      ctx.stroke();
    }
  }

  if (art && (fighting || state.phase === 'landed' || underwater)) {
    const fish = art.fishSprites.get(encounter.fish.spriteUrl);
    const landed = state.phase === 'landed';
    const x = landed ? w / 2 : fishX;
    const y = landed ? h * .46 : fishY;
    const size = landed ? 94 : 41 + Math.min(39, encounter.sizeCm * .27);
    if (fish) {
      const fishHeight = size * fish.naturalHeight / fish.naturalWidth;
      const direction = tension?.fight.direction ?? tracking?.fight.direction ?? underwater?.fight.direction ?? 1;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(direction, 1);
      ctx.rotate(Math.sin(seconds * 6) * (tension?.fight.load ?? .12) * .2);
      ctx.drawImage(fish, -size / 2, -fishHeight / 2, size, fishHeight);
      ctx.restore();
    }
  }
  if (state.phase === 'equipment_failure' && !underwater) {
    if (state.failure === 'line_snap') {
      ctx.strokeStyle = '#ff9a85';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(46, 27);
      ctx.quadraticCurveTo(88, 66, 122, 58);
      ctx.stroke();
    } else if (state.failure === 'rod_break') {
      ctx.strokeStyle = '#ffc17a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(40, 21); ctx.lineTo(52, 33);
      ctx.moveTo(52, 21); ctx.lineTo(40, 33);
      ctx.stroke();
    }
  }
  if (state.phase === 'bite' || state.phase === 'nibble' || state.phase === 'landed' || tension?.fight.phase === 'warning'
      || tension?.fight.phase === 'struggle' || tension?.fight.phase === 'dive' || tension?.fight.phase === 'final') {
    const x = state.phase === 'landed' ? w / 2 : endX;
    const y = state.phase === 'landed' ? h * .45 : endY;
    const phase = (seconds * 1.6) % 1;
    ctx.strokeStyle = state.phase === 'bite' ? '#f8e6ac' : '#b3e6bd';
    ctx.globalAlpha = 1 - phase * .85;
    ctx.beginPath();
    ctx.ellipse(x, y, 10 + phase * 25, 4 + phase * 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
