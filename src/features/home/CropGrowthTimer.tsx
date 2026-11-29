import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { gameEventBus, type FarmTimerAnchor } from '../../game/eventBus';
import { getCropDefinition } from '../../shared/farming/crops';
import type { FarmPlotView } from '../../shared/farming/farmSnapshotTypes';
import './cropGrowthTimer.css';

type Bounds = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

const HUD = '[data-testid="world-clock-hud"], .stage-overlay-top > *, .main-game-interaction-stack > *, ' +
  '.olw-mobile-top-left > *, .olw-mobile-top-right > *, ' +
  '.physical-hotbar, .olw-custom-control > *, [data-testid="touch-joystick"], [data-touch-role]';

function overlaps(a: Bounds, b: Bounds) {
  return a.left < b.right + 4 && a.right > b.left - 4 && a.top < b.bottom + 4 && a.bottom > b.top - 4;
}

function positionTimer(node: HTMLDivElement, anchor: FarmTimerAnchor, hud: readonly Bounds[]) {
  const canvas = anchor.canvas.getBoundingClientRect();
  const x = canvas.left + anchor.x * canvas.width;
  const top = canvas.top + anchor.top * canvas.height;
  const bottom = canvas.top + anchor.bottom * canvas.height;
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  const minX = Math.max(8, canvas.left + 8);
  const maxX = Math.min(window.innerWidth, canvas.right) - width - 8;
  const minY = Math.max(8, canvas.top + 8);
  const maxY = Math.min(window.innerHeight, canvas.bottom) - height - 8;
  const gap = Math.max(9, (bottom - top) / 2);
  const avatars = anchor.avatars.map((b) => ({
    left: canvas.left + b.left * canvas.width, right: canvas.left + b.right * canvas.width,
    top: canvas.top + b.top * canvas.height, bottom: canvas.top + b.bottom * canvas.height,
  }));

  if (anchor.x > 0 && anchor.x < 1 && anchor.top < 1 && anchor.bottom > 0) {
    const centered = Math.max(minX, Math.min(maxX, x - width / 2));
    const candidates = [
      [centered, top - gap - height],
      [x + gap + 8, top - gap - height / 2],
      [x - gap - width - 8, top - gap - height / 2],
      [centered, bottom + 8],
    ] as const;
    for (const [candidateX, candidateY] of candidates) {
      const left = Math.round(candidateX);
      const top = Math.round(candidateY);
      if (left < minX || left > maxX || top < minY || top > maxY) continue;
      const box = { left, top, right: left + width, bottom: top + height };
      if (!hud.some((b) => overlaps(box, b)) && !avatars.some((b) => overlaps(box, b))) {
        node.style.translate = `${left}px ${top}px`;
        node.style.visibility = 'visible';
        return;
      }
    }
  }
  node.style.visibility = 'hidden';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function CropGrowthTimer({ plots, nowMs, sampledAtMs }: {
  plots: ReadonlyMap<number, FarmPlotView>;
  nowMs: number;
  sampledAtMs: number;
}) {
  const [plotId, setPlotId] = useState<number | null>(null);
  const anchorRef = useRef<FarmTimerAnchor | null>(null);
  const nodeRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<{ at: number; bounds: Bounds[] }>({ at: -Infinity, bounds: [] });

  useEffect(() => gameEventBus.on('evt:farm-timer-anchor', (anchor) => {
    const previous = anchorRef.current;
    anchorRef.current = anchor;
    if (previous?.plotId !== anchor?.plotId) {
      hudRef.current.at = -Infinity;
      setPlotId(anchor?.plotId ?? null);
      if (nodeRef.current) nodeRef.current.style.visibility = 'hidden';
      return;
    }
    if (!anchor || !nodeRef.current) return;
    if (performance.now() - hudRef.current.at > 180) {
      hudRef.current = {
        at: performance.now(),
        bounds: [...document.querySelectorAll(HUD)].flatMap((el) => {
          const box = el.getBoundingClientRect();
          return box.width && box.height && getComputedStyle(el).visibility === 'visible' ? [box] : [];
        }),
      };
    }
    positionTimer(nodeRef.current, anchor, hudRef.current.bounds);
  }), []);

  const plot = plotId === null ? undefined : plots.get(plotId);
  if (plot?.soil !== 'planted' || !plot.cropSku || !nowMs) return null;

  const eta = plot.harvestReadyAtMs;
  const ready = plot.ready || (eta != null && nowMs >= eta);
  const seconds = eta == null ? null : Math.max(0, Math.ceil((eta - nowMs) / 1000));
  const countdown = seconds === null ? '–:–' : `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
  const remainingShare = eta != null && eta > sampledAtMs
    ? Math.min(1, Math.max(0, (eta - nowMs) / (eta - sampledAtMs))) : 1;
  const progress = ready ? 100 : (1000 - (1000 - plot.growthPermille) * remainingShare) / 10;
  const name = getCropDefinition(plot.cropSku)?.nameVi ?? plot.cropSku;

  return createPortal(
    <div className="olw-game-window crop-timer" ref={nodeRef} data-testid="crop-growth-timer"
      data-plot-id={plotId ?? undefined} data-ready={ready}>
      <div className="crop-timer__row">
        <i className="crop-timer__icon" aria-hidden="true" />
        <strong className="crop-timer__name">{name}</strong>
        {ready ? <span className="crop-timer__ready">Đã chín</span> : (
          <time>
            <span className="crop-timer__accessible">{countdown}</span>
            <span className="crop-timer__digits" aria-hidden="true">
              {[...countdown].map((char, index) => /\d/.test(char)
                ? <span key={index} className="crop-timer__digit" style={{ backgroundPositionX: -8 * Number(char) }} />
                : <span key={index} className="crop-timer__separator" data-char={char} />)}
            </span>
          </time>
        )}
      </div>
      {!ready && <span className="crop-timer__track" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </span>}
    </div>,
    document.body,
  );
}
