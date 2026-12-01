import { useEffect, useRef, useState, type RefObject } from 'react';
import { gameEventBus } from '../../game/eventBus';
import type { MapId } from '../../shared/types';
import {
  DESKTOP_HOTBAR_INSET,
  HOTBAR_SWITCH_DELAY_MS,
  desiredHotbarPosition,
  type DesktopHotbarPosition,
  type DesktopHotbarPreference,
} from '../../shared/viewport/desktopHud';

const HOTBAR_SELECTOR = '.physical-hotbar, .main-game-interaction-stack .olw-hotbar-tray';
const selectionKey = /^(Digit[1-9]|Numpad[1-9]|ShiftLeft|ShiftRight)$/;

export function useDesktopHotbarPosition(
  rootRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  blocked: boolean,
  mapId: MapId,
  preference: DesktopHotbarPreference,
  scale: number,
): DesktopHotbarPosition {
  const [position, setPosition] = useState<DesktopHotbarPosition>(() => preference === 'top' ? 'top' : 'bottom');
  const gesture = useRef({ pointers: new Set<number>(), keys: new Set<string>(), dragging: false, hovering: false, revision: 0 });

  useEffect(() => {
    if (!enabled) return;
    const state = gesture.current;
    const reset = () => {
      state.pointers.clear();
      state.keys.clear();
      state.dragging = false;
      state.hovering = false;
      state.revision++;
    };
    const isInsideHotbar = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest(HOTBAR_SELECTOR));
    const pointerDown = (event: PointerEvent) => {
      state.pointers.add(event.pointerId);
      state.revision++;
    };
    const pointerEnd = (event: PointerEvent) => {
      state.pointers.delete(event.pointerId);
      state.hovering = false;
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.buttons === 0) {
        state.hovering = isInsideHotbar(event.target);
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || !selectionKey.test(event.code)) return;
      state.keys.add(event.code);
      state.revision++;
    };
    const keyUp = (event: KeyboardEvent) => { state.keys.delete(event.code); };
    const dragStart = () => {
      state.dragging = true;
      state.revision++;
    };
    const dragEnd = () => { state.dragging = false; };

    window.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointermove', pointerMove, true);
    window.addEventListener('pointerup', pointerEnd, true);
    window.addEventListener('pointercancel', pointerEnd, true);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('dragstart', dragStart, true);
    window.addEventListener('dragend', dragEnd, true);
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);

    return () => {
      reset();
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointermove', pointerMove, true);
      window.removeEventListener('pointerup', pointerEnd, true);
      window.removeEventListener('pointercancel', pointerEnd, true);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('dragstart', dragStart, true);
      window.removeEventListener('dragend', dragEnd, true);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || blocked) return;
    const state = gesture.current;
    let revision = state.revision;
    let candidateSince: number | null = null;
    const resetCandidate = () => { candidateSince = null; };
    window.addEventListener('resize', resetCandidate);

    const unsubscribe = gameEventBus.on('evt:local-avatar-screen-bounds', (sample) => {
      if (revision !== state.revision) {
        resetCandidate();
        revision = state.revision;
      }
      if (state.pointers.size || state.keys.size || state.dragging || state.hovering || sample.mapId !== mapId) {
        resetCandidate();
        return;
      }
      if (preference !== 'auto') {
        if (position !== preference) setPosition(preference);
        return;
      }

      const root = rootRef.current;
      const bar = root?.querySelector<HTMLElement>(HOTBAR_SELECTOR);
      if (!bar || !root || !root.contains(sample.canvas)) return;
      const tray = bar.getBoundingClientRect();
      const canvas = sample.canvas.getBoundingClientRect();
      if (!tray.width || !tray.height || !canvas.width || !canvas.height) return;

      const avatar = {
        left: canvas.left + sample.bounds.left * canvas.width,
        right: canvas.left + sample.bounds.right * canvas.width,
        top: canvas.top + sample.bounds.top * canvas.height,
        bottom: canvas.top + sample.bounds.bottom * canvas.height,
      };
      // Always test the bottom footprint, even when the rendered bar is at the top.
      const bottom = root.getBoundingClientRect().bottom - DESKTOP_HOTBAR_INSET;
      const desired = desiredHotbarPosition(position, avatar, {
        left: tray.left, right: tray.right, top: bottom - tray.height, bottom,
      });
      if (desired === position) {
        resetCandidate();
      } else {
        const now = performance.now();
        candidateSince ??= now;
        if (now - candidateSince >= HOTBAR_SWITCH_DELAY_MS) setPosition(desired);
      }
    });

    return () => {
      unsubscribe();
      window.removeEventListener('resize', resetCandidate);
    };
  }, [blocked, enabled, mapId, position, preference, rootRef, scale]);

  return position;
}
