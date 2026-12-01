import type { NpcMood } from '../npc/npcDialogueRegistry';

export type AdvTier = 'quick' | 'adv' | 'cinematic';

export interface AdvConfig {
  tier: AdvTier;
  textSpeed: number;
  autoDelayMs: number;
  voiceEnabled: boolean;
}

export interface AdvBacklogEntry {
  id: string;
  speakerName: string;
  speakerRole: string;
  text: string;
  mood: NpcMood;
}
