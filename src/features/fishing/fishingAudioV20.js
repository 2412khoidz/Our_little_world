// Original v19 authored fishing foley and fanfares. The water samples are the supplied
// v20 remixes of OLW MIT getWater, waterPlants and step_water sound effects.
import { gameAudio } from '../../game/audio/gameAudioManager';
const decoded = new WeakMap();
let pendingPcm;
function loadPcm() {
  pendingPcm ??= fetch(new URL('./fishingWaterV20.pcm', import.meta.url)).then(async (response) => {
    if (!response.ok)
      return null;
    return new DataView(await response.arrayBuffer());
  }).catch(() => null);
  return pendingPcm;
}
const samples = {
  "ambient": [
    0,
    198450
  ],
  "wake": [
    396900,
    88200
  ],
  "plop": [
    573300,
    5292
  ],
  "splash0": [
    583884,
    18742
  ],
  "splash1": [
    621368,
    18742
  ],
  "splash2": [
    658852,
    18742
  ],
  "splash3": [
    696336,
    18742
  ]
};
export function createV20FishingAudio() {
  let firstWet = false, noiseBuffer = null, lastReel = -1e6, lastWater = -1e6, lastStress = -1e6, lastTrack = false, disposed = false;
  const owned = new Set();
  const bus = () => { const a = gameAudio.getSettings(), ctx = gameAudio.getPlaybackContext(); if (disposed || a.muted || !ctx || ctx.state !== "running")
    return null; return { ctx, g: a.masterVolume * a.sfxVolume }; };
  function trackNode(n) { owned.add(n); n.onended = () => { owned.delete(n); try {
    n.disconnect();
  }
  catch { } }; return n; }
  function tone(freq, dur, vol, offset = 0, type = "triangle", end = freq) { const b = bus(); if (!b || b.g <= 0)
    return; const { ctx, g } = b, t = ctx.currentTime + .008 + offset; const o = trackNode(ctx.createOscillator()), v = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(Math.max(.0001, vol * g), t + Math.min(.025, dur * .23)); v.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(v); v.connect(ctx.destination); o.start(t); o.stop(t + dur + .02); }
  function noise(dur, vol, freq = 1400, offset = 0, type = "bandpass", end = freq) { const b = bus(); if (!b || b.g <= 0)
    return; const { ctx, g } = b, t = ctx.currentTime + .008 + offset; if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const a = noiseBuffer.getChannelData(0);
    for (let i = 0; i < a.length; i++)
      a[i] = Math.random() * 2 - 1;
  } const n = trackNode(ctx.createBufferSource()), f = ctx.createBiquadFilter(), v = ctx.createGain(); n.buffer = noiseBuffer; f.type = type; f.Q.value = .85; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, end), t + dur); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(Math.max(.0001, vol * g), t + Math.min(.018, dur * .15)); v.gain.exponentialRampToValueAtTime(.0001, t + dur); n.connect(f); f.connect(v); v.connect(ctx.destination); n.start(t, Math.random() * .8, dur); }
  const note = (m, d, v, t = 0, kind = "triangle") => tone(440 * Math.pow(2, (m - 69) / 12), d, v, t, kind);
  // Native sample playback; all buffers and loop nodes are scoped to a single fishing session.
  let ambient = null, wake = null, splashIndex = 0, pcm;
  void loadPcm().then((value) => { if (!disposed)
    pcm = value; });
  function waterBuffer(ctx, key) {
    if (!pcm)
      return null;
    let buffers = decoded.get(ctx);
    if (!buffers) {
      buffers = new Map();
      decoded.set(ctx, buffers);
    }
    if (!buffers.has(key)) {
      const [offset, frames] = samples[key];
      const buffer = ctx.createBuffer(1, frames, 22050), out = buffer.getChannelData(0);
      for (let i = 0; i < frames; i++)
        out[i] = pcm.getInt16(offset + 2 * i, true) / 32768;
      buffers.set(key, buffer);
    }
    return buffers.get(key);
  }
  function waterNode(ctx, key, loop, rate, level) { const buffer = waterBuffer(ctx, key); if (!buffer)
    return null; const n = trackNode(ctx.createBufferSource()), gain = ctx.createGain(); n.buffer = buffer; n.loop = loop; n.playbackRate.value = rate; gain.gain.value = level; n.connect(gain); gain.connect(ctx.destination); const old = n.onended; n.onended = () => { old(); try {
    gain.disconnect();
  }
  catch { } }; n.start(); return { n, gain }; }
  function waterOne(key, power, rate = 1) { const b = bus(); if (!b || b.g <= 0)
    return; waterNode(b.ctx, key, false, rate, Math.min(1.4, power * b.g)); }
  function splash(power = .65) { if (power < .35) {
    waterOne('plop', power * 1.9, .87 + Math.random() * .26);
    return;
  } waterOne('splash' + (splashIndex++ % 4), power * 1.35, .87 + Math.random() * .25); }
  function waterMix(state) {
    const b = bus();
    const ctx = gameAudio.getPlaybackContext();
    if (!ctx)
      return;
    const phase = state.phase, active = phase === 'fight', a = state.activity?.state, surge = (state.activity?.mode === 'surge' ? a?.surge : a?.fight?.phase), rough = surge === 'active' || surge === 'struggle';
    const holding = active && (state.controls.action || state.activity?.mode === 'relaxed' || (state.activity?.mode === 'side' && a?.good > .55) || (state.activity?.mode === 'underwater' && a?.latched)), power = state.activity?.mode === 'surge' ? (a.tension ?? 0) / 100 : .3;
    if (b && b.g > 0) {
      if (!ambient)
        ambient = waterNode(ctx, 'ambient', true, 1, 0);
      if (!wake)
        wake = waterNode(ctx, 'wake', true, 1, 0);
    }
    const g = b?.g ?? 0;
    const end = ['landed', 'escaped', 'equipment_failure'].includes(phase);
    const base = end ? .24 : .68;
    const flow = active ? (rough ? .78 : holding ? .36 + power * .25 : .09) : 0;
    if (ambient)
      ambient.gain.gain.setTargetAtTime(base * g, ctx.currentTime, .12);
    if (wake) {
      wake.gain.gain.setTargetAtTime(flow * g, ctx.currentTime, .075);
      wake.n.playbackRate.setTargetAtTime(rough ? 1.23 : holding ? 1.02 + power * .12 : .85, ctx.currentTime, .13);
    }
  }
  function reel(power) { noise(.045, .045 + power * .04, 1800, 0, "bandpass", 1150); noise(.026, .025, 3200, .045, "highpass"); }
  function boss(r) { const legendary = r === "legendary", epic = r === "epic", k = legendary ? 1 : epic ? .84 : .68; noise(.45, .16 * k, 540, 0, "lowpass", 180); tone(76, .35, .19 * k, 0, "sine", 45); [48, 55, 54, 60].forEach((m, i) => { note(m, .22, .085 * k, i * .115, "triangle"); note(m + 12, .16, .034 * k, i * .115, "square"); }); note(43, .45, .09 * k, .36, "triangle"); note(67, .33, .055 * k, .36); }
  function victory(r) {
    const premium = ["rare", "epic", "legendary"].includes(r);
    gameAudio.duckMusicBriefly(premium ? 2500 : 1550, .28);
    splash(.65); // original ascending heroic phrase, not a Dragon Quest recording or melody
    const seq = premium ? [[72, 0, .14], [76, .13, .14], [79, .26, .18], [81, .43, .17], [79, .60, .15], [84, .76, .45]] : [[72, 0, .13], [76, .13, .13], [81, .26, .15], [84, .42, .38]];
    const scale = premium ? 1 : .82;
    for (const [m, t, d] of seq) {
      note(m, d, .13 * scale, .12 + t);
      note(m - 12, d, .055 * scale, .12 + t, "triangle");
      note(m + 12, d * .7, .020 * scale, .12 + t, "sine");
    }
    const end = premium ? .88 : .54;
    for (const m of [48, 55, 60, 64, 69, 72])
      note(m, .65, .055 * scale, end);
    noise(.13, .07, 5500, end, "highpass", 2200);
    if (premium) {
      for (const [i, m] of [84, 88, 91, 93].entries())
        note(m, .26, .044, end + .23 + i * .11, "sine");
    }
  }
  function event(previous, state, now) {
    if (disposed)
      return;
    waterMix(state);
    if (!firstWet && bus()) {
      firstWet = true;
      if (state.phase === "fight")
        splash(.7);
    }
    const phase = state.phase, old = previous.phase, a = state.activity?.state, p = previous.activity?.state, active = phase === "fight", hold = state.controls.action;
    if (phase !== old) {
      if (phase === "cast") {
        noise(.19, .13, 1300, 0, "bandpass", 4200);
        tone(180, .16, .045, 0, "triangle", 490);
      }
      if (phase === "waiting" && old === "cast")
        splash(.53);
      if (phase === "nibble")
        splash(.23);
      if (phase === "bite") {
        splash(.55);
        note(76, .09, .09);
        note(81, .13, .07, .1);
      }
      if (phase === "hook" || phase === "fight" && old === "prepare") {
        splash(.8);
        tone(320, .09, .09, 0, "triangle", 160);
      } /* Victory is triggered once by the reward lifecycle, not by input release. */
      if (phase === "escaped")
        splash(.9);
      if (phase === "equipment_failure") {
        noise(.13, .24, 3900, 0, "highpass", 1400);
        tone(470, .15, .11, 0, "square", 65);
        splash(.45);
      }
    }
    if (!active) {
      lastTrack = false;
      return;
    }
    const tension = state.activity.mode === "surge", power = tension ? (a.tension ?? 0) / 100 : .3, surge = (state.activity?.mode === 'surge' ? a?.surge : a?.fight?.phase);
    if (tension) {
      const prior = previous.activity?.mode === 'surge' ? p?.surge : p?.fight?.phase;
      if ((surge === "telegraph" || surge === "warning") && prior !== surge) {
        tone(175, .13, .09, 0, "sine", 130);
        tone(175, .13, .09, .18, "sine", 130);
        splash(.27);
      }
      if ((surge === "active" || surge === "struggle") && prior !== surge) {
        splash(1);
      }
    }
    const windingNow = hold && tension || state.activity.mode === 'relaxed' || (state.activity?.mode === 'side' && a?.good > .55) || a?.latched && a.velocity.y < -.025;
    if (windingNow && now - lastReel > (tension ? Math.max(95, 205 - power * 85) : state.activity.mode === 'relaxed' ? 380 : 225)) {
      lastReel = now;
      reel(power);
    }
    if (!hold && previous.controls.action) {
      waterOne("plop", .22, .85);
    }
    if (tension && power > .75 && now - lastStress > 460) {
      lastStress = now;
      tone(110 + power * 40, .16, .07, 0, "triangle", 75);
      noise(.16, .09, 900, 0, "bandpass", 1700);
    }
    const struggling = surge === "active" || surge === "struggle";
    if (now - lastWater > (struggling ? 330 : hold ? 950 : 2600)) {
      lastWater = now;
      splash(struggling ? .88 : hold ? .32 : .17);
    }
    if (state.activity.mode === "side") {
      const inside = a.good > .65;
      if (inside && !lastTrack) {
        tone(660, .07, .038, 0, "sine", 880);
        splash(.23);
      }
      lastTrack = inside;
    }
    if (state.activity.mode === 'underwater' && a?.latched && !p?.latched) {
      splash(.55);
      note(76, .10, .06);
    }
    if (state.activity?.mode === 'side' && previous.activity?.mode === 'side' && a.dir !== p.dir) {
      splash(.62);
    }
    if (a?.contacts > (p?.contacts ?? 0)) {
      noise(.095, .10, 720, 0, 'bandpass', 420);
    }
  }
  return { boss, event, victory, dispose() { disposed = true; for (const n of owned)
      try {
        n.stop();
      }
      catch { } owned.clear(); } };
}
