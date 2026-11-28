import { useCallback, useEffect, useRef, useState } from 'react';
import { gameEventBus } from '../../../game/eventBus';
import {
  createJoystickState,
  DEFAULT_JOYSTICK_CONFIG,
  type JoystickConfig,
  joystickCancelAll,
  joystickPointerDown,
  joystickPointerMove,
  type JoystickControllerState,
} from '../../../shared/input/virtualJoystickController';
import type { HudLayoutMode, JoystickMode } from '../../../shared/viewport/viewportPolicy';

interface TouchJoystickProps {
  visible: boolean;
  disabled: boolean;
  mode: JoystickMode;
  deadzone?: number;
  layoutMode: HudLayoutMode;
}

export function TouchJoystick({
  visible,
  disabled,
  mode,
  deadzone = DEFAULT_JOYSTICK_CONFIG.deadzoneRatio,
  layoutMode,
}: TouchJoystickProps) {
  const [joyState, setJoyState] = useState<JoystickControllerState>(() => createJoystickState());
  const [floatingRect, setFloatingRect] = useState<DOMRect | null>(null);
  const gesture = useRef<{ config: JoystickConfig; offsetX: number; offsetY: number } | null>(null);
  const stateRef = useRef<JoystickControllerState>(joyState);
  const lastEmittedRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });

  const emitIfChanged = useCallback((next: JoystickControllerState) => {
    const vx = Math.round(next.vx * 1000) / 1000;
    const vy = Math.round(next.vy * 1000) / 1000;
    if (lastEmittedRef.current.vx !== vx || lastEmittedRef.current.vy !== vy) {
      lastEmittedRef.current = { vx, vy };
      gameEventBus.emit('cmd:set-joystick', { vx, vy });
    }
  }, []);

  const commitState = useCallback(
    (next: JoystickControllerState) => {
      stateRef.current = next;
      setJoyState(next);
      emitIfChanged(next);
    },
    [emitIfChanged],
  );

  const resetAll = useCallback(() => {
    gesture.current = null;
    const next = joystickCancelAll(stateRef.current);
    if (next !== stateRef.current || lastEmittedRef.current.vx !== 0 || lastEmittedRef.current.vy !== 0) {
      commitState(next);
    }
  }, [commitState]);

  useEffect(() => {
    if (!visible || disabled) {
      resetAll();
    }
  }, [visible, disabled, resetAll]);

  useEffect(() => {
    resetAll();
  }, [mode, deadzone, layoutMode, resetAll]);

  // Guaranteed cleanup on blur, tab hide, orientation change, and unmount so the character never gets stuck walking.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) resetAll();
    };
    const onResetEvent = () => resetAll();

    window.addEventListener('blur', onResetEvent);
    window.addEventListener('pagehide', onResetEvent);
    window.addEventListener('orientationchange', onResetEvent);
    window.addEventListener('resize', onResetEvent);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('blur', onResetEvent);
      window.removeEventListener('pagehide', onResetEvent);
      window.removeEventListener('orientationchange', onResetEvent);
      window.removeEventListener('resize', onResetEvent);
      document.removeEventListener('visibilitychange', onVisibility);
      resetAll();
    };
  }, [resetAll]);

  if (!visible || disabled) return null;

  const isFloating = mode === 'floating' && layoutMode !== 'desktop';
  const floatingLocalPos = floatingRect ? {
    left: joyState.originX - floatingRect.left,
    top: joyState.originY - floatingRect.top,
  } : undefined;

  return (
    <div
      className={`olw-touch-joystick ${isFloating ? 'olw-touch-joystick--floating' : 'olw-touch-joystick--fixed'} ${joyState.active ? 'is-active' : ''}`}
      data-testid="touch-joystick"
      data-joy-mode={mode}
      data-joy-deadzone={deadzone}
      data-joy-active={joyState.active ? '1' : '0'}
      data-joy-vx={String(Math.round(joyState.vx * 100) / 100)}
      data-joy-vy={String(Math.round(joyState.vy * 100) / 100)}
      role="application"
      aria-label="Cần điều khiển di chuyển"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.button !== 0 || stateRef.current.activePointerId !== null) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ring = e.currentTarget.querySelector('.olw-touch-joystick__ring')?.getBoundingClientRect();
        const radius = Math.min(rect.width, rect.height, ring?.width ?? rect.width) / 2;
        const safeArea = document.querySelector('.olw-custom-hud-frame')?.getBoundingClientRect() ?? rect;
        const bounds = {
          left: safeArea.left + radius, top: safeArea.top + radius,
          right: safeArea.right - radius, bottom: safeArea.bottom - radius,
        };
        const config = { maxRadiusPx: radius * 0.82, deadzoneRatio: deadzone, followBounds: isFloating ? bounds : undefined };
        const originX = isFloating ? Math.min(Math.max(e.clientX, bounds.left), bounds.right) : rect.left + rect.width / 2;
        const originY = isFloating ? Math.min(Math.max(e.clientY, bounds.top), bounds.bottom) : rect.top + rect.height / 2;
        const offsetX = isFloating ? originX - e.clientX : 0;
        const offsetY = isFloating ? originY - e.clientY : 0;
        gesture.current = { config, offsetX, offsetY };
        if (isFloating) setFloatingRect(rect);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may omit active pointer capture
        }
        const next = joystickPointerDown(
          stateRef.current,
          e.pointerId,
          originX,
          originY,
          e.clientX + offsetX,
          e.clientY + offsetY,
          config,
        );
        commitState(next);
      }}
      onPointerMove={(e) => {
        if (stateRef.current.activePointerId !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const active = gesture.current;
        if (!active) return;
        const next = joystickPointerMove(
          stateRef.current,
          e.pointerId,
          e.clientX + active.offsetX,
          e.clientY + active.offsetY,
          active.config,
        );
        commitState(next);
      }}
      onPointerUp={(e) => {
        if (stateRef.current.activePointerId !== e.pointerId) return;
        e.stopPropagation();
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
        resetAll();
      }}
      onPointerCancel={(e) => {
        if (stateRef.current.activePointerId !== e.pointerId) return;
        e.stopPropagation();
        resetAll();
      }}
      onLostPointerCapture={(e) => {
        if (stateRef.current.activePointerId === e.pointerId) resetAll();
      }}
    >
      {isFloating ? (
        joyState.active ? (
          <div
            className="olw-touch-joystick__ring olw-touch-joystick__ring--floating"
            style={floatingLocalPos}
          >
            <div
              className="olw-touch-joystick__knob"
              style={{
                transform: `translate(${joyState.knobX}px, ${joyState.knobY}px)`,
              }}
            />
          </div>
        ) : (
          <div className="olw-touch-joystick__floating-hint">
            <div className="olw-touch-joystick__ring olw-touch-joystick__ring--ghost">
              <div className="olw-touch-joystick__knob" />
            </div>
          </div>
        )
      ) : (
        <div className="olw-touch-joystick__ring">
          <div
            className="olw-touch-joystick__knob"
            style={{
              transform: `translate(${joyState.knobX}px, ${joyState.knobY}px)`,
            }}
          />
        </div>
      )}
    </div>
  );
}
