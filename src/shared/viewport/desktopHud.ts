export type DesktopHotbarPreference = 'auto' | 'top' | 'bottom';
export type DesktopHotbarPosition = Exclude<DesktopHotbarPreference, 'auto'>;

export interface DesktopHudPreferences {
  scale: number;
  hotbar: DesktopHotbarPreference;
}

export const DESKTOP_HUD_STORAGE_KEY = 'olw:desktop-hud:v1';
export const DESKTOP_HUD_SCALES = [0.85, 1, 1.15, 1.3] as const;
export const DESKTOP_HOTBAR_INSET = 14;
export const HOTBAR_SWITCH_DELAY_MS = 180;

export function normalizeDesktopHud(value?: Partial<DesktopHudPreferences> | null): DesktopHudPreferences {
  return {
    scale: DESKTOP_HUD_SCALES.find((scale) => scale === value?.scale) ?? 1,
    hotbar: value?.hotbar === 'top' || value?.hotbar === 'bottom' ? value.hotbar : 'auto',
  };
}

export interface ScreenBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function desiredHotbarPosition(
  position: DesktopHotbarPosition,
  avatar: ScreenBounds,
  bottomBar: ScreenBounds,
): DesktopHotbarPosition {
  // Require more space before returning to the bottom bar than before moving away.
  const margin = position === 'bottom' ? 12 : 38;
  const nearBottomBar =
    avatar.right >= bottomBar.left - margin &&
    avatar.left <= bottomBar.right + margin &&
    avatar.bottom >= bottomBar.top - margin &&
    avatar.top <= bottomBar.bottom + margin;
  return nearBottomBar ? 'top' : 'bottom';
}
