import { AVATAR_FRAME_HEIGHT, AVATAR_FRAME_WIDTH, buildWorldAvatarCanvas, loadAvatarAtlas } from '../../game/art/worldAvatarCanvas';
import type { AvatarConfig } from '../../shared/types';

export const FISHING_ART_ROOT = '/assets/farming/';
export interface FishingArtFrame {
  readonly frame: { x: number; y: number; w: number; h: number };
  readonly pivot: readonly [number, number];
  readonly durationMs: number;
  readonly tag: string;
  readonly source: string;
  readonly directions: readonly string[];
  readonly hook?: readonly [number, number];
}

interface FishingAtlas {
  readonly frames: Readonly<Record<string, FishingArtFrame>>;
  readonly meta: { size: { w: number; h: number } };
}

export function loadFishingImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

let atlas: Promise<{ image: HTMLImageElement; manifest: FishingAtlas } | null> | undefined;

export function loadFishingAtlas() {
  atlas ??= Promise.all([
    loadFishingImage(FISHING_ART_ROOT + 'm3g-fishing.png'),
    fetch(FISHING_ART_ROOT + 'm3g-fishing.json').then((response) => {
      if (!response.ok) throw new Error('Fishing atlas is unavailable');
      return response.json() as Promise<FishingAtlas>;
    }),
  ]).then(([image, manifest]) => {
    if (!image || image.naturalWidth !== manifest.meta.size.w || image.naturalHeight !== manifest.meta.size.h) return null;
    return { image, manifest };
  }).catch(() => null).then((result) => {
    if (!result) atlas = undefined;
    return result;
  });
  return atlas;
}

export async function loadFishingAvatar(config: AvatarConfig) {
  const source = await loadAvatarAtlas();
  const sheet = source && buildWorldAvatarCanvas(source, config);
  return sheet && sheet.width >= AVATAR_FRAME_WIDTH && sheet.height >= AVATAR_FRAME_HEIGHT ? sheet : null;
}
