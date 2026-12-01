import { memo } from 'react';
import {
  HAIR_COLOR_OPTIONS,
  OUTFIT_COLOR_OPTIONS,
  SKIN_TONE_OPTIONS,
} from '../../shared/avatar';
import type { NpcMood } from '../../shared/npc/npcDialogueRegistry';
import type { AvatarConfig } from '../../shared/types';

interface AdvCharacterBustProps {
  npcId: string;
  nameVi: string;
  avatarConfig: AvatarConfig;
  mood: NpcMood;
  accentHex: string;
}

export const AdvCharacterBust = memo(function AdvCharacterBust({
  npcId,
  nameVi,
  avatarConfig,
  mood,
  accentHex,
}: AdvCharacterBustProps) {
  const skin = SKIN_TONE_OPTIONS.find((s) => s.id === avatarConfig.skinTone) ?? SKIN_TONE_OPTIONS[1]!;
  const hair = HAIR_COLOR_OPTIONS.find((h) => h.id === avatarConfig.hairColor) ?? HAIR_COLOR_OPTIONS[0]!;
  const outfit = OUTFIT_COLOR_OPTIONS.find((o) => o.id === avatarConfig.outfitColor) ?? OUTFIT_COLOR_OPTIONS[0]!;

  const blushOpacity = mood === 'happy' ? 0.48 : mood === 'warm' ? 0.28 : 0.16;
  const hasGlasses = avatarConfig.accessory === 'glasses';
  const hasRibbon = avatarConfig.accessory === 'ribbon';
  const hasStrawHat = npcId === 'bac_hai' || npcId === 'chu_tu';
  const gradId = `adv-rim-${npcId}`;

  return (
    <div
      className="adv-stage__portrait"
      data-testid="npc-dialogue-portrait"
      data-npc-mood={mood}
      aria-hidden="true"
    >
      <svg
        className="adv-stage__portrait-svg"
        viewBox="0 0 280 390"
        role="img"
        aria-label={`${nameVi} (${mood})`}
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor={accentHex} stopOpacity="0.32" />
            <stop offset="68%" stopColor={accentHex} stopOpacity="0.08" />
            <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Warm aura behind character (GPU flat gradient, no Gaussian filter) */}
        <circle cx="140" cy="195" r="134" fill={`url(#${gradId})`} />
        <ellipse cx="140" cy="368" rx="96" ry="15" fill="rgba(16, 6, 8, 0.34)" />

        {/* Back hair */}
        {(avatarConfig.hairStyle === 'long' || avatarConfig.hairStyle === 'bob') && (
          <path
            d={
              avatarConfig.hairStyle === 'long'
                ? 'M78 96 Q70 194 88 242 L192 242 Q210 194 202 96 Z'
                : 'M84 96 Q78 164 96 196 L184 196 Q202 164 196 96 Z'
            }
            fill={hair.shadeHex}
          />
        )}

        {/* Shoulders & outfit */}
        <path
          d="M44 378 Q50 242 140 232 Q230 242 236 378 Z"
          fill="#fff6ea"
          stroke="#311a16"
          strokeWidth="3"
        />
        <path
          d="M68 378 L78 248 L114 248 L120 302 L160 302 L166 248 L202 248 L212 378 Z"
          fill={outfit.baseHex}
          stroke="#2f1814"
          strokeWidth="3"
        />
        <path
          d="M92 378 L98 286 L182 286 L188 378 Z"
          fill={outfit.shadeHex}
          opacity="0.36"
        />
        <circle cx="140" cy="272" r="9.5" fill={accentHex} stroke="#2f1814" strokeWidth="2" />

        {/* Neck */}
        <rect x="122" y="182" width="36" height="58" rx="12" fill={skin.shadeHex} />

        {/* Head */}
        <path
          d="M90 112 Q90 66 140 66 Q190 66 190 112 L188 158 Q186 194 140 198 Q94 194 92 158 Z"
          fill={skin.baseHex}
          stroke="#4e2d24"
          strokeWidth="3"
        />

        {/* Hair bangs */}
        <path
          d="M84 124 Q84 56 140 54 Q196 56 196 124 Q174 86 144 102 Q114 86 84 124 Z"
          fill={hair.baseHex}
          stroke="#2b1713"
          strokeWidth="2.6"
        />
        <path
          d="M104 78 Q140 66 176 80"
          stroke="#ffffff"
          strokeWidth="3.5"
          fill="none"
          strokeLinecap="round"
          opacity="0.24"
        />

        {/* Rosy cheeks */}
        <ellipse cx="107" cy="150" rx="11" ry="6" fill="#ff7c94" opacity={blushOpacity} />
        <ellipse cx="173" cy="150" rx="11" ry="6" fill="#ff7c94" opacity={blushOpacity} />

        {/* Expressive Eyes & Brows */}
        {mood === 'happy' ? (
          <>
            <path d="M108 118 Q118 111 128 118 M152 118 Q162 111 172 118" stroke="#341e18" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <path d="M109 134 Q118 125 127 134 M153 134 Q162 125 171 134" stroke="#2c1714" strokeWidth="3.6" fill="none" strokeLinecap="round" />
            <path d="M132 162 Q140 173 148 162 Z" fill="#b74b58" stroke="#66272c" strokeWidth="2" />
          </>
        ) : mood === 'curious' ? (
          <>
            <path d="M108 119 Q118 115 128 119 M152 113 Q162 106 172 114" stroke="#341e18" strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse cx="118" cy="134" rx="7.5" ry="9" fill="#2e1b18" />
            <circle cx="120" cy="131" r="2.6" fill="#fff" />
            <ellipse cx="162" cy="133" rx="8.5" ry="10" fill="#2e1b18" />
            <circle cx="164" cy="129.5" r="2.8" fill="#fff" />
            <ellipse cx="141" cy="164" rx="5.5" ry="4" fill="#9c4c4f" />
          </>
        ) : mood === 'thoughtful' ? (
          <>
            <path d="M108 117 Q118 113 128 118 M152 118 Q162 113 172 117" stroke="#341e18" strokeWidth="2.8" fill="none" strokeLinecap="round" />
            <ellipse cx="118" cy="134" rx="7" ry="8" fill="#2e1b18" />
            <circle cx="120" cy="131.5" r="2.4" fill="#fff" />
            <ellipse cx="162" cy="134" rx="7" ry="8" fill="#2e1b18" />
            <circle cx="164" cy="131.5" r="2.4" fill="#fff" />
            <path d="M134 163 Q140 165 146 162" stroke="#7d3b3f" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M108 119 Q118 114 128 118 M152 118 Q162 114 172 119" stroke="#341e18" strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse cx="118" cy="134" rx="7.5" ry="9" fill="#2e1b18" />
            <circle cx="120" cy="131" r="2.6" fill="#fff" />
            <circle cx="116" cy="137" r="1.4" fill="#ffd9a6" />
            <ellipse cx="162" cy="134" rx="7.5" ry="9" fill="#2e1b18" />
            <circle cx="164" cy="131" r="2.6" fill="#fff" />
            <circle cx="160" cy="137" r="1.4" fill="#ffd9a6" />
            <path d="M131 162 Q140 169 149 162" stroke="#733336" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          </>
        )}

        {/* Glasses */}
        {hasGlasses && (
          <g stroke="#d8a24e" strokeWidth="2.6" fill="rgba(255,248,225,0.16)">
            <rect x="103" y="124" width="30" height="20" rx="6" />
            <rect x="147" y="124" width="30" height="20" rx="6" />
            <line x1="133" y1="133" x2="147" y2="133" />
          </g>
        )}

        {/* Ribbon */}
        {hasRibbon && (
          <g transform="translate(175, 84)">
            <circle cx="0" cy="0" r="6" fill={accentHex} />
            <path d="M0 0 L15 -8 L13 8 Z" fill={accentHex} />
            <path d="M0 0 L-12 -10 L-10 6 Z" fill={accentHex} />
          </g>
        )}

        {/* Cozy Straw Hat */}
        {hasStrawHat && (
          <g>
            <ellipse cx="140" cy="74" rx="76" ry="17" fill="#c9954c" stroke="#5e3d1e" strokeWidth="3" />
            <path d="M92 71 Q140 30 188 71 Z" fill="#d9a85c" stroke="#5e3d1e" strokeWidth="3" />
            <path d="M96 67 Q140 58 184 67" stroke={accentHex} strokeWidth="6" fill="none" />
          </g>
        )}
      </svg>
    </div>
  );
});
