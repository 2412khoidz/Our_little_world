import { useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MobileHudControlId } from '../../../shared/viewport/mobileHudLayout';
import { MobileHudCanvas } from './mobileHudCanvas';

export function MobileHudControl({ id, children }: { id: MobileHudControlId; children: ReactNode }) {
  const config = useContext(MobileHudCanvas);
  if (!config) return <>{children}</>;
  const box = config.boxes[id];
  return createPortal(
    <div className="olw-custom-control" data-hud-control={id}
      style={{ left: box.x, top: box.y, width: box.width, height: box.height, opacity: config.layout.controls[id].opacity }}>
      {children}
    </div>, config.frame,
  );
}
