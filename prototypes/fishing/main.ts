import './style.css';
import { loadFishingFrenzyArt, type FishingFrenzyArtBundle } from '../../src/shared/donor/fishing-frenzy/fishingFrenzyArt';
import { BAITS, FISHING_LOCATIONS, HOOKS, LINES, PROGRESSION_FISH, RODS, type FishingLocation, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { clamp, FISHING_HZ } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing, STEER_SCALE } from '../../src/shared/fishing/progression/engine';
import { castMeter } from '../../src/shared/fishing/progression/precision';
import { drawWater } from './draw';
import { createFishingScenarioForDev } from './scenario';
import { compatibleFishingFollowUp } from '../../src/shared/fishing/progression/profiles';

if (!import.meta.env.DEV) throw new Error('Bản chơi thử câu cá chỉ chạy ở chế độ phát triển.');

const MODES: Record<FishingMode, string> = {
  relaxed: 'Câu thư giãn', precision: 'Câu chuẩn nhịp', tracking: 'Bám theo cá',
  tension: 'Ghìm dây câu', underwater: 'Dẫn lưỡi dưới nước',
};
const FIGHT = {
  calm: 'Cá bơi chậm', warning: 'Cá sắp giật mạnh!', struggle: 'Cá đang vùng', resistance: 'Cá ghì dây',
  dive: 'Cá lặn sâu', exhaustion: 'Cá thấm mệt', recovery: 'Cá hồi sức', final: 'Cá vùng lần cuối!',
};
const FAILURES = {
  slack: 'Dây chùng, cá tuột mất.', line_snap: 'Dây đã đứt.', hook_failure: 'Lưỡi câu bị hỏng.',
  rod_break: 'Cần đã gãy.', early_hook: 'Cá mới rỉa mồi, bạn giật cần hơi sớm.',
  missed_bite: 'Bạn lỡ nhịp cá cắn.', lost_tracking: 'Cá thoát khỏi vùng giữ.',
  missed_timing: 'Cá tuột vì lỡ nhịp.', timeout: 'Lượt câu đã hết giờ.',
};

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error('Missing preview element ' + id);
  return found as T;
}

const mode = element<HTMLSelectElement>('mode');
const locationSelect = element<HTMLSelectElement>('location');
const fish = element<HTMLSelectElement>('fish');
const rod = element<HTMLSelectElement>('rod');
const line = element<HTMLSelectElement>('line');
const hook = element<HTMLSelectElement>('hook');
const bait = element<HTMLSelectElement>('bait');
const condition = element<HTMLSelectElement>('condition');
const followUp = element<HTMLSelectElement>('follow-up');
const followUpField = element('follow-up-field');
const seed = element<HTMLInputElement>('seed');
const canvas = element<HTMLCanvasElement>('water');
const context = canvas.getContext('2d');
if (!context) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
const action = element<HTMLButtonElement>('action');
const cue = element('cue');
const meter = element('meter');
const indicator = element('marker');
const zone = element('safe-zone');
const instruction = element('instruction');
const durability = element('durability');
const meterLabel = element('meter-label');
const meterNumber = element('meter-number');
const locationName = element('location-name');
const tensionPanel = element('tension-panel');
const tensionZone = element('tension-zone');
const tensionProgressBar = element('tension-progress-bar');
const tensionProgressValue = element('tension-progress-value');
const tensionStaminaBar = element('tension-stamina-bar');
const tensionStaminaValue = element('tension-stamina-value');
const tensionInputState = element('tension-input-state');
const tensionStressBar = element('tension-stress-bar');
const tensionStressValue = element('tension-stress-value');
const devDifficulty = element('dev-difficulty');

function options(select: HTMLSelectElement, entries: readonly (readonly [string, string])[]) {
  const old = select.value;
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  if (entries.some(([value]) => value === old)) select.value = old;
}

for (const [select, choices] of [[rod, RODS], [hook, HOOKS], [bait, BAITS]] as const) {
  options(select, Object.entries(choices).map(([key, item]) => [key, item.name]));
}
options(mode, Object.entries(MODES));
hook.value = 'hook_standard';

let state = createFishingState();
const model = () => {
  const rodId = rod.value as keyof typeof RODS;
  const currentRod = RODS[rodId];
  const spot = locationSelect.value as FishingLocation;
  const fishDepth = PROGRESSION_FISH.find((entry) => entry.sku === fish.value)?.depth ?? .25;
  return createFishingScenarioForDev({
    sessionId: 'fishing-playtest', worldId: 'fishing-playtest', anglerId: 'playtest', location: spot,
    seed: Math.max(0, Math.min(Number(seed.value) || 0, 0xffffffff)) >>> 0,
    mode: mode.value as FishingMode, depth: Math.min(currentRod.range, fishDepth),
    equipment: { rod: rodId, line: line.value as keyof typeof LINES, hook: hook.value as keyof typeof HOOKS,
      bait: bait.value as keyof typeof BAITS, rodInstanceId: 'playtest-rod', durability: currentRod.maximum * Number(condition.value) },
    environment: { weather: 'clear', light: 'dusk', season: 'summer' },
  }, fish.value, followUp.value ? [followUp.value as FishingMode] : []);
};

function refreshChoices() {
  const selectedMode = mode.value as FishingMode;
  const spots = Object.entries(FISHING_LOCATIONS).filter(([, spot]) => (spot.modes as readonly FishingMode[]).includes(selectedMode));
  options(locationSelect, spots.map(([key, spot]) => [key, spot.label.replace(/ — .*/, '')]));
  const next = compatibleFishingFollowUp(locationSelect.value as FishingLocation, selectedMode);
  options(followUp, next ? [['', 'Một chặng'], [next, MODES[next]]] : [['', 'Một chặng']]);
  followUpField.hidden = !next;
  options(fish, PROGRESSION_FISH.filter((entry) => entry.habitat.includes(locationSelect.value as FishingLocation) &&
    entry.modes.includes(selectedMode)).map((entry) => [entry.sku, entry.labelVi]));
  options(line, Object.entries(LINES).filter(([, gear]) => RODS[rod.value as keyof typeof RODS].power >= gear.minimumPower)
    .map(([key, gear]) => [key, gear.name]));
}

refreshChoices();
let encounter = model();
let art: FishingFrenzyArtBundle | null = null;
void loadFishingFrenzyArt(PROGRESSION_FISH.map((entry) => entry.spriteUrl)).then((bundle) => { art = bundle; }).catch(() => {
  document.body.dataset.artUnavailable = 'true';
});

let held = false;
let tapQueued = false;
let actionPointer: number | null = null;
let dragPointer: number | null = null;
let aim = { x: NEUTRAL_CONTROLS.x, y: NEUTRAL_CONTROLS.y };
const arrows = new Set<string>();
let accumulator = 0;
let lastTime = 0;
let audio: AudioContext | null = null;

function cueSound(frequency: number, length: number) {
  if (!audio || audio.state !== 'running') return;
  const node = audio.createOscillator();
  const gain = audio.createGain();
  node.frequency.value = frequency;
  gain.gain.setValueAtTime(.055, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + length);
  node.connect(gain).connect(audio.destination);
  node.onended = () => { node.disconnect(); gain.disconnect(); };
  node.start();
  node.stop(audio.currentTime + length);
}

function startAction() {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume().catch(() => {});
  if (isFishingTerminal(state)) {
    if (document.body.dataset.phase !== state.phase) return;
    reset();
  }
  if (!held) tapQueued = true;
  held = true;
}

function releaseInput() {
  tapQueued = false;
  held = false;
  arrows.clear();
  if (actionPointer !== null && action.hasPointerCapture(actionPointer)) action.releasePointerCapture(actionPointer);
  if (dragPointer !== null && canvas.hasPointerCapture(dragPointer)) canvas.releasePointerCapture(dragPointer);
  actionPointer = null;
  dragPointer = null;
  if (state.activity?.mode === 'underwater') {
    aim = {
      x: Math.round(state.activity.state.hook.x * STEER_SCALE),
      y: Math.round(state.activity.state.hook.y * STEER_SCALE),
    };
  }
  accumulator = 0;
  lastTime = 0;
}

function reset() {
  releaseInput();
  refreshChoices();
  encounter = model();
  state = createFishingState();
  aim = { x: NEUTRAL_CONTROLS.x, y: NEUTRAL_CONTROLS.y };
  locationName.textContent = FISHING_LOCATIONS[encounter.location].label.replace(/ — .*/, '');
  present();
}

const listeners = new AbortController();
const listenerOptions = { signal: listeners.signal };
for (const input of [mode, locationSelect, fish, rod, line, hook, bait, condition, followUp, seed]) input.addEventListener('change', reset, listenerOptions);
element('reset').addEventListener('click', reset, listenerOptions);
action.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || actionPointer !== null) return;
  startAction();
  actionPointer = event.pointerId;
  action.setPointerCapture(event.pointerId);
}, listenerOptions);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  action.addEventListener(name, (event) => {
    if (actionPointer !== event.pointerId) return;
    held = false;
    actionPointer = null;
    if (name === 'pointercancel') tapQueued = false;
  }, listenerOptions);
}
action.addEventListener('click', (event) => {
  if (event.detail !== 0 || held) return;
  startAction();
  held = false;
}, listenerOptions);

function drag(event: PointerEvent) {
  const box = canvas.getBoundingClientRect();
  aim = { x: Math.round(clamp((event.clientX - box.left) / box.width) * STEER_SCALE),
    y: Math.round(clamp((event.clientY - box.top) / box.height) * STEER_SCALE) };
}
canvas.addEventListener('pointerdown', (event) => {
  if (state.activity?.mode !== 'underwater' || state.phase !== 'fight' || dragPointer !== null || event.button !== 0) return;
  dragPointer = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
  drag(event);
}, listenerOptions);
canvas.addEventListener('pointermove', (event) => { if (dragPointer === event.pointerId) drag(event); }, listenerOptions);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  canvas.addEventListener(name, (event) => {
    if (dragPointer !== event.pointerId) return;
    dragPointer = null;
    if (name === 'pointercancel') releaseInput();
  }, listenerOptions);
}

window.addEventListener('keydown', (event) => {
  if (event.target instanceof Element && event.target.matches('input, select, button:not(#action)')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat && !action.disabled) startAction();
  }
  if (state.activity?.mode === 'underwater' && state.phase === 'fight' && event.key.startsWith('Arrow')) {
    event.preventDefault();
    arrows.add(event.key);
  }
}, listenerOptions);
window.addEventListener('keyup', (event) => {
  if (event.code === 'Space') held = false;
  arrows.delete(event.key);
}, listenerOptions);
window.addEventListener('blur', releaseInput, listenerOptions);
window.addEventListener('orientationchange', releaseInput, listenerOptions);
document.addEventListener('visibilitychange', releaseInput, listenerOptions);

function meterView(label: string, value: number, low = 0, high = value, range = false) {
  meterLabel.textContent = label;
  meterNumber.textContent = Math.round(value * 100) + '%';
  meter.classList.toggle('range', range);
  indicator.style.left = value * 100 + '%';
  zone.style.left = low * 100 + '%';
  zone.style.width = (high - low) * 100 + '%';
}

function present() {
  const activity = state.activity;
  canvas.dataset.hookTarget = aim.x + ',' + aim.y;
  canvas.dataset.hookDepth = activity?.mode === 'underwater' ? activity.state.hook.y.toFixed(3) : '';
  let status = 'Sẵn sàng';
  let tip = 'Bấm nút hoặc phím cách để quăng câu.';
  let actionText = 'Quăng câu';
  action.disabled = false;
  tensionPanel.hidden = true;
  delete meter.dataset.tensionZone;
  meter.style.removeProperty('--safe-low');
  meter.style.removeProperty('--safe-high');
  meterView('Tiến độ', 0);
  const remainingDurability = Math.max(0, encounter.equipment.durability - state.wear);
  const maxDurability = RODS[encounter.equipment.rod].maximum;
  durability.textContent = remainingDurability.toFixed(1) + ' / ' + maxDurability;
  durability.dataset.low = String(remainingDurability / maxDurability <= .2);
  const activeWidth = activity?.mode === 'tension'
    ? activity.state.high - activity.state.low
    : activity?.mode === 'tracking'
      ? activity.state.width
      : activity?.mode === 'precision'
        ? activity.state.bar.targetWidth
        : encounter.safeWidth;
  devDifficulty.textContent = 'DEV · Độ hiếm: ' + encounter.fish.rarity
    + ' · Sức cá: ' + encounter.strength.toFixed(2)
    + ' · Vùng xanh: ' + (activeWidth * 100).toFixed(1) + '%';
  if (state.phase === 'cast' && encounter.mode === 'precision') {
    const range = RODS[encounter.equipment.rod].range;
    const target = encounter.depth / range;
    meterView('Tầm ném', castMeter(state.phaseTicks), clamp(target - .09), clamp(target + .09), true);
    status = 'Canh tầm ném'; tip = 'Chạm khi vạch sáng vào vùng xanh.'; actionText = 'Chốt tầm ném';
  } else if (state.phase === 'cast' || state.phase === 'waiting' || state.phase === 'nibble') {
    status = state.phase === 'nibble' ? 'Phao khẽ rung' : 'Chờ cá cắn';
    tip = 'Đợi phao chìm hẳn rồi mới giật cần.'; actionText = 'Giật cần';
  } else if (state.phase === 'bite') {
    status = 'Cá cắn câu!'; tip = 'Giật cần ngay khi phao chìm.'; actionText = 'Giật cần';
    meterView('Thời gian giật cần', clamp(1 - state.phaseTicks / encounter.biteTicks));
  } else if (state.phase === 'hook') {
    status = 'Cá mắc câu'; tip = 'Chuẩn bị kéo cá.'; actionText = 'Kéo cá';
  } else if (state.phase === 'fight' && activity) {
    if (activity.mode === 'tension') {
      const { tension, low, high, progress, stamina, zone, lineLoad, slackRisk, fight } = activity.state;
      status = FIGHT[fight.phase];
      tensionPanel.hidden = false;
      meter.dataset.tensionZone = zone;
      meter.style.setProperty('--safe-low', low * 100 + '%');
      meter.style.setProperty('--safe-high', high * 100 + '%');
      tensionZone.dataset.zone = zone;
      tensionZone.textContent = zone === 'overload' ? 'Quá tải dây' : zone === 'slack' ? 'Dây đang chùng' : 'Vùng an toàn';
      const progressPct = Math.round(progress * 100) + '%';
      const staminaPct = Math.round(stamina * 100) + '%';
      const stressPct = Math.round(lineLoad * 100) + '%';
      tensionProgressBar.style.width = progressPct;
      tensionProgressValue.textContent = progressPct;
      tensionStaminaBar.style.width = staminaPct;
      tensionStaminaValue.textContent = staminaPct;
      tensionStressBar.style.width = stressPct;
      tensionStressValue.textContent = stressPct;
      tensionInputState.textContent = state.controls.action ? 'Đang giữ · Cuốn dây' : 'Đang thả · Nhả dây';
      tip = zone === 'overload'
        ? 'Dây quá căng · thả tay ngay để tránh đứt dây và mòn cần!'
        : zone === 'slack'
          ? (slackRisk > .45 ? 'Dây chùng sắp tuột cá · giữ nút ngay!' : 'Dây đang chùng · giữ nút để cuốn và căng dây.')
          : fight.phase === 'warning'
            ? 'Cá sắp giật mạnh · chuẩn bị thả tay để đón đợt vùng!'
            : fight.phase === 'exhaustion'
              ? 'Cá thấm mệt · giữ nút để cuốn nhanh vào bờ!'
              : 'Đang kéo vào bờ · giữ để cuốn, thả nhẹ khi cá vùng mạnh.';
      meterView('Độ căng dây', tension, low, high, true);
      actionText = state.controls.action ? 'Đang cuốn dây · Thả tay để giảm căng (Phím Cách)' : 'Giữ để cuốn dây · Thả để nhả (Phím Cách)';
    } else if (activity.mode === 'tracking') {
      const { fish: position, center, width, progress, fight } = activity.state;
      status = FIGHT[fight.phase];
      tip = 'Giữ để đưa vùng bắt sang phải, thả để lùi. Kéo được ' + Math.round(progress * 100) + '%.';
      meterView('Vị trí cá', position, center - width / 2, center + width / 2, true); actionText = 'Giữ để nâng vùng bắt';
    } else if (activity.mode === 'precision') {
      const { bar, result, cooldown } = activity.state;
      status = result === 'perfect' ? 'Chuẩn nhịp!' : result === 'hit' ? 'Đúng nhịp' : result === 'miss' ? 'Lỡ nhịp' : 'Canh nhịp kéo';
      tip = 'Chạm khi vạch vào vùng xanh. Kéo được ' + Math.round(bar.progress * 100) + '%.';
      meterView('Nhịp kéo', bar.pointerNorm, bar.targetCenter - bar.targetWidth / 2, bar.targetCenter + bar.targetWidth / 2, true);
      actionText = 'Kéo đúng nhịp';
      action.disabled = cooldown > 0;
    } else if (activity.mode === 'underwater') {
      const { capture, contacts, latched } = activity.state;
      status = latched ? 'Đã móc được cá' : 'Dẫn lưỡi đến cá';
      tip = latched ? 'Đưa cá lên mặt nước. Số lần va: ' + contacts + '/3.' : 'Kéo trên mặt nước hoặc dùng các phím mũi tên. Tránh vật cản.';
      meterView('Bám lưỡi', capture); actionText = 'Điều khiển trên mặt nước'; action.disabled = true;
    } else {
      status = 'Đang kéo cá lên'; tip = 'Cá đã mắc câu.'; actionText = 'Đang kéo cá'; action.disabled = true;
      meterView('Tiến độ', activity.progress);
    }
  } else if (isFishingTerminal(state)) {
    status = state.phase === 'landed' ? 'Bắt được ' + encounter.fish.labelVi + '!' : FAILURES[state.failure ?? 'timeout'];
    tip = state.phase === 'landed'
      ? encounter.sizeCm + ' cm · ' + encounter.weightGrams + ' g'
      : state.failure === 'line_snap'
        ? 'Dây đứt vì quá tải quá lâu — thả tay sớm hơn khi cá vùng mạnh.'
        : state.failure === 'rod_break'
          ? 'Cần gãy vì độ bền đã về 0 — cần sửa hoặc đổi cần chắc hơn.'
          : state.failure === 'slack'
            ? 'Dây chùng quá lâu khiến cá thoát — giữ lực trong vùng xanh.'
            : 'Bạn có thể thử lại với bộ đồ hiện tại.';
    meterView('Tiến độ', state.phase === 'landed' ? 1 : 0); actionText = 'Câu lại';
  }
  if (encounter.stages.length > 1 && !isFishingTerminal(state)) {
    status = (state.stageIndex + 1) + '/' + encounter.stages.length + ' · ' + status;
  }
  if (cue.textContent !== status) cue.textContent = status;
  cue.dataset.failure = isFishingTerminal(state) ? (state.failure ?? '') : '';
  instruction.textContent = tip;
  action.textContent = actionText;
  action.classList.toggle('is-holding', Boolean(state.controls.action) && !isFishingTerminal(state));
  document.body.dataset.phase = state.phase;
  document.body.dataset.holding = String(state.controls.action);
  document.body.dataset.tick = String(state.tick);
}

let frameId = 0;
let lastReadout = 0;
function frame(now: number) {
  if (!document.hidden) {
    accumulator += lastTime ? Math.min(100, now - lastTime) : 0;
    lastTime = now;
    const duration = 1000 / FISHING_HZ;
    while (accumulator >= duration && !isFishingTerminal(state)) {
      accumulator -= duration;
      if (arrows.size) {
        const dx = Number(arrows.has('ArrowRight')) - Number(arrows.has('ArrowLeft'));
        const dy = Number(arrows.has('ArrowDown')) - Number(arrows.has('ArrowUp'));
        aim = { x: clamp(aim.x + dx * 3, 0, STEER_SCALE), y: clamp(aim.y + dy * 3, 0, STEER_SCALE) };
      }
      if (tapQueued && state.controls.action && !held) {
        state = stepFishing(state, encounter, { ...aim, action: false });
        continue;
      }
      const next = state.phase !== 'prepare' || held || tapQueued
        ? stepFishing(state, encounter, { ...aim, action: held || tapQueued }) : state;
      tapQueued = false;
      if (next.phase !== state.phase) {
        if (next.phase === 'bite') cueSound(640, .18);
        else if (next.phase === 'nibble') cueSound(252, .10);
        else if (next.phase === 'landed') cueSound(830, .26);
        else if (next.phase === 'equipment_failure') cueSound(132, .23);
      }
      state = next;
    }
    if (isFishingTerminal(state)) accumulator = 0;
    if (context) drawWater(context, encounter, state, art, now / 1000);
    if (now - lastReadout >= 1000 / 30) {
      present();
      lastReadout = now;
    }
  }
  frameId = requestAnimationFrame(frame);
}

const cleanup = () => {
  cancelAnimationFrame(frameId);
  listeners.abort();
  if (audio) void audio.close();
};
window.addEventListener('pagehide', (event) => { if (!event.persisted) cleanup(); }, listenerOptions);
if (import.meta.hot) import.meta.hot.dispose(cleanup);
reset();
frameId = requestAnimationFrame(frame);
