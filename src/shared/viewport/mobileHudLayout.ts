import type { JoystickMode } from './viewportPolicy';

export const MOBILE_HUD_CONTROLS = {
  joystick: 'Di chuyển',
  sprint: 'Chạy nhanh',
  primary: 'Tương tác',
  secondary: 'Thao tác phụ',
  social: 'Cảm xúc',
  quickExit: 'Rời tư thế',
  trade: 'Trao đổi',
  hotbar: 'Thanh vật phẩm',
  backpack: 'Ba lô',
  recall: 'Gọi Quýt',
} as const;

export type MobileHudControlId = keyof typeof MOBILE_HUD_CONTROLS;
export type HudOrientation = 'portrait' | 'landscape';
export type HudControl = { x: number; y: number; size: number; opacity: number };
export type MobileHudLayout = {
  controls: Record<MobileHudControlId, HudControl>;
  mode: JoystickMode;
  deadzone: number;
};
export type MobileHudSettings = Record<HudOrientation, MobileHudLayout | null>;

export const MOBILE_HUD_IDS = Object.keys(MOBILE_HUD_CONTROLS) as MobileHudControlId[];
export const MOBILE_HUD_STORAGE_KEY = 'olw:mobile-hud:v1';
export const EMPTY_MOBILE_HUD: MobileHudSettings = { portrait: null, landscape: null };

export function defaultMobileHud(orientation: HudOrientation, leftHanded = false): MobileHudLayout {
  const portrait = orientation === 'portrait';
  const points: Record<MobileHudControlId, [number, number]> = {
    joystick: [0.02, portrait ? 0.82 : 0.96],
    sprint: [0.02, portrait ? 0.68 : 0.66],
    primary: [0.98, portrait ? 0.84 : 0.96],
    secondary: [portrait ? 0.75 : 0.89, portrait ? 0.84 : 0.96],
    social: [0.98, 0.02],
    quickExit: [0.79, 0.04],
    trade: [0.98, portrait ? 0.15 : 0.26],
    hotbar: [0.50, 0.99],
    backpack: [0.98, portrait ? 0.70 : 0.66],
    recall: [0.81, portrait ? 0.15 : 0.25],
  };
  return {
    mode: 'fixed',
    deadzone: 0.14,
    controls: Object.fromEntries(MOBILE_HUD_IDS.map((id) => {
      const [x, y] = points[id];
      return [id, { x: leftHanded ? 1 - x : x, y, size: 1, opacity: 1 }];
    })) as MobileHudLayout['controls'],
  };
}

function bounded(raw: unknown, fallback: number, min: number, max: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
}

export function normalizeMobileHud(raw: unknown, orientation: HudOrientation): MobileHudLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<MobileHudLayout>;
  const defaults = defaultMobileHud(orientation);
  for (const id of MOBILE_HUD_IDS) {
    const current = source.controls?.[id];
    const fallback = defaults.controls[id];
    defaults.controls[id] = {
      x: bounded(current?.x, fallback.x, 0, 1),
      y: bounded(current?.y, fallback.y, 0, 1),
      size: bounded(current?.size, 1, 0.85, 1.45),
      opacity: bounded(current?.opacity, 1, 0.35, 1),
    };
  }
  if (source.mode === 'floating') defaults.mode = 'floating';
  defaults.deadzone = bounded(source.deadzone, defaults.deadzone, 0, 0.45);
  return defaults;
}

export type HudBox = { x: number; y: number; width: number; height: number };

export function hudControlSize(id: MobileHudControlId, control: HudControl, width: number, landscape: boolean) {
  if (id === 'hotbar') {
    return {
      width: Math.min(width, (landscape ? Math.min(400, width * 0.63) : Math.min(276, width)) * control.size),
      height: Math.max(48, (landscape ? 50 : 58) * control.size),
    };
  }
  const base = id === 'joystick' ? (landscape ? 82 : 88) : id === 'primary' ? 64 : id === 'secondary' ? 54 : 48;
  const side = Math.max(44, base * control.size);
  return { width: side, height: side };
}

/** Preserve the requested position where possible, and keep touch targets from covering each other. */
export function resolveHudBoxes(layout: MobileHudLayout, width: number, height: number, landscape: boolean) {
  for (const scale of [1, 0.9, 0.78, 0.64]) {
    const result = tryPlaceControls(layout, width, height, landscape, scale);
    if (result) return result;
  }

  // A compact grid leaves every button reachable when a narrow split-screen
  // viewport cannot fit the requested layout, even at its reduced size.
  const boxes = {} as Record<MobileHudControlId, HudBox>;
  const columns = Math.max(1, Math.floor(width / 48));
  MOBILE_HUD_IDS.filter((id) => id !== 'hotbar').forEach((id, index) => {
    boxes[id] = { x: index % columns * 48, y: Math.floor(index / columns) * 48, width: 44, height: 44 };
  });
  boxes.hotbar = { x: 0, y: height - 48, width, height: 48 };
  return boxes;
}

function tryPlaceControls(layout: MobileHudLayout, width: number, height: number, landscape: boolean, scale: number) {
  const boxes = {} as Record<MobileHudControlId, HudBox>;
  const placed: HudBox[] = [];
  const order: MobileHudControlId[] = ['hotbar', ...MOBILE_HUD_IDS.filter((id) => id !== 'hotbar')];
  for (const id of order) {
    const control = layout.controls[id];
    const size = hudControlSize(id, { ...control, size: control.size * scale }, width, landscape);
    const freeX = Math.max(0, width - size.width);
    const freeY = Math.max(0, height - size.height);
    const target = { ...size, x: control.x * freeX, y: control.y * freeY };
    const fits = (box: HudBox) => placed.every((other) =>
      box.x + box.width + 4 <= other.x || other.x + other.width + 4 <= box.x ||
      box.y + box.height + 4 <= other.y || other.y + other.height + 4 <= box.y);
    let box = target;
    if (!fits(box)) {
      let distance = Infinity;
      for (let row = 0; row <= 16; row++) {
        for (let col = 0; col <= 16; col++) {
          const candidate = { ...size, x: col * freeX / 16, y: row * freeY / 16 };
          const offset = (candidate.x - target.x) ** 2 + (candidate.y - target.y) ** 2;
          if (offset < distance && fits(candidate)) {
            box = candidate;
            distance = offset;
          }
        }
      }
    }
    if (!fits(box)) return null;
    boxes[id] = box;
    placed.push(box);
  }
  return boxes;
}
