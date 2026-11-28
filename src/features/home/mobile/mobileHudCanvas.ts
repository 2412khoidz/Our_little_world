import { createContext } from 'react';
import type { HudBox, MobileHudControlId, MobileHudLayout } from '../../../shared/viewport/mobileHudLayout';

export const MobileHudCanvas = createContext<{
  frame: HTMLDivElement;
  layout: MobileHudLayout;
  boxes: Record<MobileHudControlId, HudBox>;
} | null>(null);
