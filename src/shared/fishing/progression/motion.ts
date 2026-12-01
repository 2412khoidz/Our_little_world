/**
 * Adapted from urcades/fishing-system src/dynamics.ts moveAxis at
 * 354b7047a3afea25b7d2b097d69af204248f6087 (MIT, see LICENSE-URCADES).
 */
import { clamp, FISHING_DT } from './encounter';

export function moveAxis(position: number, velocity: number, acceleration: number, limit: number, min: number, max: number): [number, number] {
  const speed = clamp(velocity + acceleration * FISHING_DT, -limit, limit);
  const next = position + speed * FISHING_DT;
  return [clamp(next, min, max), next <= min || next >= max ? 0 : speed];
}
