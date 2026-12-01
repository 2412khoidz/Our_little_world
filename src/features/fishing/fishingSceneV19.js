// Visual source is the owner's v19 scene. No independent gameplay state.
import { AVATAR_DIRECTIONS, AVATAR_FRAME_COUNT, AVATAR_FRAME_HEIGHT, AVATAR_FRAME_WIDTH } from '../../game/art/worldAvatarCanvas';
import { OUTFIT_COLOR_OPTIONS, SKIN_TONE_OPTIONS } from '../../shared/avatar';
import { fishingAtlasFrame, ranchFishingFrame } from '../../shared/art/ranchActionAtlas';
import { fishingReelMotion } from '../../shared/art/fishingReelMotion';
import { clamp } from '../../shared/fishing/progression/encounter';
import { FISHING_V21 } from '../../shared/fishing/progression/career';
import { RODS } from '../../shared/fishing/progression/catalog';
import { FISH_MANEUVER_RESPONSE, FISH_MANEUVER_WARNING } from '../../shared/fishing/progression/fishManeuver';
import { sideRandom } from '../../shared/fishing/progression/sidePressure';
import { castAngles, fishingDirection, fishingGrip, fishingPose } from './fishingAnimation';
import { fishingRods } from './fishingScene';
export const SIDE_SCENE_HEIGHT = 224;
const SURFACE = 68;
function blit(ctx, source, frame, x, y, scale = 1) {
  ctx.drawImage(source, frame.x, frame.y, frame.w, frame.h, Math.round(x), Math.round(y), frame.w * scale, frame.h * scale);
}
const BANKS = {
  meadow_pond: ['#d9e6be', '#91aa60', '#477e68', '#1c504e'],
  east_stream: ['#ceded0', '#738e62', '#498e91', '#254c63'],
  gull_bay: ['#e3e5cc', '#d6bb85', '#478a9d', '#194862'],
};
const BANK_PROPS = {
  meadow_pond: [['pebble', 11, 66], ['driftwood', 116, 65], ['pebble', 239, 65], ['seaweed_rock', 291, 79]],
  east_stream: [['seaweed_rock', 8, 77], ['pebble', 128, 62], ['seaweed_rock', 182, 75], ['pebble', 244, 65]],
  gull_bay: [['driftwood', 110, 64], ['seaweed_rock', 158, 74], ['pebble', 244, 66]],
};
function createSideScene(ctx, e) {
  const [, bank, water, deep] = BANKS[e.location];
  const tile = ranchFishingFrame('panel_water'), ripples = Array.from({ length: 6 }, (_, i) => ranchFishingFrame('water_ripple', i));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let prev = null, trail = [], drops = [], clock = 0, last = 0, stamp = 0, rod = 0, flash = -1e6, bodyLean = 0, reelClock = 0;
  const W = 320, H = 224, px = q => 160 + q.x * 139, py = q => 183 - q.z * 142;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, deep);
  grad.addColorStop(1, water);
  const sprite = (art, key, x, y, scale = 1, frame = 0) => { const a = art?.fish; const f = a?.manifest.frames[key] ?? a?.manifest.frames[key + '_' + frame]; if (f)
    blit(ctx, a.image, f.frame, x - f.pivot[0] * scale, y - f.pivot[1] * scale, scale); };
  const box = (x, y, w, h, fill, stroke) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
  } };
  const text = (str, x, y, color = '#f8edd0', align = 'left', size = 9) => { ctx.fillStyle = color; ctx.font = `bold ${size}px system-ui,sans-serif`; ctx.textAlign = align; ctx.fillText(str, x, y); ctx.textAlign = 'left'; };
  return (state, art, now, terminalMs = 0, cancelled = false) => {
    const q = state.activity?.mode === 'side' ? state.activity.state : null, fighting = state.phase === 'fight', landed = state.phase === 'landed', escape = state.phase === 'escaped';
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt * (q ? (e.version >= FISHING_V21 && q.stamina <= 0 ? 1 : 4 + Math.abs(q.vx) * 12) : 4);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Actual OLW atlas water texture and shore decorations.
    if (art?.ranch) {
      ctx.globalAlpha = .20;
      for (let x = 0; x < W; x += 64)
        for (let y = 0; y < 200; y += 64)
          blit(ctx, art.ranch, tile, x, y);
      ctx.globalAlpha = .36;
      for (let i = 0; i < 11; i++)
        blit(ctx, art.ranch, ripples[(Math.floor(now / 130) + i) % 6], (i * 83 + 17) % 310, 32 + (i * 39) % 151);
      ctx.globalAlpha = 1;
    }
    // Visible hazard shallows at both outer edges.
    for (const side of [-1, 1]) {
      const x = side < 0 ? 0 : 266;
      box(x, 43, 54, 102, '#527b663c');
      for (let i = 0; i < 5; i++) {
        const sx = side < 0 ? 8 + i % 2 * 16 : 310 - i % 2 * 18, sy = 53 + i * 22;
        sprite(art, i % 2 ? 'seaweed_rock' : 'kelp', sx, sy, 1.25, Math.floor(now / 180 + i) % 4);
        sprite(art, 'seagrass', sx + side * 9, sy + 6, 1, Math.floor(now / 180 + i) % 4);
      }
    }
    box(0, 197, 320, 27, bank);
    box(0, 194, 320, 4, '#b8bc80');
    box(0, 199, 320, 3, '#6d7953');
    // Dock, seen from above, uses original wooden tiles with subtle plank detail.
    box(126, 176, 68, 48, '#6b4c36');
    for (let y = 178; y < 224; y += 8) {
      box(129, y, 62, 7, y % 16 === 2 ? '#b58958' : '#aa7e50');
      box(130, y, 60, 1, '#d6ad78');
    }
    for (const x of [128, 188]) {
      box(x, 176, 5, 45, '#82613e');
      box(x, 176, 5, 5, '#d6b17c');
    }
    let fx = q ? px(q) : 160, fy = q ? py(q) : 97;
    if (landed) {
      const a = Math.min(1, terminalMs / 440);
      fx += (160 - fx) * a;
      fy += (185 - fy) * a - 38 * Math.sin(a * Math.PI);
    }
    if (escape) {
      const a = Math.min(1, terminalMs / 480);
      fx += ((q?.dir ?? 1) * 48) * a;
      fy -= 24 * a;
    }
    // State-driven wake and short, pixelated spray. No decorative motion when idle.
    if (fighting && q) {
      if (prev && q.cycle !== prev.cycle)
        flash = now;
      if (!reduced && (e.version < FISHING_V21 || q.stamina > 0) && now - stamp > 65) {
        stamp = now;
        trail.push({ x: fx, y: fy, t: now });
        if (Math.abs(q.vx) > .24 || q.good > .8) {
          for (let i = 0; i < 3; i++) {
            const a = sideRandom(e.seed, q.t + i * 19), b = sideRandom(e.seed, q.t + i * 31 + 9);
            drops.push({ x: fx, y: fy, t: now, vx: -q.vx * 55 + (a - .5) * 28, vy: -8 - b * 34 });
          }
        }
      }
      prev = q;
    }
    trail = trail.filter(a => now - a.t < 520);
    drops = drops.filter(a => now - a.t < 430);
    if (!reduced) {
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i], age = (now - b.t) / 520;
        ctx.globalAlpha = (1 - age) * .45;
        ctx.strokeStyle = '#c7f1e7';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + 4);
        ctx.lineTo(b.x, b.y + 4);
        ctx.stroke();
      }
      for (const d of drops) {
        const a = (now - d.t) / 1000;
        ctx.globalAlpha = 1 - a / .43;
        box(Math.round(d.x + d.vx * a), Math.round(d.y + d.vy * a + 70 * a * a), 2, 1, '#d4f4e8');
      }
      ctx.globalAlpha = 1;
    }
    // Avatar faces water, rod tip follows the chosen side, line stays attached to fish.
    rod = q ? q.rod : 0;
    const avatarFrame = { x: AVATAR_DIRECTIONS.indexOf('up') * AVATAR_FRAME_COUNT * AVATAR_FRAME_WIDTH, y: 0, w: AVATAR_FRAME_WIDTH, h: AVATAR_FRAME_HEIGHT };
    const pull = q ? Math.max(q.good * .7, q.load * .85, q.risk * .6) : 0;
    bodyLean += (rod * (3 + 5 * pull) - bodyLean) * (1 - Math.exp(-12 * dt));
    if (!reduced && q?.good > .55)
      reelClock += dt * (2.1 + 2 * q.good);
    if (art?.body) {
      ctx.save();
      ctx.translate(Math.round(bodyLean), 0);
      blit(ctx, art.body, avatarFrame, 160 - AVATAR_FRAME_WIDTH, 212 - AVATAR_FRAME_HEIGHT * 2, 2);
      ctx.restore();
    }
    const hx = 160 + bodyLean + rod * 5, hy = 191, tx = hx + rod * 44, ty = 153 + Math.abs(rod) * 8 + (q ? Math.abs(q.vx) * 4 + pull * 8 : 0);
    const shaftColor = ({ rod_basic: '#dfb675', rod_precision: '#d4bcf3', rod_bamboo: '#b6d8bc', rod_heavy: '#e5bd72', rod_swift: '#b9d8ef', rod_deep: '#9ed0c5', rod_coral: '#efab94', rod_crafted: '#e5bd72' }[e.equipment.rod] ?? '#dfb675');
    ctx.strokeStyle = '#67452d';
    ctx.lineWidth = RODS[e.equipment.rod].power > .65 ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(hx + rod * (20 + pull * 14), hy - 30 - pull * 6, tx, ty);
    ctx.stroke();
    ctx.strokeStyle = shaftColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    box(Math.round(hx) - 3, hy - 2, 7, 5, "#4d5852");
    box(Math.round(hx) - 2, hy - 1, 4, 3, "#c0bc91");
    const a = reelClock * 2 * Math.PI;
    box(Math.round(hx + 3 + 3 * Math.cos(a)), Math.round(hy + 1 + 3 * Math.sin(a)), 2, 2, "#f0d6a3");
    if (q && !landed && !escape) {
      ctx.strokeStyle = Math.max(q.risk, q.load ?? 0, q.gripLoss ?? 0) > .75 ? '#f1a17c' : q.good > .66 ? '#f9e4aa' : '#d7e4d3';
      ctx.lineWidth = q.good > .65 ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo((tx + fx) / 2 + 8 * (1 - q.good) * q.dir, (ty + fy) / 2 + 9 * (1 - q.good), fx, fy);
      ctx.stroke();
    }
    if (q && fighting) {
      ctx.save();
      ctx.globalAlpha = .22;
      ctx.fillStyle = '#123b46';
      ctx.beginPath();
      ctx.ellipse(fx + 2, fy + 5, 12 + q.z * 4, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (!reduced && (e.version < FISHING_V21 || q.stamina > 0)) {
        const speed = Math.min(1, Math.abs(q.vx) * 1.8), d = q.vx < 0 ? 1 : -1;
        ctx.globalAlpha = .34 + .30 * speed;
        for (let i = 0; i < 3; i++) {
          const wx = Math.round(fx + d * (10 + i * 5)), wy = Math.round(fy + 4 + i * 2);
          box(wx, wy, Math.round(4 + speed * 8), 1, i % 2 ? '#b6e8d7' : '#eff1ca');
        }
        ctx.globalAlpha = 1;
      }
    }
    if (q) {
      const a = art?.fish;
      const frame = a?.manifest.frames[e.fish.sku + '_swim_' + Math.floor(clock) % 4] ?? a?.manifest.frames[e.fish.sku];
      if (frame) {
        const scale = { salmon: 1.25, trout: 1.35, tuna: 1.65, bullShark: 2.0 }[e.fish.sku] ?? 1.5;
        ctx.save();
        ctx.globalAlpha = escape ? Math.max(0, 1 - terminalMs / 500) : 1;
        ctx.translate(Math.round(fx), Math.round(fy));
        ctx.scale(q.vx < -.035 ? -1 : 1, 1);
        ctx.rotate(Math.max(-.22, Math.min(.22, -q.vz * .7)));
        blit(ctx, a.image, frame.frame, -frame.pivot[0] * scale, -frame.pivot[1] * scale, scale);
        ctx.restore();
      }
      if (fighting && q.warning) {
        const dir = q.next;
        const ax = fx + dir * 23, ay = fy - 13;
        const k = reduced ? 1 : .7 + .3 * Math.sin(now / 85);
        ctx.globalAlpha = k;
        text(dir < 0 ? '‹' : '›', ax, ay, '#ffe3a1', 'center', 18);
        ctx.globalAlpha = 1;
      }
      if (fighting && now - flash < 200 && !reduced)
        sprite(art, 'jump_' + Math.min(3, Math.floor((now - flash) / 60)), fx, fy, 1);
    }
    // Small physical distance-to-bank indicator and action help; no tracking window.
    if (fighting) {
      const correct = q.good > .65;
      box(68, 165, 184, 12, '#173b46c9', '#b6c6aa');
      box(70, 167, Math.round(180 * q.progress), 8, '#82bc83');
      text('VỀ BỜ', 160, 174, '#fff4d0', 'center', 8);
      text('◀ GHÌM TRÁI', 12, 218, rod < -.3 ? '#fff0a0' : '#f0dcc1', 'left', 9);
      text('GHÌM PHẢI ▶', 308, 218, rod > .3 ? '#fff0a0' : '#f0dcc1', 'right', 9);
      if (correct) {
        text('ĐANG THU DÂY', 160, 35, '#c4f2b0', 'center', 9);
      }
      else if (Math.abs(rod) < .15) {
        text('Ghìm ngược hướng cá', 160, 35, '#f8ead0', 'center', 9);
      }
    }
    else if (state.phase === 'prepare') {
      text('Ghìm cần ngược hướng cá chạy', 160, 91, '#fff2ca', 'center', 12);
      text('Giữ ← / → hoặc chạm trái / phải', 160, 108, '#e3e8d2', 'center', 10);
    }
    ctx.restore();
    return fishingPose(state, terminalMs, cancelled);
  };
}
function createStandardScene(ctx, encounter, avatar, facing) {
  const [sky, bank, water, deep] = BANKS[encounter.location];
  const direction = fishingDirection(facing) === 'left' ? 'left' : 'right';
  const side = direction === "left" ? -1 : 1;
  const origin = side < 0 ? 274 : 46;
  const feet = 69;
  const [gripX, gripY] = fishingGrip[direction];
  const skin = SKIN_TONE_OPTIONS.find((option) => option.id === avatar.skinTone)?.baseHex ?? "#f5caa8";
  const sleeve = OUTFIT_COLOR_OPTIONS.find((option) => option.id === avatar.outfitColor)?.baseHex ?? "#8ead75";
  const [rodLength, shaft, handle] = fishingRods[encounter.equipment.rod];
  const avatarFrame = {
    x: AVATAR_DIRECTIONS.indexOf(direction) * AVATAR_FRAME_COUNT * AVATAR_FRAME_WIDTH,
    y: 0,
    w: AVATAR_FRAME_WIDTH,
    h: AVATAR_FRAME_HEIGHT
  };
  const tile = ranchFishingFrame("panel_water");
  const ripples = Array.from({ length: 6 }, (_, index) => ranchFishingFrame("water_ripple", index));
  const reed = {
    x: encounter.location === "east_stream" ? 90 : 72,
    y: 50,
    w: 16,
    h: 16
  };
  const lily = {
    x: 54,
    y: 50,
    w: 16,
    h: 16
  };
  const horizon = ctx.createLinearGradient(0, 0, 0, SURFACE);
  horizon.addColorStop(0, encounter.environment.light === "dusk" ? "#b4bf9c" : "#b2d3bd");
  horizon.addColorStop(1, sky);
  const backdrop = ctx.createLinearGradient(0, SURFACE, 0, 184);
  backdrop.addColorStop(0, water);
  backdrop.addColorStop(1, deep);
  const artFrame = (art, sku) => art?.fish?.manifest.frames[sku];
  const sceneryStamp = (art, id, x, y, time = 0, scale = 1) => {
    if (!art?.fish)
      return;
    const first = artFrame(art, id);
    const strip = first ? void 0 : artFrame(art, id + "_0");
    const sprite = first ?? (strip && artFrame(art, id + "_" + Math.floor(time / strip.durationMs) % 4));
    if (sprite)
      blit(ctx, art.fish.image, sprite.frame, x - sprite.pivot[0] * scale, y - sprite.pivot[1] * scale, scale);
  };
  let lastFightX;
  let lastFightY;
  let visualSurge = "", surgeAt = 0, visualFish = null, prevTime = 0;
  // All of this state is cosmetic; never fed into the encounter simulation.
  let pullPose = 0, bendVisual = 0, swimClock = 0, lastWake = -1e6;
  let visualTick = -1, terminalAnchor = null, splashAt = -1e6, wasAir = false;
  const wake = [];
  // V6: action-driven, bounded cosmetic particles and winding rhythm.
  let winding = 0, pressAt = -1e6, lastPullBeat = -1, impactAt = -1e6, lastSpray = -1e6, prevHeld = false, camera = 0, pullWork = 0, oldProgress = null;
  const spray = [];
  // V7: visual event envelopes. No writes to encounter, controls or simulation.
  const bursts = [];
  let lastEventPhase = '', lastSurge = '', lastMilestone = 0, eventAt = -1e6, eventPower = 0, eventKind = '', releaseAt = -1e6;
  let lastFishPos = null, trail = [], lastTrail = -1e6, lastEffort = 0;
  const rarityPower = { common: .72, uncommon: .85, rare: 1, epic: 1.12, legendary: 1.24 }[encounter.fish.rarity] ?? 1;
  function emitBurst(x, y, at, power, kind, dir, seed) {
    const count = Math.min(30, Math.round((kind === 'landing' ? 24 : kind === 'surge' ? 23 : 14) * power));
    for (let i = 0; i < count; i++) {
      const u = cosmetic(seed + i * 13 + 1), v = cosmetic(seed + i * 13 + 5), w = cosmetic(seed + i * 13 + 7);
      const velocity = (16 + u * 55) * power;
      bursts.push({ x, y, t: at, vx: (kind === 'pull' ? dir * (.3 + u) : u - .5) * velocity * 1.7, vy: -(22 + v * 57) * power, life: 380 + w * 420, size: u > .78 ? 3 : u > .36 ? 2 : 1, kind });
    }
    if (bursts.length > 110)
      bursts.splice(0, bursts.length - 110);
  }
  const sat = (v) => Math.max(0, Math.min(1, v));
  const ease = (v) => { v = sat(v); return v * v * (3 - 2 * v); };
  const dampVisual = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const cosmetic = (n) => { const r = Math.sin(n * 91.731 + encounter.seed * 0.00013) * 43758.5453; return r - Math.floor(r); };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let otherMode = '', otherTick = -1, otherX = 0, otherY = 0, otherLastX = null, otherLastY = null, otherDir = 1, otherV = 0, otherHit = -1e6, otherResult = '', otherCD = 0, otherInside = false, otherLatched = false, otherP = 0, otherW = 0, otherStamp = -1e6, otherClock = 0, otherLean = 0, otherAnchor = null;
  const otherDrops = [], otherTrail = [];
  function otherSplash(x, y, t, p, dir, seed) { if (reduced)
    return; for (let i = 0; i < Math.round(7 + 14 * p); i++) {
    const u = cosmetic(seed + i * 17), v = cosmetic(seed + i * 23 + 8);
    otherDrops.push({ x, y, t, vx: dir * (12 + u * 42) + (v - .5) * 42, vy: -20 - v * 55 * p, life: 300 + u * 280, size: u > .7 ? 2 : 1 });
  } if (otherDrops.length > 90)
    otherDrops.splice(0, otherDrops.length - 90); }
  function pixelRail(x, y, w, h, p, color) { ctx.fillStyle = '#122d3b'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2); ctx.fillStyle = '#3f6572'; ctx.fillRect(x, y, w, h); ctx.fillStyle = color; ctx.fillRect(x, y, Math.round(w * sat(p)), h); if (p > 0) {
    ctx.fillStyle = '#f3e8bd';
    ctx.fillRect(x, y, Math.round(w * sat(p)), 1);
  } }
  return (state, art, time, terminalMs = 0, cancelled = false) => {
    const pose = fishingPose(state, terminalMs, cancelled);
    const activity = state.activity;
    const raw = activity?.mode === 'surge' ? activity.state : null;
    const tension = raw ? { rb: raw, progress: clamp(raw.progress / 100), tension: clamp(raw.tension / 100), stamina: 1 - raw.fatigue,
      fight: { phase: raw.surge === 'active' ? 'struggle' : raw.surge === 'telegraph' ? 'warning' : 'calm', load: raw.surge === 'active' ? .92 : .24 } } : null;
    const tracking = null;
    const dive = activity?.mode === "underwater" ? activity.state : null;
    const track = tracking?.fight ?? tension?.fight ?? dive?.fight;
    const underwater = Boolean(dive && state.phase === "fight" && !cancelled);
    const precision = null;
    const relaxed = activity?.mode === 'relaxed' ? activity : null;
    const otherFight = state.phase === 'fight' && !cancelled && !!(tracking || precision || relaxed || dive);
    const otherProgress = tracking?.progress ?? precision?.bar.progress ?? relaxed?.progress ?? dive?.capture ?? 0;
    const reel = fishingReelMotion(tension?.progress ?? otherProgress, time, state.controls.action);
    const donorFight = !!tension?.rb && state.phase === "fight";
    const surge = donorFight ? tension.rb.surge : "";
    if (surge !== visualSurge) {
      visualSurge = surge;
      surgeAt = time;
    }
    const age = Math.max(0, (time - surgeAt) / 1000);
    const fatigue = donorFight && tension.stamina <= 0;
    const active = surge === "active", warning = surge === "telegraph";
    const wobble = reduced ? 0 : Math.sin(age * 24);
    const dt = Math.min(.05, Math.max(0, (time - prevTime) / 1000));
    prevTime = time;
    if (state.tick < visualTick || cancelled || (state.phase === 'prepare' && visualFish)) {
      visualFish = null;
      terminalAnchor = null;
      wake.length = 0;
      wasAir = false;
      splashAt = -1e6;
      lastWake = -1e6;
      pullPose = 0;
      bendVisual = 0;
      winding = 0;
      pressAt = -1e6;
      lastPullBeat = -1;
      impactAt = -1e6;
      lastSpray = -1e6;
      prevHeld = false;
      camera = 0;
      pullWork = 0;
      oldProgress = null;
      spray.length = 0;
      bursts.length = 0;
      trail.length = 0;
      lastFishPos = null;
      lastTrail = -1e6;
      lastEventPhase = '';
      lastSurge = '';
      lastMilestone = 0;
      eventAt = -1e6;
      eventPower = 0;
      eventKind = '';
      releaseAt = -1e6;
      lastEffort = 0;
    }
    visualTick = state.tick;
    if (state.tick < otherTick || cancelled || state.phase === 'prepare' || (otherFight && otherMode !== activity.mode)) {
      otherMode = '';
      otherLastX = null;
      otherLastY = null;
      otherV = 0;
      otherHit = -1e6;
      otherResult = '';
      otherCD = 0;
      otherInside = false;
      otherLatched = false;
      otherP = 0;
      otherW = 0;
      otherStamp = -1e6;
      otherClock = 0;
      otherLean = 0;
      otherAnchor = null;
      otherDrops.length = 0;
      otherTrail.length = 0;
    }
    otherTick = state.tick;
    if (otherFight) {
      otherMode = activity.mode;
      const inside = tracking && Math.abs(tracking.fish - tracking.center) <= tracking.width / 2;
      const hitNow = precision?.result && precision.cooldown > otherCD;
      if (hitNow) {
        otherHit = time;
        otherResult = precision.result;
      }
      if (tracking && inside && !otherInside) {
        otherHit = time;
        otherResult = 'lock';
      }
      if (dive?.latched && !otherLatched) {
        otherHit = time;
        otherResult = 'hook';
      }
      if (relaxed && Math.floor(otherProgress * 4) > Math.floor(otherP * 4)) {
        otherHit = time;
        otherResult = 'pull';
      }
      otherInside = !!inside;
      otherLatched = !!dive?.latched;
      otherCD = precision?.cooldown ?? 0;
      otherP = otherProgress;
      otherClock += dt * (tracking ? 1.2 + Math.min(2, Math.abs(otherV) / 90) : dive ? 1.05 : relaxed ? .65 : 1.05);
      otherW += dt * (relaxed ? 1.1 : state.controls.action ? 2.0 : .3);
      otherLean = dampVisual(otherLean, relaxed ? .72 : tracking ? inside ? .88 : state.controls.action ? .65 : .12 : precision ? Math.exp(-Math.max(0, time - otherHit) / 240) : 0, 12, dt);
    }
    const otherPulse = otherFight && !reduced ? Math.exp(-Math.max(0, time - otherHit) / (precision ? 230 : 190)) : 0;
    const otherCrank = otherFight && !reduced ? (1 - Math.cos(otherW * Math.PI * 2)) * .5 * otherLean : 0;
    const pp = precision?.pump;
    const pumpAge = Math.max(0, time - otherHit), pumpGood = precision && otherResult !== "miss" && pumpAge < 560;
    const pumpLift = pp ? pp.lift : pumpGood ? Math.sin(Math.PI * Math.min(1, pumpAge / 560)) : 0;
    const pumpReel = pp ? pp.mode === 'reel' ? (.5 + .5 * Math.sin(time / 72)) : 0 : pumpGood && pumpAge > 170 ? Math.sin(Math.PI * sat((pumpAge - 170) / 390)) : 0;
    const ready = precision ? Math.max(0, 1 - Math.abs(precision.bar.pointerNorm - precision.bar.targetCenter) / Math.max(.001, precision.bar.targetWidth * .85)) : 0;
    const pumpLoad = pp ? pp.fishLoad * .8 : precision && !pumpGood ? .15 + .38 * ready : 0;
    const fishSize = donorFight ? Math.max(.86, Math.min(1.48, .86 + Math.sqrt(Math.max(0, encounter.sizeCm || 20) / 100) * .31)) : 1;
    const effort = donorFight ? sat(tension.tension) : 0;
    const held = donorFight && state.controls.action;
    const donorTerminal = !!tension?.rb && ['landed', 'escaped', 'equipment_failure'].includes(state.phase) && !!visualFish;
    const cinematic = (donorFight || donorTerminal) && !reduced && !cancelled;
    if (donorFight) {
      if (surge === 'active' && lastSurge !== 'active') {
        eventAt = time;
        eventKind = 'surge';
        eventPower = .85 * rarityPower;
      }
      if (!held && prevHeld) {
        releaseAt = time;
      }
      const milestone = Math.floor(sat(tension.progress) * 4);
      if (milestone > lastMilestone && milestone > 0) {
        eventAt = time;
        eventKind = 'gain';
        eventPower = .60 * rarityPower;
      }
      lastMilestone = Math.max(lastMilestone, milestone);
      lastSurge = surge;
      lastEffort = effort;
      bendVisual = dampVisual(bendVisual, effort, 19, dt);
      pullPose = dampVisual(pullPose, held ? 1 : 0, 10, dt);
      swimClock += dt * (fatigue ? .64 : active ? 2.15 : warning ? 1.22 : 1.0);
      if (held && !prevHeld) {
        pressAt = time;
        impactAt = time;
        winding = 0;
        lastPullBeat = -1;
      }
      const gained = oldProgress === null ? 0 : Math.max(0, tension.progress - oldProgress);
      oldProgress = tension.progress;
      pullWork = dampVisual(pullWork, held ? Math.min(1, .25 + effort * .65 + gained / Math.max(.001, dt) * 2) : 0, 12, dt);
      if (held) {
        winding += dt * (1.75 + effort * .85);
        const beat = Math.floor(winding);
        if (beat !== lastPullBeat) {
          lastPullBeat = beat;
          impactAt = time;
        }
      }
      if (!held && prevHeld)
        impactAt = -1e6;
      camera = dampVisual(camera, held ? (.024 + .035 * effort) : active ? .041 : 0, 7, dt);
    }
    else {
      camera = 0;
      oldProgress = null;
      pullWork = 0;
      prevHeld = false;
      spray.length = 0;
    }
    if (donorTerminal && lastEventPhase !== state.phase) {
      eventAt = time;
      eventKind = state.phase === 'landed' ? 'landing' : 'escape';
      eventPower = rarityPower;
    }
    lastEventPhase = state.phase;
    prevHeld = held;
    const eventAge = Math.max(0, time - eventAt);
    const eventKick = cinematic ? eventPower * Math.exp(-eventAge / 160) : 0;
    const releaseWave = cinematic ? Math.exp(-Math.max(0, time - releaseAt) / 170) : 0;
    const hit = donorFight && held && !reduced ? Math.exp(-Math.max(0, time - impactAt) / 92) : 0;
    const crank = donorFight && held && !reduced ? (1 - Math.cos(winding * Math.PI * 2)) * .5 : 0;
    const pressKick = donorFight && held && !reduced ? Math.exp(-Math.max(0, time - pressAt) / 145) : 0;
    const drama = donorFight && !reduced;
    ctx.save();
    if (drama) {
      const tremor = (hit * (.45 + 1.05 * effort) + (active ? .7 : 0) + eventKick * 1.35) * Math.sin(time / 19);
      const z = 1 + camera + .014 * hit + .012 * pressKick + .018 * eventKick;
      ctx.translate(160 + tremor, 92 + Math.sin(time / 24) * hit * .55);
      ctx.scale(z, z);
      ctx.translate(-160, -92);
    }
    else if (precision && otherFight && !reduced && otherResult !== "miss") {
      const k = pumpLift;
      const z = 1 + .045 * k;
      ctx.translate(160 + Math.sin(time / 22) * k * 1.6, 92);
      ctx.scale(z, z);
      ctx.translate(-160, -92);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 0, 320, SURFACE);
    ctx.fillStyle = bank;
    ctx.fillRect(0, 52, 320, 16);
    ctx.fillStyle = "#f2e5b65e";
    ctx.fillRect(0, 60, 320, 2);
    ctx.fillStyle = "#435b4b29";
    for (let index = 0; index < 7; index++) {
      const x = (index * 53 + 14) % 320;
      const y = SURFACE - index % 3 * 4;
      ctx.fillRect(x, y - 14, 16 + index % 3 * 7, 2);
    }
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, underwater ? 0 : SURFACE, 320, 184);
    if (art?.ranch) {
      ctx.globalAlpha = underwater ? .14 : .28;
      for (let y = underwater ? 0 : SURFACE; y < 184; y += 64)
        for (let x = 0; x < 320; x += 64)
          blit(ctx, art.ranch, tile, x, y);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 8; i++) {
        const frame = ripples[(Math.floor(time / 112) + i) % ripples.length];
        ctx.globalAlpha = underwater ? .22 : .45;
        blit(ctx, art.ranch, frame, (83 * i + 46) % 320, (underwater ? 16 : 82) + 29 * i % 85);
      }
      ctx.globalAlpha = 1;
    }
    if (!underwater && art?.props && encounter.location !== "gull_bay") {
      for (const x of [
        6,
        105,
        228,
        291
      ])
        blit(ctx, art.props, reed, x, 55);
      if (encounter.location === "meadow_pond") {
        blit(ctx, art.props, lily, 124, 78);
        blit(ctx, art.props, lily, 259, 94);
      }
    }
    if (!underwater) {
      ctx.globalAlpha = .84;
      for (const [id, x, y] of BANK_PROPS[encounter.location])
        if (Math.abs(x - origin) > 30)
          sceneryStamp(art, id, x, y);
      ctx.globalAlpha = .4;
      sceneryStamp(art, "seagrass", 38, 173, time);
      sceneryStamp(art, "seagrass", 274, 178, time + 190, 1.25);
      sceneryStamp(art, "seagrass", 302, 156, time + 70);
      ctx.globalAlpha = 1;
      if (artFrame(art, "deck")) {
        for (let index = -1; index <= 1; index++) {
          const x = origin + 16 * index;
          sceneryStamp(art, "pier_post", x, 86);
          sceneryStamp(art, "deck", x, 73);
        }
        if (encounter.location === "gull_bay")
          sceneryStamp(art, "dock_lamp", origin - side * 19, 69);
      }
      else {
        ctx.fillStyle = "#82664e";
        ctx.fillRect(origin - 22, 65, 44, 5);
      }
    }
    else {
      ctx.globalAlpha = .24;
      sceneryStamp(art, "light", 74, 120, time, 1.75);
      sceneryStamp(art, "light", 243, 114, time + 350, 1.5);
      ctx.globalAlpha = .45;
      sceneryStamp(art, "kelp", 12, 182, time);
      sceneryStamp(art, "kelp", 303, 179, time + 320);
      sceneryStamp(art, "coral", 288, 188);
      sceneryStamp(art, "bubbles", 24, 132, time);
      sceneryStamp(art, "bubbles", 305, 104, time + 200);
      ctx.globalAlpha = 1;
    }
    if (dive && underwater)
      for (const obstacle of dive.obstacles) {
        ctx.fillStyle = obstacle.kind === "weed" ? "#376b5a" : "#47575b";
        ctx.beginPath();
        ctx.ellipse(obstacle.x * 320, obstacle.y * 184, obstacle.radius * 320, obstacle.radius * 184, 0, 0, Math.PI * 2);
        ctx.fill();
        if (obstacle.kind === "weed" && art?.props)
          blit(ctx, art.props, reed, obstacle.x * 320 - 8, obstacle.y * 184 - 13);
        ctx.strokeStyle = "#91a681";
        ctx.stroke();
        // Dress the exact obstacle ellipse with existing reef sprites, without moving its hitbox.
        ctx.save();
        ctx.globalAlpha = .85;
        sceneryStamp(art, obstacle.kind === 'weed' ? 'kelp' : 'seaweed_rock', obstacle.x * 320, obstacle.y * 184, time, 1.5);
        ctx.restore();
      }
    const castFrame = Math.min(3, Math.floor(state.phaseTicks / 6));
    const casting = state.phase === "cast";
    const bend = donorFight ? Math.min(1, bendVisual + pullPose * (.07 + .10 * crank) + .07 * hit) : tension ? tension.tension : otherFight && !underwater ? precision ? .15 + .38 * pumpLoad + .65 * pumpLift : .12 + .48 * otherLean + .26 * otherPulse : reel.bend * .55;
    const shake = donorFight ? (active ? 2.1 : warning ? .9 : .2) * wobble * (.25 + .75 * bend) + (!reduced && bend > .75 ? Math.sin(time / 22) * 1.15 * ease((bend - .75) / .25) : 0) : pose === "danger" ? Math.sin(time / 31) * 1.25 : 0;
    const lean = donorFight ? -Math.round(2.5 * bend + 5 * pullPose + 2.4 * hit + (active ? 1.5 : 0) + eventKick * 1.4) : casting ? (castFrame - 1.5) * 1.15 : otherFight && !underwater ? precision ? -Math.round(2 + 9 * pumpLift + 3 * pumpReel) : -Math.round(5 * otherLean + 4 * otherPulse) : pose === "pull" ? -2 : 0;
    const shoulderX = origin + gripX + lean * side;
    const shoulderY = feet + gripY + (donorFight ? Math.round(pullPose * 1.5) : 0);
    const handX = shoulderX + side * (casting ? castFrame + 1 : 2);
    const handY = shoulderY - (casting ? 3 : donorFight ? Math.round(1 + 5 * pullPose + 4 * crank + 2.5 * hit) : otherFight && !underwater ? precision ? Math.round(2 + 13 * pumpLift + 4 * pumpReel) : Math.round(2 + 5 * otherLean + 4 * otherCrank + 7 * otherPulse) : Math.round(reel.liftPx / 2));
    const angle = casting ? castAngles[castFrame] : pose === "lift" || pose === "presentation" ? -1.28 : donorFight ? -.55 - .44 * pullPose - .13 * bend - .15 * crank - .19 * hit : otherFight && !underwater ? precision ? -.60 - .84 * pumpLift - .17 * pumpLoad : -.58 - .38 * otherLean - .38 * otherPulse - .16 * otherCrank : -.67 - bend * .2;
    const broken = pose === "rod-break";
    const angleX = side * Math.cos(angle);
    const angleY = Math.sin(angle);
    const tipX = handX + angleX * rodLength;
    const tipY = handY + angleY * rodLength + bend * (donorFight ? 21 : otherFight && !underwater ? 17 : 8) + shake;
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
      if ((donorFight || otherFight && !underwater) && !broken)
        ctx.bezierCurveTo(handX + angleX * rodLength * .39, handY + angleY * rodLength * .42, tipX - side * rodLength * .19, tipY - 10 * bend, tipX, tipY);
      else
        ctx.quadraticCurveTo(handX + angleX * rodLength * .61, handY + angleY * rodLength * .65, broken ? handX + angleX * rodLength * .51 : tipX, broken ? handY + angleY * rodLength * .54 : tipY);
      ctx.stroke();
      if (broken) {
        ctx.beginPath();
        ctx.moveTo(tipX - 8 * side, tipY + 9 + terminalMs / 13);
        ctx.lineTo(tipX + 1 * side, tipY + 17 + terminalMs / 13);
        ctx.stroke();
      }
      ctx.fillStyle = handle;
      ctx.fillRect(Math.round(handX) - 2, Math.round(handY), 5, 3);
      if (donorFight) {
        // Small pixel-art reel with a winding handle attached to the grip.
        const rx = Math.round(handX + side * 3), ry = Math.round(handY + 3);
        ctx.fillStyle = '#443a32';
        ctx.fillRect(rx - 3, ry - 2, 7, 5);
        ctx.fillStyle = '#b7ab88';
        ctx.fillRect(rx - 2, ry - 2, 5, 3);
        ctx.fillStyle = '#675747';
        ctx.fillRect(rx, ry - 1, 2, 2);
        const rot = winding * Math.PI * 2;
        const hx = rx + Math.round(Math.cos(rot) * 3), hy = ry + Math.round(Math.sin(rot) * 3);
        ctx.strokeStyle = '#786048';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = '#e0c18a';
        ctx.fillRect(hx - 1, hy - 1, 2, 2);
        if (drama && hit > .22) {
          ctx.globalAlpha = hit * .88;
          ctx.fillStyle = '#fff0b9';
          ctx.fillRect(rx - 2, ry - 3, 3, 1);
          // Short mechanical glint, attached to reel, not the whole scene.
          const radius = Math.round(2 + 4 * (1 - hit));
          ctx.fillRect(hx - radius, hy, 2, 1);
          ctx.fillRect(hx + radius, hy - 1, 2, 1);
          ctx.fillRect(hx, hy - radius, 1, 2);
          ctx.globalAlpha = 1;
        }
      }
      else if (otherFight) {
        const rx = Math.round(handX + side * 3), ry = Math.round(handY + 3), rot = precision ? otherW * Math.PI * 2 + pumpReel * 6 : otherW * Math.PI * 2;
        ctx.fillStyle = '#443a32';
        ctx.fillRect(rx - 3, ry - 2, 7, 5);
        ctx.fillStyle = '#c0aa81';
        ctx.fillRect(rx - 2, ry - 2, 5, 3);
        const hx = rx + Math.round(Math.cos(rot) * 3), hy = ry + Math.round(Math.sin(rot) * 3);
        ctx.strokeStyle = '#786048';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = '#f0d096';
        ctx.fillRect(hx - 1, hy - 1, 2, 2);
      }
    }
    const progress = Math.min(1, Math.max(0, (state.phaseTicks - 10) / 23));
    const distance = 97 + state.castDistance * 106;
    const struggle = (track?.load ?? .17) * Math.sin(time / 96);
    let x = origin + side * (distance * (casting ? progress : 1) * (1 - reel.lineShorten * .6) + struggle * 10);
    let y = 99 + (state.phase === "bite" ? 5 : 0);
    if (casting)
      y = tipY + (y - tipY) * progress - 52 * progress * (1 - progress);
    if (tracking)
      x = 18 + tracking.fish * 284;
    if (otherFight) {
      if (tracking) {
        y = 107 + (reduced ? 0 : Math.sin(time / 210) * 3.5 + Math.min(7, Math.abs(otherV) / 33));
      }
      if (relaxed || precision) {
        const p = sat(otherProgress);
        const reach = 45 + 174 * (1 - p);
        const good = otherResult !== 'miss';
        const px = precision ? reach + (reduced ? 0 : 6 * Math.sin(time / 210) * (1 - p) - 13 * pumpReel + (good ? 0 : 10 * otherPulse)) : reach + (reduced ? 0 : 5 * Math.sin(time / 440) * (1 - p) - 3 * otherCrank);
        const py = precision ? 94 + 10 * (1 - p) - (reduced ? 0 : 17 * pumpLift - 3 * pumpReel - (pp?.phase === 'surge' ? 9 + 4 * Math.sin(time / 57) : 0)) : 99 + 8 * (1 - p) - (reduced ? 0 : 3 * otherCrank + 2 * Math.sin(time / 350));
        x = otherLastX === null ? origin + side * px : dampVisual(otherLastX, origin + side * px, precision ? 9 : 5, dt);
        y = otherLastY === null ? py : dampVisual(otherLastY, py, 12, dt);
      }
      if (!underwater) {
        if (otherLastX !== null && dt > 0) {
          otherV = dampVisual(otherV, (x - otherLastX) / dt, 14, dt);
          if (Math.abs(otherV) > 8)
            otherDir = otherV < 0 ? -1 : 1;
        }
        otherLastX = x;
        otherLastY = y;
        otherAnchor = { x, y };
      }
    }
    let motionSpeed = 0;
    if (donorFight) {
      const p = sat(tension.progress);
      // Actual progress is the only driver of long-range distance. Surge changes pose, not progress.
      const reach = 43 + 176 * (1 - p);
      const prep = warning ? ease(age / .75) : 0;
      const burst = active ? Math.sin(Math.PI * sat(age / .55)) * Math.exp(-age * .6) : 0;
      const t = reduced ? 0 : time / 1000;
      const dash = reduced ? 0 : active ? 15 * burst + 5 * Math.sin(age * 8) : warning ? 5 * prep : (fatigue ? 1.7 : 4) * Math.sin(t * 1.7);
      const targetX = origin + side * (reach + dash - (held && !active && !reduced ? 6 * crank + 5 * hit : 0));
      const waterY = 79 + 22 * (1 - p);
      // Fish gathers itself underwater, then breaks the surface on a readable surge arc.
      const leap = active && age < .72 && !reduced ? Math.sin(Math.PI * sat(age / .72)) : 0;
      const targetY = waterY + (warning ? 11 * prep : active ? -40 * leap + 5 * Math.sin(age * 6) : fatigue ? -5 : 2 * Math.sin(t * 2.1)) - (held && !active && !reduced ? 3 * crank + 2 * hit : 0);
      if (!visualFish)
        visualFish = { x: targetX, y: targetY };
      const ox = visualFish.x;
      visualFish.x = dampVisual(visualFish.x, targetX, active ? 15 : 7, dt);
      visualFish.y = dampVisual(visualFish.y, targetY, active ? 24 : 10, dt);
      motionSpeed = dt > 0 ? (visualFish.x - ox) / dt : 0;
      x = Math.max(18, Math.min(302, visualFish.x));
      y = visualFish.y;
      terminalAnchor = null;
      if (wasAir && leap <= .01) {
        splashAt = time;
      }
      if (active && age < .10 && !wasAir) {
        splashAt = time;
      }
      wasAir = leap > .01;
      if (!reduced && time - lastWake > (active ? 82 : held ? 65 : fatigue ? 260 : 155) && leap < .18) {
        wake.push({ x: x - side * Math.sign(motionSpeed * side || 1) * 5, y: waterY + 11, t: time, v: motionSpeed });
        lastWake = time;
        if (wake.length > 11)
          wake.shift();
      }
    }
    else if (visualFish && (state.phase === 'landed' || state.phase === 'escaped' || state.phase === 'equipment_failure')) {
      if (!terminalAnchor)
        terminalAnchor = { ...visualFish };
      x = terminalAnchor.x;
      y = terminalAnchor.y;
      if (state.phase !== 'landed') {
        x += side * Math.min(65, terminalMs * .13);
        y += Math.min(46, terminalMs * .09);
      }
    }
    else if (!donorFight) {
      visualFish = null;
      terminalAnchor = null;
      wake.length = 0;
      wasAir = false;
    }
    if (otherFight && tracking) {
      const left = 18 + 284 * sat(tracking.center - tracking.width / 2), right = 18 + 284 * sat(tracking.center + tracking.width / 2), inside = otherInside;
      // Exact simulation interval, anchored to the same x axis as the fish.
      ctx.save();
      ctx.fillStyle = '#102b3f28';
      ctx.fillRect(18, 105, 284, 36);
      ctx.fillStyle = inside ? '#8fce9455' : '#8cbfb52b';
      ctx.fillRect(left, 105, right - left, 36);
      ctx.fillStyle = inside ? '#d5f0bb' : '#92c4be';
      ctx.fillRect(left, 105, right - left, 1);
      ctx.fillRect(left, 140, right - left, 1);
      ctx.fillStyle = inside ? '#e5f4be' : '#a8d6c6';
      for (const edge of [left, right]) {
        const e = Math.round(edge);
        ctx.fillRect(e, 105, 2, 9);
        ctx.fillRect(e, 132, 2, 9);
        ctx.fillRect(e + (edge === right ? -5 : 0), 105, 7, 1);
        ctx.fillRect(e + (edge === right ? -5 : 0), 140, 7, 1);
      }
      if (inside && otherPulse > .06) {
        ctx.globalAlpha = otherPulse * .7;
        ctx.fillStyle = '#f3eec5';
        ctx.fillRect(left, 105, right - left, 2);
        ctx.fillRect(left, 139, right - left, 2);
        ctx.globalAlpha = 1;
      }
      pixelRail(18, 152, 284, 6, tracking.progress, inside ? '#a5ce8b' : '#76a7af');
      ctx.restore();
    }
    if (underwater && dive) {
      x = dive.hook.x * 320;
      y = dive.hook.y * 184;
    }
    if (!donorFight && !tension && otherAnchor && ['landed', 'escaped', 'equipment_failure'].includes(state.phase)) {
      x = otherAnchor.x;
      y = otherAnchor.y;
      if (state.phase !== 'landed') {
        x += side * Math.min(58, terminalMs * .13);
        y += Math.min(38, terminalMs * .08);
      }
    }
    if (underwater && dive)
      otherAnchor = { x: dive.fish.x * 320, y: dive.fish.y * 184 - 12 };
    const followUp = state.phase === "hook" && state.stageIndex > 0;
    if (followUp && lastFightX !== void 0 && lastFightY !== void 0) {
      x = lastFightX;
      y = lastFightY;
    }
    if (state.phase === "fight") {
      lastFightX = underwater && dive ? dive.fish.x * 320 : x;
      lastFightY = underwater && dive ? dive.fish.y * 184 - 12 : y;
    }
    const fishOnLine = followUp || state.phase === "fight" && (tracking !== null || tension !== null || precision !== null || relaxed !== null);
    const frameDuration = artFrame(art, encounter.fish.sku + "_swim_0")?.durationMs ?? 105;
    const swim = artFrame(art, encounter.fish.sku + "_swim_" + Math.floor((donorFight ? swimClock * 1000 : otherFight ? otherClock * 1000 : time) / frameDuration) % 4);
    const fish = swim ?? artFrame(art, encounter.fish.sku);
    const lift = terminalAnchor ? ease(terminalMs / 560) : Math.min(1, terminalMs / 420);
    const maneuver = state.maneuver;
    const activeMove = maneuver && maneuver.elapsed >= FISH_MANEUVER_WARNING ? maneuver : null;
    const motion = activeMove ? (activeMove.elapsed - FISH_MANEUVER_WARNING) / FISH_MANEUVER_RESPONSE : 0;
    const arc = Math.sin(Math.PI * motion);
    const shift = activeMove?.kind === "dash" ? 28 * arc : activeMove?.kind === "cover" ? 23 * arc : activeMove?.kind === "shake" ? 6 * Math.sin(motion * Math.PI * 8) : 0;
    const liftOrDive = activeMove?.kind === "jump" ? -56 * arc : activeMove?.kind === "cover" ? 26 * arc : 0;
    const baseFishX = state.phase === "landed" ? x + (origin + side * 32 - x) * lift : underwater && dive ? dive.fish.x * 320 : x;
    const fishX = activeMove ? Math.max(8, Math.min(312, baseFishX + shift * activeMove.direction)) : baseFishX;
    const landingArc = (terminalAnchor || otherAnchor) && state.phase === 'landed' ? -32 * Math.sin(Math.PI * lift) : 0;
    const fishY = (state.phase === "landed" ? y + (40 - y) * lift : underwater && dive ? dive.fish.y * 184 : y + 12) + (donorFight ? 0 : 1.5 * Math.sin(time / 102)) + liftOrDive + landingArc;
    if (maneuver?.kind === "cover" && state.phase === "fight")
      sceneryStamp(art, "seaweed_rock", x + 24 * maneuver.direction, y + 40);
    const fishFacing = otherFight && tracking ? otherDir : otherFight && dive ? (dive.fishVelocity?.x ?? 0) < 0 ? -1 : 1 : fishOnLine ? -side : (track?.direction ?? side) < 0 ? -1 : 1;
    const tilt = donorFight ? (reduced ? 0 : active ? -.38 * Math.sin(age * 7.6) * Math.exp(-age * .24) : warning ? .28 * ease(age / .75) : (fatigue ? -.09 : -.045 * Math.sin(time / 500)) - .16 * hit - .08 * crank) : otherFight && tracking ? (reduced ? 0 : Math.max(-.16, Math.min(.16, otherV * .0015))) : otherFight && precision ? (reduced ? 0 : -.27 * otherPulse * (otherResult === 'miss' ? -1 : 1)) : otherFight && relaxed ? (reduced ? 0 : -.06 * Math.sin(time / 400)) : struggle * .22;
    const scale = (swim ? 1 : 2) * (donorFight ? fishSize : terminalAnchor ? Math.max(.86, Math.min(1.48, .86 + Math.sqrt(Math.max(0, encounter.sizeCm || 20) / 100) * .31)) : otherFight && tracking ? 1.22 : otherFight && precision ? 1.12 : 1);
    const hookX = fish?.hook && fishOnLine ? (fish.hook[0] - fish.pivot[0]) * scale : 0;
    const hookY = fish?.hook && fishOnLine ? (fish.hook[1] - fish.pivot[1]) * scale : 0;
    const lineX = fishOnLine ? Math.round(fishX) + fishFacing * (hookX * Math.cos(tilt) - hookY * Math.sin(tilt)) : x;
    const lineY = fishOnLine ? Math.round(fishY) + hookX * Math.sin(tilt) + hookY * Math.cos(tilt) : y;
    const terminal = state.phase === "landed" || state.phase === "escaped" || state.phase === "equipment_failure";
    if (!cancelled && !terminal && (state.castCommitted || pose === "flight" || donorFight || otherFight) && (underwater || art?.body)) {
      const startX = underwater ? 160 : tipX;
      const startY = underwater ? 0 : tipY;
      ctx.strokeStyle = donorFight && tension.tension > .75 ? "#f9a27f" : tension?.zone === "overload" ? "#edaa89" : "#eee9c4";
      ctx.lineWidth = donorFight && tension.tension > .75 ? 1.4 : .85;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      if (donorFight) {
        const slack = 22 * Math.pow(1 - bend, 2) * (1 - .72 * pullPose);
        const midX = (startX + lineX) / 2, midY = (startY + lineY) / 2 + slack + (drama ? Math.sin(time / 24) * hit : 0);
        ctx.quadraticCurveTo(midX, midY, lineX, lineY);
        if (drama && held) {
          ctx.strokeStyle = effort > .75 ? 'rgba(233,125,87,.32)' : 'rgba(252,230,165,.28)';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.strokeStyle = effort > .75 ? '#ffc59c' : '#f7edc4';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          const q = (u) => ({ x: (1 - u) * (1 - u) * startX + 2 * u * (1 - u) * midX + u * u * lineX, y: (1 - u) * (1 - u) * startY + 2 * u * (1 - u) * midY + u * u * lineY });
          // Brief travelling highlights move toward the reel, not toward the fish.
          for (let k = 0; k < 2; k++) {
            const u = 1 - ((winding * .85 + k * .5) % 1);
            const v = q(u), v2 = q(Math.min(1, u + .055));
            ctx.strokeStyle = effort > .75 ? '#ffe0b0' : '#fffbe6';
            ctx.globalAlpha = .58 + .28 * hit;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(v.x, v.y);
            ctx.lineTo(v2.x, v2.y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.quadraticCurveTo(midX, midY, lineX, lineY);
          ctx.lineWidth = .85;
        }
      }
      else if (otherFight && !underwater) {
        const midX = (startX + lineX) / 2, midY = (startY + lineY) / 2 + 12 * (1 - otherLean);
        ctx.quadraticCurveTo(midX, midY, lineX, lineY);
        if (!reduced && otherLean > .27) {
          ctx.strokeStyle = 'rgba(238,236,186,.24)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.strokeStyle = '#eee9c4';
          ctx.lineWidth = .85;
          const q = u => ({ x: (1 - u) ** 2 * startX + 2 * u * (1 - u) * midX + u * u * lineX, y: (1 - u) ** 2 * startY + 2 * u * (1 - u) * midY + u * u * lineY });
          const u = 1 - (otherW * .8 % 1), a = q(u), b = q(Math.min(1, u + .07));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = '#fff2c2';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.quadraticCurveTo(midX, midY, lineX, lineY);
          ctx.lineWidth = .85;
          ctx.strokeStyle = '#eee9c4';
        }
      }
      else
        ctx.quadraticCurveTo((startX + lineX) / 2, (startY + lineY) / 2 + (1 - bend) * 13, lineX, lineY);
      ctx.stroke();
    }
    if (art?.ranch && !underwater && !fishOnLine && !terminal && (state.castCommitted || pose === "flight") && !cancelled) {
      const strip = pose === "nibble" || pose === "bite" ? "bobber_bite" : "bobber_float";
      blit(ctx, art.ranch, fishingAtlasFrame(strip, time), x - 8, y - 8);
      if (pose === "landing" || pose === "nibble")
        blit(ctx, art.ranch, fishingAtlasFrame("fishing_spot_bubbles", time), x - 8, y - 4);
    }
    if (donorFight && art?.ranch) {
      while (wake.length && time - wake[0].t > 620)
        wake.shift();
      for (const w of wake) {
        const k = sat((time - w.t) / 620);
        ctx.globalAlpha = (1 - k) * (active ? .74 : held ? .62 : .38);
        blit(ctx, art.ranch, ripples[Math.min(ripples.length - 1, Math.floor(k * ripples.length))], Math.round(w.x - 8 - w.v * k * .06), Math.round(w.y - 8));
      }
      ctx.globalAlpha = 1;
      if (warning) {
        ctx.globalAlpha = .38 + .25 * ease(age / .75);
        blit(ctx, art.ranch, ripples[Math.min(ripples.length - 1, Math.floor(age * 8))], Math.round(fishX) - 8, Math.round(y + 4));
        ctx.globalAlpha = 1;
      }
    }
    if (cinematic) {
      const waterX = fishX, waterY = Math.max(SURFACE + 4, Math.min(fishY + 5, 123));
      if (donorFight && time - lastTrail > 38) {
        trail.push({ x: fishX, y: fishY, t: time, v: motionSpeed });
        lastTrail = time;
        if (trail.length > 9)
          trail.shift();
      }
      while (trail.length && time - trail[0].t > 280)
        trail.shift();
      if (donorFight && (active || held)) {
        for (const w of trail) {
          const k = 1 - (time - w.t) / 280;
          const strength = Math.min(1, Math.abs(w.v) / 65) * k;
          if (strength > .06) {
            ctx.globalAlpha = strength * .38;
            ctx.fillStyle = '#a6d8d5';
            const length = Math.round(3 + strength * 16);
            ctx.fillRect(Math.round(w.x + (side > 0 ? 7 : -7 - length)), Math.round(w.y + 6), length, 1);
            ctx.fillStyle = '#e0efe0';
            ctx.fillRect(Math.round(w.x + (side > 0 ? 11 : -11 - length)), Math.round(w.y + 10), Math.max(2, length - 4), 1);
          }
        }
        ctx.globalAlpha = 1;
      }
      // Burst on actual winding impulse, surge onset and landing. Latch event IDs to avoid duplicate emissions.
      const beatKey = donorFight && held ? impactAt : -1e6;
      if (donorFight && held && beatKey !== lastFishPos?.beat) {
        emitBurst(waterX, waterY, time, (.53 + .54 * effort) * rarityPower, 'pull', side, state.tick * 29);
      }
      if (eventAt !== lastFishPos?.event && eventAge < 120) {
        const kind = eventKind === 'landing' ? 'landing' : eventKind === 'surge' ? 'surge' : eventKind === 'escape' ? 'surge' : 'pull';
        emitBurst(eventKind === 'landing' ? x : waterX, eventKind === 'landing' ? Math.max(SURFACE + 3, y) : waterY, time, eventPower, kind, side, state.tick * 37);
      }
      lastFishPos = { beat: beatKey, event: eventAt };
      for (let i = bursts.length - 1; i >= 0; i--) {
        const q = bursts[i], ms = time - q.t;
        if (ms > q.life) {
          bursts.splice(i, 1);
          continue;
        }
        const sec = ms / 1000, k = ms / q.life;
        const px = q.x + q.vx * sec * (1 - .25 * k), py = q.y + q.vy * sec + 105 * sec * sec;
        if (py > q.y + 12 && sec > .17)
          continue;
        ctx.globalAlpha = (1 - k) * .9;
        ctx.fillStyle = q.kind === 'landing' && encounter.fish.rarity === 'legendary' ? '#ffe8a3' : '#d6eeeb';
        ctx.fillRect(Math.round(px), Math.round(py), q.size, Math.max(1, q.size - 1));
        if (q.size > 1) {
          ctx.fillStyle = '#f9f6d9';
          ctx.fillRect(Math.round(px), Math.round(py) - 1, 1, 1);
        }
      }
      ctx.globalAlpha = 1;
      if (donorFight && held) {
        // Pixel wake crest with three layers: dark displaced water, turquoise foam, bright spray.
        const k = .35 + .35 * pullWork + .30 * hit, sign = side;
        const wakeX = Math.round(fishX + sign * 9), wakeY = Math.round(Math.max(SURFACE + 2, fishY + 6));
        for (let j = 0; j < 6; j++) {
          const phase = (winding * 2 + j * .19) % 1, length = Math.round(4 + 14 * k * (1 - phase));
          const xx = Math.round(wakeX + sign * (j * 4 + phase * 9) - (sign < 0 ? length : 0)), yy = wakeY + Math.round((j % 2 ? 1 : -1) * (2 + j * .6));
          ctx.globalAlpha = k * (1 - phase) * .75;
          ctx.fillStyle = '#123f56';
          ctx.fillRect(xx, yy + 2, length + 2, 2);
          ctx.fillStyle = '#7bbac5';
          ctx.fillRect(xx, yy, length, 2);
          ctx.fillStyle = '#e4f1d8';
          ctx.fillRect(xx, yy - 1, Math.max(2, length - 4), 1);
        }
        ctx.globalAlpha = 1;
        if (hit > .15) {
          // Brief streaks near the actual tether, following the pull direction.
          const dx = lineX - tipX, dy = lineY - tipY;
          for (let j = 0; j < 5; j++) {
            const u = .32 + j * .13, len = 5 + 10 * hit, norm = Math.max(1, Math.hypot(dx, dy));
            const px = tipX + dx * u, py = tipY + dy * u + (j % 2 ? 6 : -6);
            ctx.globalAlpha = hit * (.42 - j * .035);
            ctx.strokeStyle = j % 2 ? '#f1e4ad' : '#c5e9db';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(Math.round(px), Math.round(py));
            ctx.lineTo(Math.round(px - dx / norm * len), Math.round(py - dy / norm * len));
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
      if (donorFight && held && hit > .13) {
        // Water is cut by the struggling fish, with a small forked foam wake per pull.
        const k = hit * (.5 + .5 * effort), tail = side * (fishFacing === -side ? 1 : 0);
        ctx.globalAlpha = k * .72;
        ctx.fillStyle = '#dff0e5';
        for (let j = 0; j < 5; j++) {
          const d = 8 + j * 4, len = Math.round(3 + (1 - j / 6) * 13 * k);
          const xx = Math.round(waterX + tail * d - (side < 0 ? len : 0));
          ctx.fillRect(xx, Math.round(waterY - 3 - j * 2), len, 1);
          ctx.fillRect(xx, Math.round(waterY + 4 + j * 2), Math.max(2, len - 2), 1);
        }
        ctx.globalAlpha = 1;
      }
    }
    if (drama && !cancelled) {
      // Foam / bubbles are emitted at the actual fish position, with inertia and a short lifetime.
      if (held && time - lastSpray > (active ? 42 : 70) && fishY > SURFACE - 8) {
        lastSpray = time;
        const n = active ? 6 : 3 + Math.floor(effort * 3);
        for (let j = 0; j < n; j++) {
          const k = state.tick * 17 + j, u = cosmetic(k + 11), v = cosmetic(k + 79);
          spray.push({ x: fishX + side * (3 + u * 8), y: Math.max(SURFACE + 2, fishY + (v - .5) * 9), vx: side * (13 + u * 42), vy: -9 - v * 24, t: time, life: 270 + u * 310, size: j % 3 === 0 ? 2 : 1, foam: fishY < SURFACE + 17 });
        }
        if (spray.length > 72)
          spray.splice(0, spray.length - 72);
      }
      for (let i = spray.length - 1; i >= 0; i--) {
        const p = spray[i], ms = time - p.t;
        if (ms > p.life) {
          spray.splice(i, 1);
          continue;
        }
        const t = ms / 1000, k = ms / p.life, px = p.x + p.vx * t * (1 - .55 * k), py = Math.max(SURFACE - 5, p.y + p.vy * t + (p.foam ? 65 : 12) * t * t);
        ctx.globalAlpha = (1 - k) * (.58 + .26 * pullWork);
        ctx.fillStyle = p.foam ? '#f3edce' : '#b6e3de';
        ctx.fillRect(Math.round(px), Math.round(py), p.size + (p.foam ? 1 : 0), 1);
        if (p.size === 2) {
          ctx.fillStyle = '#e7f4e8';
          ctx.fillRect(Math.round(px), Math.round(py) - 1, 1, 1);
        }
      }
      ctx.globalAlpha = 1;
      if (held && !active) {
        // Short water shear streaks on each winding impulse, no decorative circles.
        const k = hit * (.55 + .45 * effort);
        for (let j = 0; j < 4; j++) {
          const lx = fishX + side * (13 + j * 5), ly = fishY - 6 + j * 4;
          ctx.globalAlpha = k * (.9 - j * .14);
          ctx.fillStyle = j % 2 ? '#a1d8da' : '#ebf1d8';
          const len = Math.round(4 + 9 * k + j * 2);
          ctx.fillRect(Math.round(lx - (side < 0 ? len : 0)), Math.round(ly), len, 1);
        }
        ctx.globalAlpha = 1;
      }
    }
    if (otherFight && !reduced) {
      const wx = underwater ? dive.fish.x * 320 : fishX, wy = underwater ? dive.fish.y * 184 : fishY + 5;
      if (time - otherStamp > (relaxed ? 240 : tracking ? 80 : precision ? 145 : 120)) {
        otherStamp = time;
        otherTrail.push({ x: wx, y: wy, t: time, v: otherV });
        if (otherTrail.length > 13)
          otherTrail.shift();
        if ((tracking && Math.abs(otherV) > 32) || (precision && pumpGood && pumpAge > 140 && pumpAge < 340) || (relaxed && otherPulse > .2) || (dive?.latched && otherPulse > .2))
          otherSplash(wx, wy, time, tracking ? .78 : precision ? 1.8 : .72, tracking ? -otherDir : side, state.tick * 11);
      }
      while (otherTrail.length && time - otherTrail[0].t > 520)
        otherTrail.shift();
      for (const w of otherTrail) {
        const k = 1 - (time - w.t) / 520;
        ctx.globalAlpha = k * (relaxed ? .35 : .62);
        if (art?.ranch && !underwater)
          blit(ctx, art.ranch, ripples[Math.min(5, Math.floor((1 - k) * 6))], Math.round(w.x) - 8, Math.round(w.y) - 8);
        if (underwater) {
          ctx.fillStyle = '#bbdfd9';
          ctx.fillRect(Math.round(w.x), Math.round(w.y - 8 * (1 - k)), 1, 2);
        }
        if (tracking && Math.abs(w.v) > 20) {
          const dir = Math.sign(w.v), sx = Math.round(w.x - dir * (8 + 8 * (1 - k))), sy = Math.round(w.y);
          ctx.fillStyle = '#c4e7dd';
          for (let j = 0; j < 3; j++) {
            const len = Math.round((5 + j * 3) * k);
            ctx.fillRect(sx - (dir > 0 ? len : 0), sy + j * 3, len, 1);
          }
        }
      }
      ctx.globalAlpha = 1;
      for (let i = otherDrops.length - 1; i >= 0; i--) {
        const q = otherDrops[i], ms = time - q.t;
        if (ms > q.life) {
          otherDrops.splice(i, 1);
          continue;
        }
        const t = ms / 1000, k = ms / q.life;
        ctx.globalAlpha = (1 - k) * .8;
        ctx.fillStyle = '#def0e4';
        ctx.fillRect(Math.round(q.x + q.vx * t), Math.round(q.y + q.vy * t + 98 * t * t), q.size, 1);
      }
      ctx.globalAlpha = 1;
    }
    if (fish && art?.fish && !cancelled && (state.phase === "fight" || followUp || state.phase === "landed" || pose === "escape")) {
      if (state.phase === "landed" && encounter.fish.rarity === "legendary") {
        ctx.fillStyle = "#ffe6a044";
        ctx.fillRect(Math.round(fishX) - 18, Math.round(fishY) - 17, 36, 33);
      }
      ctx.save();
      ctx.translate(Math.round(fishX), Math.round(fishY));
      ctx.scale(fishFacing, 1);
      ctx.rotate(tilt);
      blit(ctx, art.fish.image, fish.frame, -fish.pivot[0] * scale, -fish.pivot[1] * scale, scale);
      ctx.restore();
    }
    if (donorFight && art?.fish) {
      // A single splash at the jump/re-entry, with brief pixel droplets driven by a cosmetic clock.
      const splashAge = (time - splashAt) / 1000;
      if (splashAge >= 0 && splashAge < .33) {
        const sf = artFrame(art, "jump_" + Math.min(3, Math.floor(splashAge / .072)));
        if (sf) {
          ctx.globalAlpha = 1 - sat((splashAge - .24) / .09);
          blit(ctx, art.fish.image, sf.frame, Math.round(fishX - sf.pivot[0] * fishSize), Math.round(y + 13 - sf.pivot[1] * fishSize), fishSize);
          ctx.globalAlpha = 1;
        }
        if (!reduced) {
          for (let i = 0; i < 7; i++) {
            const vx = (cosmetic(i + 19) - .5) * 54 * fishSize, vy = 18 + cosmetic(i + 37) * 24;
            const px = fishX + vx * splashAge, py = y + 12 - vy * splashAge + 85 * splashAge * splashAge;
            ctx.globalAlpha = (1 - splashAge / .33) * .8;
            ctx.fillStyle = i % 2 ? '#b8dce0' : '#e8eee0';
            ctx.fillRect(Math.round(px), Math.round(py), i % 3 ? 1 : 2, 1);
          }
          ctx.globalAlpha = 1;
        }
      }
    }
    if (otherFight && precision && !state.maneuver && pp) {
      ctx.save();
      const X = 68, Y = 158, W = 184;
      ctx.fillStyle = '#193a46e8';
      ctx.fillRect(X - 7, Y - 12, W + 14, 31);
      ctx.fillStyle = '#719a90';
      ctx.fillRect(X - 7, Y - 12, W + 14, 1);
      const message = pp.mode === 'lift' ? 'NÂNG CẦN' : pp.mode === 'reel' ? 'THU DÂY' : pp.ready ? 'GIẬT CẦN!' : pp.phase === 'warning' ? 'CÁ ĐANG DỊU' : 'CHỜ CÁ DỪNG';
      ctx.fillStyle = pp.ready ? '#b8f5b2' : pp.phase === 'surge' || pp.risk > .78 ? '#ffb4a2' : pp.phase === 'warning' ? '#f6d38d' : '#fff1ce';
      ctx.font = 'bold 9px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(message, 160, Y - 3);
      pixelRail(X, Y, W, 4, pp.ready ? pp.windowLeft : pp.lift, pp.ready ? '#8cc58d' : '#d9bd76');
      pixelRail(X, Y + 9, W, 3, precision.bar.progress, '#8cc58d');
      if (pp.phase === 'warning' && !reduced) {
        ctx.fillStyle = '#f8d18c';
        ctx.fillRect(Math.round(tipX) - 1, Math.round(tipY) - 3, 2, 6);
      }
      ctx.restore();
    }
    if (otherFight && relaxed) {
      ctx.save();
      pixelRail(88, 165, 144, 4, otherProgress, '#a5cf8d');
      ctx.restore();
    }
    if (otherFight && dive) {
      ctx.save();
      const hx = dive.hook.x * 320, hy = dive.hook.y * 184;
      const fx = dive.fish.x * 320, fy = dive.fish.y * 184;
      // Actual hook position is preserved, no smoothing that could mislead aiming.
      ctx.strokeStyle = '#d6e0c1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(160, 0);
      ctx.quadraticCurveTo(hx + (dive.velocity.x ?? 0) * 24, hy * .5, hx, hy - 4);
      ctx.stroke();
      ctx.strokeStyle = '#f7e3ac';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hx, hy - 4);
      ctx.lineTo(hx, hy + 3);
      ctx.quadraticCurveTo(hx + 5, hy + 7, hx + 6, hy);
      ctx.stroke();
      ctx.fillStyle = '#f0c689';
      ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 3, 3, 3);
      if (dive.latched) {
        const strain = dive.strain ?? 0;
        if (!reduced) {
          ctx.globalAlpha = .38;
          for (let j = 0; j < 4; j++) {
            const rise = (time * .025 + j * 13) % 42;
            ctx.fillStyle = '#c8f1e2';
            ctx.fillRect(Math.round(fx + (j % 2 ? 1 : -1) * (4 + j * 2)), Math.round(fy - rise), 1 + (j % 2), 1 + (j % 2));
          }
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = strain > .65 ? '#ff9b85' : '#e5d6ad';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        pixelRail(18, 169, 284, 5, strain, strain > .65 ? '#e67d6b' : '#e4c38c');
        ctx.fillStyle = '#f7e8c9';
        ctx.font = '9px system-ui';
        ctx.textAlign = 'left';
        ctx.fillText('Lực chống cự', 18, 165);
        pixelRail(200, 154, 102, 4, dive.liftWork ?? 0, '#a5cf8d');
        ctx.fillText('Dìu cá', 200, 150);
      }
      const wary = dive.wariness ?? 0;
      if (wary > .35 && !dive.latched) {
        ctx.fillStyle = '#ffdb9b';
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('!', fx, fy - 14);
      }
      ctx.restore();
    }
    const reentry = activeMove?.kind === "jump" && motion >= .75;
    const splashMs = reentry ? (motion - .75) * 800 : terminal ? terminalMs : state.phaseTicks * 16.67;
    const splash = artFrame(art, "jump_" + Math.min(3, Math.floor(splashMs / 72)));
    if (splash && art?.fish && (pose === "landing" && !underwater || pose === "escape" || pose === "line-break" || reentry))
      blit(ctx, art.fish.image, splash.frame, x - splash.pivot[0], (reentry ? 72 : y) - splash.pivot[1]);
    if (underwater) {
      ctx.strokeStyle = "#e6c695";
      ctx.beginPath();
      ctx.arc(x + 2, y + 1, 2.2, 0, Math.PI * 1.5);
      ctx.stroke();
    }
    ctx.restore();
    if (cinematic && donorTerminal && state.phase === 'landed' && terminalMs < 1050) {
      const k = ease(terminalMs / 170) * (1 - ease((terminalMs - 430) / 620));
      ctx.globalAlpha = k * .75;
      // Eight small pixel highlights radiate from the real catch; no full-screen flash.
      for (let i = 0; i < 8; i++) {
        const theta = i * Math.PI / 4, radius = 14 + terminalMs * .025;
        const sx = Math.round(fishX + Math.cos(theta) * radius), sy = Math.round(fishY + Math.sin(theta) * radius * .68);
        ctx.fillStyle = encounter.fish.rarity === 'legendary' ? '#ffe3a0' : '#f7efd4';
        ctx.fillRect(sx - 2, sy, 5, 1);
        ctx.fillRect(sx, sy - 2, 1, 5);
      }
      ctx.globalAlpha = 1;
    }
    if (cinematic && donorTerminal && state.failure === 'line_snap' && terminalMs < 420) {
      const k = terminalMs / 420;
      ctx.globalAlpha = (1 - k) * .84;
      ctx.strokeStyle = '#e6ddc0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(tipX + side * 28 * (1 - k), tipY + 15 * k, tipX + side * 48 * (1 - k), tipY + 28 * k);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (drama && (held || active)) {
      // Restrained cinematic edge shading, strongest at actual high tension.
      const shade = ctx.createRadialGradient(160, 92, 67, 160, 92, 183);
      shade.addColorStop(0, 'rgba(20,32,35,0)');
      shade.addColorStop(1, effort > .75 ? 'rgba(94,31,27,.36)' : 'rgba(16,35,40,.24)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 320, 184);
    }
    return pose;
  };
}
export function createV19FishingScene(ctx, encounter, avatar, facing) {
  const sideScene = createSideScene(ctx, encounter);
  const standardScene = createStandardScene(ctx, encounter, avatar, facing);
  return (state, assets, time, terminalMs = 0, cancelled = false) => (state.activity?.mode === 'side' ? sideScene : standardScene)(state, assets, time, terminalMs, cancelled);
}
