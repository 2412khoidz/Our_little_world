import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { FishingModalFrame } from '../donor/FishingModalFrame';
import { gameAudio } from '../../game/audio/gameAudioManager';
import { FISHING_LOCATIONS, RODS } from '../../shared/fishing/progression/catalog';
import { FISHING_V20 } from '../../shared/fishing/progression/balanceV19';
import { clamp, type FishingEncounter } from '../../shared/fishing/progression/encounter';
import { fishingSilverCatch, isFishingTerminal, STEER_SCALE, type FishingState } from '../../shared/fishing/progression/engine';
import type { Facing8 } from '../../shared/movement/facing8';
import type { AvatarConfig } from '../../shared/types';
import { fishingHud, fishingSound, modeName } from './fishingHud';
import { createV20FishingAudio } from './fishingAudioV20';
import { createV19FishingScene, SIDE_SCENE_HEIGHT } from './fishingSceneV19';
import { createFishingScene, loadFishingSceneArt, SCENE_HEIGHT, SCENE_WIDTH, type FishingSceneArt } from './fishingScene';
import './fishingProduction.css';

/** Host owns authority, clock and input. Remount with the encounter ID when starting a new cast. */
export interface FishingProductionProps {
  encounter: FishingEncounter;
  avatar: AvatarConfig;
  avatarSheet?: CanvasImageSource;
  facing: Facing8;
  readState: () => FishingState;
  /** Increment after applying an authoritative reconnect snapshot for this encounter. */
  syncEpoch?: number;
  statusMessage?: string;
  onAction: (held: boolean) => void;
  onAim: (x: number, y: number) => void;
  onRelease: () => void;
  onCancel: () => void;
  onClose: () => void;
}

export function FishingProductionView(props: FishingProductionProps) {
  const { encounter, avatar, avatarSheet, facing } = props;
  const handlers = useRef(props);
  useLayoutEffect(() => { handlers.current = props; });
  const panel = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const actionPointer = useRef<number | null>(null);
  const steerPad = useRef<HTMLDivElement>(null);
  const dragPointer = useRef<{ id: number; target: HTMLElement } | null>(null);
  const stick = useRef<HTMLDivElement>(null);
  const aimReset = useRef(0);
  const analog = useRef<{ id: number; x: number; y: number } | null>(null);
  const ended = useRef(false);
  const cancelAt = useRef<number | null>(null);

  const close = () => {
    if (ended.current || cancelAt.current !== null) return;
    const host = handlers.current;
    host.onRelease();
    if (isFishingTerminal(host.readState())) {
      ended.current = true;
      host.onClose();
    } else {
      cancelAt.current = performance.now();
      host.onCancel();
    }
  };

  useEffect(() => {
    const element = panel.current;
    const surface = canvas.current;
    const pad = steerPad.current;
    const action = button.current;
    const knob = stick.current;
    if (!element || !surface || !action || !pad || !knob) return;
    const ctx = surface.getContext('2d');
    const render = ctx && (encounter.version >= FISHING_V20
      ? createV19FishingScene(ctx, encounter, avatar, facing)
      : createFishingScene(ctx, encounter, avatar, facing));
    const cue = element.querySelector<HTMLElement>('[data-cue]')!;
    const stage = element.querySelector<HTMLElement>('[data-stage]')!;
    const condition = element.querySelector<HTMLElement>('[data-condition]')!;
    const catchReveal = element.querySelector<HTMLElement>('[data-catch]')!;
    const sidePad = element.querySelector<HTMLElement>('[data-side-pad]')!;
    const trophy = element.querySelector<HTMLCanvasElement>('[data-trophy]')!;
    const trophyName = element.querySelector<HTMLElement>('[data-trophy-name]')!;
    const trophyDetails = element.querySelector<HTMLElement>('[data-trophy-details]')!;
    const boss = element.querySelector<HTMLElement>('[data-rare-bite]')!;
    let trophyDrawn = false;
    const fishingAudio = encounter.version >= FISHING_V20 ? createV20FishingAudio() : null;
    let lastAudioUpdate = -1000;
    const error = element.querySelector<HTMLElement>('[data-art-error]')!;
    const meter = element.querySelector<HTMLElement>('[data-meter]')!;
    const marker = meter.querySelector<HTMLElement>('i')!;
    const zone = meter.querySelector<HTMLElement>('b')!;
    const meterCaption = element.querySelector<HTMLElement>('[data-meter-caption]')!;
    const readouts = [...element.querySelectorAll<HTMLProgressElement>('progress')];
    const arrows = new Set<string>();
    const abort = new AbortController();
    let keyboardHeld = false;
    const release = () => {
      arrows.clear();
      keyboardHeld = false;
      if (actionPointer.current !== null && action.hasPointerCapture(actionPointer.current)) action.releasePointerCapture(actionPointer.current);
      const drag = dragPointer.current;
      if (drag?.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id);
      const motion = analog.current;
      analog.current = null;
      if (motion && pad.hasPointerCapture(motion.id)) pad.releasePointerCapture(motion.id);
      knob.style.removeProperty('transform');
      actionPointer.current = null;
      dragPointer.current = null;
      element.removeAttribute('data-aiming');
      handlers.current.onRelease();
    };
    let art: FishingSceneArt | null = null;
    void loadFishingSceneArt(avatar, avatarSheet).then((result) => {
      if (abort.signal.aborted) return;
      art = result;
      error.hidden = Boolean(render && result.body && result.ranch && result.fish?.manifest.frames[encounter.fish.sku]);
      surface.dataset.assets = error.hidden ? 'ready' : 'partial';
    }).catch(() => { if (!abort.signal.aborted) error.hidden = false; });

    let previous = handlers.current.readState();
    let syncEpoch = handlers.current.syncEpoch;
    let terminalStart = performance.now();
    let lastSound = -1000;
    let lastHud = -1000;
    let lastKeyAim = -1000;
    let x = previous.controls.x;
    let y = previous.controls.y;
    let startedAiming = aimReset.current;
    let frame = 0;
    const update = (now: number) => {
      if (ended.current) return;
      const state = handlers.current.readState();
      const resynced = syncEpoch !== handlers.current.syncEpoch || state.tick < previous.tick;
      syncEpoch = handlers.current.syncEpoch;
      const terminal = isFishingTerminal(state);
      const cancelled = cancelAt.current !== null;
      if (state.activity?.mode !== previous.activity?.mode && (previous.activity?.mode === 'side' || previous.activity?.mode === 'underwater')) release();
      const sideScene = state.activity?.mode === 'side';
      const height = sideScene ? SIDE_SCENE_HEIGHT : SCENE_HEIGHT;
      if (surface.height !== height) {
        surface.height = height;
        if (element.contains(document.activeElement)) (sideScene ? surface : action).focus({ preventScroll: true });
      }
      if (terminal && !isFishingTerminal(previous)) {
        terminalStart = now;
        release();
      } else if (resynced) {
        release();
        x = state.controls.x;
        y = state.controls.y;
      }
      if (cancelled && now - cancelAt.current! >= 280) {
        ended.current = true;
        handlers.current.onClose();
        return;
      }
      const elapsed = cancelled ? now - cancelAt.current! : terminal ? now - terminalStart : 0;
      if (cancelled) fishingAudio?.dispose();
      if (!document.hidden) {
        const pose = render?.(state, art, now, elapsed, cancelled);
        if (pose && surface.dataset.pose !== pose) surface.dataset.pose = pose;
        if (!cancelled && !resynced) {
          if (fishingAudio) {
            if (state.tick !== previous.tick || now - lastAudioUpdate > 80) {
              lastAudioUpdate = now;
              fishingAudio.event(previous, state, now);
            }
            if (state.phase === 'bite' && previous.phase !== 'bite' && ['rare','epic','legendary'].includes(encounter.fish.rarity)) fishingAudio.boss(encounter.fish.rarity);
            if (state.phase === 'landed' && previous.phase !== 'landed') fishingAudio.victory(encounter.fish.rarity);
          }
          const sound = fishingAudio ? null : fishingSound(previous, state);
          if (sound && (now - lastSound > 125 || terminal || state.phase === 'bite')) {
            lastSound = now;
            if (sound === 'catch') gameAudio.playStinger(['rare', 'epic', 'legendary'].includes(encounter.fish.rarity) ? 'rare' : 'fish');
            else gameAudio.playSfx(sound, { volumeScale: .52 });
          }
        }
        const motion = analog.current;
        if (!cancelled && !terminal && state.activity?.mode === 'underwater' && (arrows.size || motion) && now - lastKeyAim >= 12) {
          if (startedAiming !== aimReset.current) {
            startedAiming = aimReset.current;
            x = state.controls.x;
            y = state.controls.y;
          }
          const step = 3 * Math.min(2, (now - lastKeyAim) / (1000 / 60));
          lastKeyAim = now;
          const vx = motion?.x ?? Number(arrows.has('ArrowRight')) - Number(arrows.has('ArrowLeft'));
          const vy = motion?.y ?? Number(arrows.has('ArrowDown')) - Number(arrows.has('ArrowUp'));
          x = clamp(x + step * vx, 0, STEER_SCALE);
          y = clamp(y + step * vy, 0, STEER_SCALE);
          handlers.current.onAim(Math.round(x), Math.round(y));
        }
        if (now - lastHud >= 1000 / 30 || state.phase !== previous.phase) {
          lastHud = now;
          const hud = fishingHud(encounter, state);
          const setText = (node: HTMLElement, value: string) => { if (node.textContent !== value) node.textContent = value; };
          setText(cue, cancelled ? 'Đã hủy lượt' : hud.cue);
          setText(action, hud.action);
          action.disabled = cancelled || hud.disabled || (encounter.version >= FISHING_V20 && terminal && elapsed < 900);
          element.dataset.phase = state.phase;
          element.dataset.maneuver = state.maneuver?.kind ?? '';
          element.dataset.holding = String(state.controls.action);
          action.classList.toggle('is-reeling', state.controls.action && state.phase === 'fight');
          const stageMode = encounter.stages[state.stageIndex] ?? encounter.mode;
          setText(stage, (encounter.version >= FISHING_V20 && stageMode === 'tracking' ? 'Ghìm hướng' : modeName[stageMode]) +
            (encounter.stages.length > 1 ? ' · ' + (state.stageIndex + 1) + '/' + encounter.stages.length : ''));
          setText(condition, Math.max(0, encounter.equipment.durability - state.wear).toFixed(1) + ' / ' + RODS[encounter.equipment.rod].maximum);
          surface.dataset.steer = String(state.phase === 'fight' && state.activity?.mode === 'underwater');
          const sideActive = state.phase === 'fight' && sideScene;
          pad.hidden = !sideActive && surface.dataset.steer !== 'true';
          pad.setAttribute('aria-label', sideActive ? 'Analog ghìm hướng' : 'Analog dẫn lưỡi câu');
          element.dataset.side = String(sideActive);
          sidePad.hidden = !sideActive;
          action.hidden = sideActive;
          meter.dataset.surge = String(state.phase === 'fight' && state.activity?.mode === 'surge');
          if (meter.dataset.surge === 'true') meter.style.setProperty('--tension', (hud.meter?.value ?? 0) * 100 + '%');
          boss.hidden = encounter.version < FISHING_V20 || !['rare', 'epic', 'legendary'].includes(encounter.fish.rarity)
            || (state.phase !== 'bite' && !(state.phase === 'hook' && state.stageIndex === 0));
          if (!boss.hidden) setText(boss, state.phase === 'bite' ? 'Cá hiếm cắn câu!' : encounter.fish.labelVi);
          element.dataset.steer = surface.dataset.steer;
          catchReveal.hidden = state.phase !== 'landed' || elapsed < 400;
          if (!catchReveal.hidden && encounter.version >= FISHING_V20) {
            setText(trophyName, encounter.fish.labelVi);
            setText(trophyDetails, encounter.sizeCm + ' cm · ' + (encounter.weightGrams / 1000).toFixed(2) + ' kg');
            const sprite = art?.fish?.manifest.frames[encounter.fish.sku];
            if (sprite && !trophyDrawn) {
              const display = trophy.getContext('2d');
              const { x, y, w, h } = sprite.frame;
              const scale = Math.max(1, Math.floor(Math.min(144 / w, 78 / h)));
              if (display) {
                display.imageSmoothingEnabled = false;
                display.drawImage(art!.fish!.image, x, y, w, h, Math.floor((160 - w * scale) / 2), Math.floor((88 - h * scale) / 2), w * scale, h * scale);
              }
              trophyDrawn = true;
            }
          } else if (!catchReveal.hidden) {
            setText(trophyName, encounter.fish.labelVi + (fishingSilverCatch(state) ? ' · Cá bạc' : '') + ' · ' + encounter.sizeCm + ' cm');
          }
          meter.hidden = !hud.meter;
          meterCaption.hidden = !hud.meter;
          if (hud.meter) {
            const { label, value, low = 0, high = value } = hud.meter;
            setText(meterCaption, label + ' · ' + Math.round(value * 100) + '%');
            marker.style.left = value * 100 + '%';
            zone.style.left = low * 100 + '%';
            zone.style.width = meter.dataset.surge === 'true' ? '100%' : (high - low) * 100 + '%';
            meter.dataset.range = String(hud.meter.low !== undefined);
          }
          for (const [index, value] of [hud.progress, hud.stamina, hud.overload].entries()) {
            const progress = readouts[index];
            if (!progress) continue;
            const row = progress.parentElement!;
            row.hidden = value === undefined;
            if (value !== undefined) progress.value = value;
            if (index === 2) {
              const caption = hud.overloadLabel ?? 'Quá tải';
              if (progress.getAttribute('aria-label') !== caption) {
                progress.setAttribute('aria-label', caption);
                if (row.firstChild) row.firstChild.textContent = caption + ' ';
              }
            }
          }
        }
      }
      previous = state;
      frame = requestAnimationFrame(update);
    };
    const options = { signal: abort.signal };
    element.closest('[role=dialog]')?.querySelector<HTMLButtonElement>('[aria-label="Đóng"]')?.addEventListener('click', () => {
      if (!isFishingTerminal(handlers.current.readState())) gameAudio.playSfx('ui_select');
    }, options);
    function sideKey(key: string) {
      if (['ArrowLeft', 'a', 'A'].includes(key)) return 'ArrowLeft';
      if (['ArrowRight', 'd', 'D'].includes(key)) return 'ArrowRight';
    }
    function updateSideInput() {
      handlers.current.onAim(arrows.size !== 1 ? 128 : arrows.has('ArrowLeft') ? 0 : 255, 23);
    }
    window.addEventListener('keydown', (event) => {
      if (cancelAt.current !== null || ended.current) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      const state = handlers.current.readState();
      if (event.code === 'Space' && !isFishingTerminal(state) && !(target instanceof HTMLButtonElement && target !== action)) {
        event.preventDefault();
        if (!event.repeat && !action.disabled) {
          keyboardHeld = true;
          void gameAudio.unlock();
          handlers.current.onAction(true);
        }
      }
      const key = sideKey(event.key);
      if (state.activity?.mode === 'side' && state.phase === 'fight' && key) {
        event.preventDefault();
        arrows.add(key);
        updateSideInput();
        return;
      }
      if (state.activity?.mode === 'underwater' && state.phase === 'fight' && event.key.startsWith('Arrow')) {
        event.preventDefault();
        if (!arrows.size) { x = state.controls.x; y = state.controls.y; }
        arrows.add(event.key);
      }
    }, options);
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space' && keyboardHeld) {
        keyboardHeld = false;
        handlers.current.onAction(false);
      }
      const key = sideKey(event.key);
      if (handlers.current.readState().activity?.mode === 'side' && key) {
        if (arrows.delete(key)) updateSideInput();
      } else arrows.delete(event.key);
    }, options);
    window.addEventListener('blur', release, options);
    window.addEventListener('orientationchange', release, options);
    document.addEventListener('visibilitychange', release, options);
    frame = requestAnimationFrame(update);
    action.focus({ preventScroll: true });

    return () => {
      abort.abort();
      fishingAudio?.dispose();
      cancelAnimationFrame(frame);
      release();
    };
  // The host updates callbacks through handlers and mounts a new view for each encounter.
  }, [encounter, avatar, avatarSheet, facing]);

  const aim = (event: ReactPointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = Math.round(clamp((event.clientX - box.left) / box.width) * STEER_SCALE);
    if (props.readState().activity?.mode === 'side') {
      props.onAim(px, 23);
      return;
    }
    props.onAim(px,
      Math.round(clamp((event.clientY - box.top) / box.height) * STEER_SCALE));
  };
  const finishAction = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (actionPointer.current !== event.pointerId) return;
    actionPointer.current = null;
    if (event.type === 'pointerup') props.onAction(false);
    else props.onRelease();
  };
  const beginAim = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch' && window.matchMedia('(pointer: coarse)').matches) return;
    const state = props.readState();
    if (event.button !== 0 || !event.isPrimary || dragPointer.current || state.phase !== 'fight' || (state.activity?.mode !== 'underwater' && state.activity?.mode !== 'side')) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragPointer.current = { id: event.pointerId, target: event.currentTarget };
    panel.current?.setAttribute('data-aiming', 'true');
    aim(event);
  };
  const moveAim = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragPointer.current?.id === event.pointerId) aim(event);
  };
  const finishAim = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragPointer.current?.id !== event.pointerId) return;
    dragPointer.current = null;
    panel.current?.removeAttribute('data-aiming');
    if (props.readState().activity?.mode === 'side' || event.type !== 'pointerup') props.onRelease();
  };

  const moveStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (analog.current?.id !== event.pointerId) return;
    const box = event.currentTarget.getBoundingClientRect();
    const radius = Math.min(box.width, box.height) / 2;
    const dx = (event.clientX - box.left - box.width / 2) / radius;
    const dy = props.readState().activity?.mode === 'side' ? 0 : (event.clientY - box.top - box.height / 2) / radius;
    const length = Math.hypot(dx, dy);
    const travel = length > .12 ? clamp((length - .12) / .88) / length : 0;
    analog.current.x = dx * travel;
    analog.current.y = dy * travel;
    if (stick.current) stick.current.style.transform = 'translate(' + (analog.current.x * radius * .55) + 'px, ' + (analog.current.y * radius * .55) + 'px)';
    if (props.readState().activity?.mode === 'side') props.onAim(Math.round(128 + 127 * analog.current.x), 23);
  };
  const finishStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (analog.current?.id !== event.pointerId) return;
    analog.current = null;
    panel.current?.removeAttribute('data-aiming');
    stick.current?.style.removeProperty('transform');
    props.onRelease();
  };

  return (
    <FishingModalFrame title={FISHING_LOCATIONS[encounter.location].label} testId="m3g-fishing-production" onClose={close}>
      <div ref={panel} className="m3g-fishing" onContextMenu={(event) => event.preventDefault()}>
        {props.statusMessage && <p className="m3g-fishing__notice" role="status">{props.statusMessage}</p>}
        <div className="m3g-fishing__scene">
          <canvas ref={canvas} data-side-scene width={SCENE_WIDTH} height={SCENE_HEIGHT} tabIndex={0} aria-label="Mặt nước câu cá"
            onPointerDown={beginAim} onPointerMove={moveAim}
            onPointerUp={finishAim} onPointerCancel={finishAim} onLostPointerCapture={finishAim}
          />
          <div className="m3g-fishing__cue"><span data-stage /><strong data-cue role="status" /></div>
          <strong className="m3g-fishing__rare-bite" data-rare-bite hidden />
        </div>
        <div className="m3g-fishing__controls">
          <p data-art-error hidden>Chưa tải đủ hình ảnh. Bạn vẫn có thể tiếp tục câu.</p>
          <div className="m3g-fishing__meters">
            <span data-meter-caption />
            <span>Độ bền <strong data-condition /></span>
            <div data-meter className="m3g-fishing__meter" aria-hidden="true"><b /><i /></div>
          </div>
          <button ref={button} type="button" className="m3g-fishing__action" onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary || actionPointer.current !== null || isFishingTerminal(props.readState())) return;
            void gameAudio.unlock();
            actionPointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            props.onAction(true);
          }} onPointerUp={finishAction} onPointerCancel={finishAction} onLostPointerCapture={finishAction}
          onClick={(event) => {
            if (isFishingTerminal(props.readState())) close();
            else if (event.detail === 0) { void gameAudio.unlock(); props.onAction(true); props.onAction(false); }
          }}>Quăng câu</button>
          <div className="m3g-fishing__steer-pad" ref={steerPad} hidden role="group" aria-label="Analog dẫn lưỡi câu"
            onPointerDown={(event) => {
              const state = props.readState();
              if (!event.isPrimary || event.button !== 0 || analog.current || state.phase !== 'fight'
                || (state.activity?.mode !== 'side' && state.activity?.mode !== 'underwater')) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              analog.current = { id: event.pointerId, x: 0, y: 0 };
              aimReset.current += 1;
              panel.current?.setAttribute('data-aiming', 'true');
              moveStick(event);
            }} onPointerMove={moveStick} onPointerUp={finishStick} onPointerCancel={finishStick} onLostPointerCapture={finishStick}>
            <span ref={stick} />
          </div>
          <div data-side-pad className="m3g-fishing__side-pad" hidden>
            {([-1, 1] as const).map((direction) => <button key={direction} type="button" onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              props.onAim(direction < 0 ? 0 : 255, 23);
            }} onPointerUp={props.onRelease} onPointerCancel={props.onRelease} onLostPointerCapture={props.onRelease}>
              {direction < 0 ? '◀ Ghìm trái' : 'Ghìm phải ▶'}
            </button>)}
          </div>
          <div className="m3g-fishing__progress">
            <label hidden>Kéo cá <progress max={1} aria-label="Kéo cá" /></label>
            <label hidden>Sức cá <progress max={1} aria-label="Sức cá" /></label>
            <label hidden>Quá tải <progress max={1} aria-label="Quá tải" /></label>
          </div>
          <div className="m3g-fishing__catch" data-catch hidden>
            <strong data-trophy-name />
            <canvas data-trophy width={160} height={88} aria-label="Cá vừa bắt" hidden={encounter.version < FISHING_V20} />
            <small data-trophy-details />
          </div>
        </div>
      </div>
    </FishingModalFrame>
  );
}
