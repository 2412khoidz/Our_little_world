import { RODS, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { castMeter } from '../../src/shared/fishing/progression/precision';
import { NEUTRAL_CONTROLS, type FishingControls, type FishingState } from '../../src/shared/fishing/progression/engine';
import { clamp, type FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createRng } from '../../src/shared/rng';

export type Skill = 'beginner' | 'casual' | 'experienced' | 'expert';
const SKILLS = {
  beginner: { reaction: 54, interval: 22, noise: .22, falseBite: .28 },
  casual: { reaction: 36, interval: 15, noise: .135, falseBite: .10 },
  experienced: { reaction: 21, interval: 9, noise: .065, falseBite: .025 },
  expert: { reaction: 11, interval: 5, noise: .022, falseBite: 0 },
};
export const FISHING_MODES: readonly FishingMode[] = ['relaxed', 'precision', 'tracking', 'tension', 'underwater'];

export function anglerPolicy(skill: Skill, encounter: FishingEncounter) {
  const config = SKILLS[skill];
  const rng = createRng(encounter.seed ^ 0xd21a31f5);
  const reaction = config.reaction + rng.int(-9, config.reaction + 1);
  const takesNibble = rng.chance(config.falseBite);
  let controls: FishingControls = NEUTRAL_CONTROLS;

  return (state: FishingState): FishingControls => {
    if (state.phase === 'prepare') return { ...controls, action: true };
    if (state.phase === 'cast') {
      const depth = castMeter(state.phaseTicks) * RODS[encounter.equipment.rod].range;
      const action = encounter.mode === 'precision' && state.phaseTicks > 6
        && Math.abs(depth - encounter.depth) < .045 + config.noise * .42;
      return { ...controls, action };
    }
    if (state.phase === 'nibble') return { ...controls, action: takesNibble && state.phaseTicks === 13 };
    if (state.phase === 'bite') return { ...controls, action: state.phaseTicks === reaction };
    if (state.phase !== 'fight' || !state.activity) return { ...controls, action: false };
    if (state.phaseTicks % config.interval !== 1) return controls;

    const activity = state.activity;
    const noise = (rng.next() * 2 - 1) * config.noise;
    let action = false;
    let steer = NEUTRAL_CONTROLS;
    if (activity.mode === 'precision') {
      const { bar, cooldown } = activity.state;
      action = cooldown === 0 && Math.abs(bar.pointerNorm - bar.targetCenter + noise) < bar.targetWidth * .36;
      if (controls.action) action = false;
    } else if (activity.mode === 'tracking') {
      const { center, fish, velocity, fishVelocity } = activity.state;
      action = center + velocity * .12 < fish + fishVelocity * .20 + noise;
    } else if (activity.mode === 'tension') {
      const { tension, high, low, fight } = activity.state;
      const margin = config.interval / 60 * (.48 + .16 * fight.load);
      action = controls.action ? tension < high - margin + noise : tension < Math.max(low + .015, (high + low) * .48) + noise;
    } else if (activity.mode === 'underwater') {
      const { fish, latched, hook, obstacles } = activity.state;
      let x = latched ? hook.x : fish.x;
      let y = latched ? .04 : fish.y;
      for (const obstacle of obstacles) {
        const crossing = (hook.y - obstacle.y) * (y - obstacle.y) <= 0;
        if (crossing && Math.abs(obstacle.x - hook.x) < obstacle.radius + .07) {
          x = obstacle.x + (obstacle.x < .5 ? .15 : -.15);
          y = Math.abs(x - hook.x) > .045 ? hook.y : y;
        }
      }
      steer = { action: false, x: Math.round(clamp(x + noise * .50) * 255), y: Math.round(clamp(y + noise * .25) * 255) };
    }
    controls = { ...steer, action };
    return controls;
  };
}
