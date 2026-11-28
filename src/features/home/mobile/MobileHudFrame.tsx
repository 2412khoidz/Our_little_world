import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { resolveHudBoxes, type HudOrientation, type MobileHudLayout } from '../../../shared/viewport/mobileHudLayout';
import { MobileHudCanvas } from './mobileHudCanvas';

export function MobileHudFrame({ layout, orientation, children }: {
  layout: MobileHudLayout | null;
  orientation: HudOrientation;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    setTarget(element);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const config = useMemo(() => target && layout && size.width >= 240 && size.height >= 160
    ? { frame: target, layout, boxes: resolveHudBoxes(layout, size.width, size.height, orientation === 'landscape') }
    : null, [layout, orientation, size, target]);
  return (
    <MobileHudCanvas.Provider value={config}>
      <div ref={frame} className="olw-custom-hud-frame" />
      {children}
    </MobileHudCanvas.Provider>
  );
}
