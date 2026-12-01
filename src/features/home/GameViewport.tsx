import { Footprints } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { gameEventBus, type NearbyInteractable } from '../../game/eventBus';
import {
  LIVING_PET_TELEMETRY_TEST_ID,
  type LivingPetDevTelemetry,
} from '../../shared/petLiving/mainGame/livingPetDevTelemetry';
import { isLivingPetLocalSimulationEnabled } from '../../shared/petLiving/mainGame/petLivingDevFlag';
import type {
  FurniturePlacement,
  MapId,
  PresencePayload,
  WorldMember,
} from '../../shared/types';
import type { HudLayoutMode, JoystickMode } from '../../shared/viewport/viewportPolicy';
import { MobileHudControl } from './mobile/MobileHudControl';
import { TouchJoystick } from './mobile/TouchJoystick';

interface GameViewportProps {
  adminPreview?: boolean;
  worldId: string;
  localUserId: string;
  sessionId: string;
  currentMapId: MapId;
  members: WorldMember[];
  placements: FurniturePlacement[];
  presences: PresencePayload[];
  decorateActive: boolean;
  activeSku: string | null;
  selectedPlacementId: string | null;
  decoratePreviewRotated: boolean;
  decorateDevSandbox?: boolean;
  showJoystick: boolean;
  joystickMode?: JoystickMode;
  joystickDeadzone?: number;
  hudLayoutMode?: HudLayoutMode;
  petCareActive?: boolean;
  isModalOpen: boolean;
  animateUnderModal?: boolean;
  /** When true, legacy E/nearby button is hidden (main game J/K HUD). */
  contextualInteractionHud?: boolean;
  physicalHomeStorage?: boolean;
  movementConnection: number | null;
  sharedLivingWorld?: boolean;
  toast: { message: string; isError?: boolean } | null;
}

export function GameViewport({
  adminPreview = false,
  worldId,
  localUserId,
  sessionId,
  currentMapId,
  members,
  placements,
  presences,
  decorateActive,
  activeSku,
  selectedPlacementId,
  decoratePreviewRotated,
  decorateDevSandbox = false,
  showJoystick,
  joystickMode = 'fixed',
  joystickDeadzone,
  hudLayoutMode = 'desktop',
  petCareActive = false,
  isModalOpen,
  animateUnderModal = false,
  contextualInteractionHud = false,
  physicalHomeStorage = false,
  movementConnection,
  sharedLivingWorld,
  toast,
}: GameViewportProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [nearby, setNearby] = useState<NearbyInteractable | null>(null);
  const [touchSprint, setTouchSprint] = useState(false);

  useEffect(() => {
    gameEventBus.emit('cmd:set-touch-sprint', touchSprint && showJoystick && !decorateActive && !isModalOpen && !petCareActive);
  }, [touchSprint, showJoystick, decorateActive, isModalOpen, petCareActive]);

  useEffect(() => () => gameEventBus.emit('cmd:set-touch-sprint', false), []);
  const [livingPetTelemetry, setLivingPetTelemetry] = useState<LivingPetDevTelemetry | null>(null);

  // Dynamically import Phaser only when rendering game stage (keeps initial shell lean)
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let destroyed = false;
    let gameInstance: import('phaser').Game | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const syncGameSize = () => {
      if (!gameInstance || destroyed) return;
      const el = hostRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        gameInstance.scale.setParentSize(w, h);
        gameInstance.scale.resize(w, h);
        gameInstance.scale.refresh();
      }
    };

    const unsubReady = gameEventBus.on('evt:scene-ready', () => {
      setSceneReady(true);
    });
    const unsubNearby = gameEventBus.on('evt:nearby-interactable', (item) => {
      setNearby(item);
    });
    const unsubPetTel =
      import.meta.env.DEV && isLivingPetLocalSimulationEnabled()
        ? gameEventBus.on('evt:living-pet-dev-telemetry', (t) => {
            setLivingPetTelemetry(t);
          })
        : () => {};

    const onOrientationResize = () => {
      syncGameSize();
      window.setTimeout(syncGameSize, 100);
      window.setTimeout(syncGameSize, 260);
    };

    const onFullscreenResize = () => window.requestAnimationFrame(syncGameSize);
    document.addEventListener('fullscreenchange', onFullscreenResize);
    document.addEventListener('webkitfullscreenchange', onFullscreenResize);
    window.visualViewport?.addEventListener('resize', syncGameSize);
    window.addEventListener('orientationchange', onOrientationResize);

    void import('../../game/createGame').then(({ createWorldGame }) => {
      if (destroyed || !hostRef.current) return;
      const el = hostRef.current;
      gameInstance = createWorldGame(el, adminPreview);
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(syncGameSize);
        resizeObserver.observe(el);
      }
      syncGameSize();
    });

    return () => {
      destroyed = true;
      document.removeEventListener('fullscreenchange', onFullscreenResize);
      document.removeEventListener('webkitfullscreenchange', onFullscreenResize);
      window.visualViewport?.removeEventListener('resize', syncGameSize);
      window.removeEventListener('orientationchange', onOrientationResize);
      resizeObserver?.disconnect();
      unsubReady();
      unsubNearby();
      unsubPetTel();
      gameInstance?.destroy(true);
    };
  }, [adminPreview]);

  // Push world state whenever scene becomes ready or state changes
  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:sync-world', {
      worldId,
      localUserId,
      sessionId,
      sharedLivingWorld,
      members,
      placements,
    });
  }, [sceneReady, worldId, localUserId, sessionId, sharedLivingWorld, members, placements]);

  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:set-map', { mapId: currentMapId });
  }, [sceneReady, currentMapId]);

  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:remote-presence', presences);
  }, [sceneReady, presences]);

  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:set-decorate', {
      active: decorateActive,
      activeSku,
      selectedPlacementId,
      previewRotated: decoratePreviewRotated,
      devSandbox: decorateDevSandbox,
    });
  }, [sceneReady, decorateActive, activeSku, selectedPlacementId, decoratePreviewRotated, decorateDevSandbox]);

  useEffect(() => {
    if (sceneReady) gameEventBus.emit('cmd:enable-physical-home-storage', physicalHomeStorage);
  }, [sceneReady, physicalHomeStorage]);

  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:set-paused', { paused: isModalOpen, keepAnimating: animateUnderModal });
  }, [sceneReady, isModalOpen, animateUnderModal]);

  useEffect(() => {
    if (!sceneReady) return;
    gameEventBus.emit('cmd:set-movement-connection', movementConnection);
  }, [sceneReady, movementConnection]);

  return (
    <div className="stage-area">
      <div
        ref={hostRef}
        className="game-canvas-host"
        data-testid="game-canvas-host"
        aria-label="Không gian trò chơi Our Little World"
      />

      {import.meta.env.DEV && livingPetTelemetry && livingPetTelemetry.visible && (
        <div
          data-testid={LIVING_PET_TELEMETRY_TEST_ID}
          data-visible={livingPetTelemetry.visible ? '1' : '0'}
          data-x={String(livingPetTelemetry.x)}
          data-y={String(livingPetTelemetry.y)}
          data-anim={livingPetTelemetry.animState}
          data-brain-phase={livingPetTelemetry.brainPhase}
          data-loco={livingPetTelemetry.locomotionKind}
          data-food-offer={livingPetTelemetry.foodOfferHandled ? '1' : '0'}
          aria-hidden
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
          }}
        />
      )}

      {!sceneReady && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff8ef',
            fontWeight: 700,
            pointerEvents: 'none',
          }}
        >
          Đang mở ngôi nhà nhỏ...
        </div>
      )}

      {toast && (
        <div className="stage-overlay-top">
          <div
            className={`toast-banner ${toast.isError ? 'toast-banner--error' : ''}`}
            role="status"
            data-testid="stage-toast"
          >
            {toast.message}
          </div>
        </div>
      )}

      {nearby && !decorateActive && !contextualInteractionHud && (
        <div className="nearby-action-wrap">
          <button
            type="button"
            className="nearby-action-btn"
            data-testid="btn-nearby-action"
            onClick={() => gameEventBus.emit('cmd:trigger-interact')}
          >
            {nearby.labelVi}
          </button>
        </div>
      )}

      <MobileHudControl id="joystick">
      <TouchJoystick
        key={currentMapId}
        visible={showJoystick}
        disabled={decorateActive || isModalOpen || petCareActive}
        mode={joystickMode}
        deadzone={joystickDeadzone}
        layoutMode={hudLayoutMode}
      />
      </MobileHudControl>

      {showJoystick && !decorateActive && !isModalOpen && !petCareActive && (
        <MobileHudControl id="sprint">
          <button
            type="button"
            className="olw-mobile-sprint-btn"
            data-testid="btn-mobile-sprint"
            aria-pressed={touchSprint}
            aria-label={touchSprint ? 'Tắt chạy nhanh' : 'Bật chạy nhanh'}
            onPointerDown={(event) => { event.stopPropagation(); }}
            onClick={() => setTouchSprint((prev) => !prev)}
          >
            <Footprints size={18} strokeWidth={2.2} aria-hidden="true" />
            <span>Chạy</span>
          </button>
        </MobileHudControl>
      )}
    </div>
  );
}
