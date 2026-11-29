import { expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { playCozyActionMotion } from '../../src/game/art/phaserAvatarTexture';

it('restores the actual rig scale when another motion interrupts a squash', () => {
  const base = 0.75;
  const sprite = {
    scene: true, x: 20, y: 40, scaleX: base, scaleY: base, rotation: 0,
    setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(value: number) { this.rotation = value; return this; },
  };
  type Motion = { scaleX?: number; scaleY: number; onComplete: () => void };
  const motions: Motion[] = [];
  const tweenManager = { killTweensOf: vi.fn(), add: (motion: Motion) => motions.push(motion) };
  const scene = { tweens: tweenManager } as unknown as Phaser.Scene;
  const player = sprite as unknown as Phaser.GameObjects.Sprite;
  playCozyActionMotion(scene, player, base, 'down', 'plant');
  const plant = motions[0]!;
  sprite.setScale(plant.scaleX!, plant.scaleY);
  expect(sprite.scaleY).toBeLessThan(base);
  playCozyActionMotion(scene, player, base, 'down', 'hoe');
  expect(tweenManager.killTweensOf).toHaveBeenCalledTimes(2);
  expect([sprite.scaleX, sprite.scaleY]).toEqual([base, base]);
  const hoe = motions[1]!;
  sprite.scaleY = hoe.scaleY;
  hoe.onComplete();
  expect([sprite.scaleX, sprite.scaleY, sprite.rotation]).toEqual([base, base, 0]);
});
