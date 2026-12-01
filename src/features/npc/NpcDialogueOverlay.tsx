import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  EyeOff,
  FastForward,
  Heart,
  MessageCircle,
  Play,
  Settings2,
  SkipForward,
  X,
} from 'lucide-react';
import {
  getNpcRelationship,
  loadNpcRelationshipState,
  recordNpcConversation,
  resolveNpcProfile,
  saveNpcRelationshipState,
  selectHadesDialogueLine,
  setNpcErrandStatus,
  type NpcDialogueActionKind,
  type NpcDialogueChoice,
  type NpcDialogueContext,
  type NpcMood,
} from '../../shared/npc/npcDialogueRegistry';
import { splitVietnameseGraphemes } from '../../shared/adv/advGrapheme';
import {
  loadAdvConfig,
  loadSeenAdvNodeIds,
  markAdvNodeSeen,
  normalizeAdvConfig,
  saveAdvConfig,
} from '../../shared/adv/advSettings';
import type { AdvBacklogEntry, AdvConfig, AdvTier } from '../../shared/adv/advTypes';
import type { MapId } from '../../shared/types';
import { gameAudio } from '../../game/audio/gameAudioManager';
import { AdvCharacterBust } from '../adv/AdvCharacterBust';
import '../adv/advStage.css';

interface NpcDialogueOverlayProps {
  npcId: string;
  mapId: MapId;
  fallbackLabelVi?: string;
  fallbackRole?: string;
  fallbackDialogueVi?: string;
  context: Omit<NpcDialogueContext, 'affinity' | 'errandStatus'>;
  worldId: string;
  userId: string;
  onAction: (action: NpcDialogueActionKind) => void;
  onClose: () => void;
}

const MOOD_CAMERA: Readonly<Record<NpcMood, { panX: number; panY: number; zoom: number }>> = {
  warm: { panX: 0, panY: 0, zoom: 1.02 },
  happy: { panX: -12, panY: 4, zoom: 1.06 },
  curious: { panX: 12, panY: -4, zoom: 1.05 },
  thoughtful: { panX: -6, panY: -6, zoom: 1.07 },
};

const TIER_LABELS: Readonly<Record<AdvTier, string>> = {
  quick: 'Quick',
  adv: 'ADV',
  cinematic: 'Cinematic',
};

const PETALS_STYLE = [
  { left: '8%', dur: '11s', delay: '0s' },
  { left: '22%', dur: '14s', delay: '-4s' },
  { left: '38%', dur: '10s', delay: '-2s' },
  { left: '54%', dur: '13s', delay: '-6s' },
  { left: '68%', dur: '12s', delay: '-1s' },
  { left: '82%', dur: '15s', delay: '-5s' },
  { left: '92%', dur: '11s', delay: '-3s' },
] as const;

export function NpcDialogueOverlay({
  npcId,
  mapId,
  fallbackLabelVi,
  fallbackRole,
  fallbackDialogueVi,
  context,
  worldId,
  userId,
  onAction,
  onClose,
}: NpcDialogueOverlayProps) {
  const profile = useMemo(
    () => resolveNpcProfile(npcId, { labelVi: fallbackLabelVi, role: fallbackRole, dialogueVi: fallbackDialogueVi }),
    [npcId, fallbackLabelVi, fallbackRole, fallbackDialogueVi],
  );

  const [{ relMap, chosenLineId }, setDialogueSession] = useState(() => {
    const loaded = loadNpcRelationshipState(worldId, userId);
    const curRel = getNpcRelationship(loaded, profile.id);
    const pick = selectHadesDialogueLine(profile.id, {
      ...context,
      mapId,
      affinity: curRel.affinity,
      errandStatus: curRel.errandStatus,
      talkCount: curRel.talkCount ?? 0,
      seenLineIds: curRel.seenLineIds ?? [],
    });
    const updated = recordNpcConversation(loaded, profile.id, Date.now(), pick?.id ?? null);
    queueMicrotask(() => saveNpcRelationshipState(worldId, userId, updated));
    return { relMap: updated, chosenLineId: pick?.id ?? null };
  });
  const rel = getNpcRelationship(relMap, profile.id);
  const seenBeforeOpen = useMemo(
    () => (rel.seenLineIds ?? []).filter((id) => id !== chosenLineId),
    [rel.seenLineIds, chosenLineId],
  );

  const [nodeId, setNodeId] = useState<string>(profile.entryNodeId);
  const node = profile.nodes[nodeId] ?? profile.nodes[profile.entryNodeId]!;

  const fullContext: NpcDialogueContext = useMemo(
    () => ({
      ...context,
      mapId,
      affinity: rel.affinity,
      errandStatus: rel.errandStatus,
      talkCount: Math.max(0, (rel.talkCount ?? 1) - 1),
      seenLineIds: seenBeforeOpen,
    }),
    [context, mapId, rel.affinity, rel.errandStatus, rel.talkCount, seenBeforeOpen],
  );

  const fullText = useMemo(() => node.textVi(fullContext), [node, fullContext]);
  const graphemes = useMemo(() => splitVietnameseGraphemes(fullText), [fullText]);
  const choices = useMemo(() => node.choices?.(fullContext) ?? [], [node, fullContext]);

  const [advConfig, setAdvConfig] = useState<AdvConfig>(() => loadAdvConfig());
  const [seenAdvNodes, setSeenAdvNodes] = useState<Set<string>>(() => loadSeenAdvNodeIds());
  const [autoMode, setAutoMode] = useState(false);
  const [skipMode, setSkipMode] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const [subPanel, setSubPanel] = useState<'none' | 'backlog' | 'config'>('none');

  const nodeSeenKey = `${profile.id}:${node.id}:${chosenLineId ?? node.id}`;
  const isCurrentNodeSeen = seenAdvNodes.has(nodeSeenKey);

  const [backlog, setBacklog] = useState<AdvBacklogEntry[]>(() => [
    {
      id: `${node.id}:0`,
      speakerName: profile.nameVi,
      speakerRole: profile.roleTitleVi,
      text: fullText,
      mood: node.mood,
    },
  ]);

  const appendBacklogForNode = useCallback(
    (targetNodeId: string) => {
      const targetNode = profile.nodes[targetNodeId];
      if (!targetNode) return;
      const nextText = targetNode.textVi(fullContext);
      setBacklog((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.id.startsWith(`${targetNode.id}:`) && last.text === nextText) return prev;
        return [
          ...prev,
          {
            id: `${targetNode.id}:${prev.length}`,
            speakerName: profile.nameVi,
            speakerRole: profile.roleTitleVi,
            text: nextText,
            mood: targetNode.mood,
          },
        ];
      });
    },
    [fullContext, profile.nameVi, profile.nodes, profile.roleTitleVi],
  );

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const revealKey = `${node.id}:${fullText}`;
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [doneRevealKey, setDoneRevealKey] = useState<string | null>(() =>
    prefersReducedMotion ? revealKey : null,
  );
  const typingDone =
    prefersReducedMotion ||
    doneRevealKey === revealKey ||
    (skipMode && isCurrentNodeSeen && choices.length === 0);

  const markCurrentSeen = useCallback(() => {
    setSeenAdvNodes((prev) => markAdvNodeSeen(nodeSeenKey, prev));
  }, [nodeSeenKey]);

  useEffect(() => {
    const pEl = textRef.current;
    if (!pEl) return;
    if (typingDone) {
      pEl.textContent = fullText;
      return;
    }
    pEl.textContent = '';
    let shown = 0;
    let accum = 0;
    let lastTs = performance.now();
    const speedPerSec = advConfig.tier === 'quick' ? Math.max(85, advConfig.textSpeed) : advConfig.textSpeed;
    const charsPerMs = speedPerSec / 1000;
    const tick = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - lastTs));
      lastTs = now;
      accum += dt * charsPerMs;
      const nextCount = Math.min(graphemes.length, Math.floor(accum));
      if (nextCount !== shown) {
        shown = nextCount;
        pEl.textContent = graphemes.slice(0, shown).join('');
      }
      if (shown >= graphemes.length) {
        rafRef.current = null;
        setDoneRevealKey(revealKey);
        markCurrentSeen();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [revealKey, fullText, graphemes, advConfig.tier, advConfig.textSpeed, typingDone, markCurrentSeen]);

  const goToNextNode = useCallback(
    (nextId: string) => {
      appendBacklogForNode(nextId);
      setNodeId(nextId);
    },
    [appendBacklogForNode],
  );

  // Auto / Skip Read scheduler (pure UI transition — never triggers gameplay side effects)
  useEffect(() => {
    if (!typingDone || choices.length > 0 || subPanel !== 'none' || hideUi) return;
    if (skipMode) {
      if (!node.nextNodeId || !profile.nodes[node.nextNodeId]) return;
      const nextKey = `${profile.id}:${node.nextNodeId}:${chosenLineId ?? node.nextNodeId}`;
      if (!seenAdvNodes.has(nextKey)) return;
      const timer = window.setTimeout(() => goToNextNode(node.nextNodeId!), 85);
      return () => window.clearTimeout(timer);
    }
    if (autoMode && node.nextNodeId && profile.nodes[node.nextNodeId]) {
      const timer = window.setTimeout(() => goToNextNode(node.nextNodeId!), advConfig.autoDelayMs);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    typingDone,
    choices.length,
    subPanel,
    hideUi,
    skipMode,
    autoMode,
    node.nextNodeId,
    profile.id,
    profile.nodes,
    chosenLineId,
    seenAdvNodes,
    advConfig.autoDelayMs,
    goToNextNode,
  ]);

  const handleAdvanceOrSkip = useCallback(() => {
    if (hideUi) {
      setHideUi(false);
      return;
    }
    if (!typingDone) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (textRef.current) {
        textRef.current.textContent = fullText;
      }
      setDoneRevealKey(revealKey);
      markCurrentSeen();
      return;
    }
    if (node.nextNodeId && profile.nodes[node.nextNodeId]) {
      if (advConfig.voiceEnabled) {
        gameAudio.playSfx('ui_select', { volumeScale: 0.45 });
      }
      goToNextNode(node.nextNodeId);
    } else if (choices.length === 0) {
      onClose();
    }
  }, [
    hideUi,
    typingDone,
    fullText,
    revealKey,
    markCurrentSeen,
    node.nextNodeId,
    profile.nodes,
    advConfig.voiceEnabled,
    goToNextNode,
    choices.length,
    onClose,
  ]);

  const handleSelectChoice = useCallback(
    (choice: NpcDialogueChoice) => {
      setAutoMode(false);
      setSkipMode(false);
      if (advConfig.voiceEnabled) {
        gameAudio.playSfx('ui_select', { volumeScale: 0.6 });
      }
      if (choice.action === 'accept_errand') {
        setDialogueSession((prev) => {
          const next = setNpcErrandStatus(prev.relMap, profile.id, 'active', 0);
          queueMicrotask(() => saveNpcRelationshipState(worldId, userId, next));
          return { ...prev, relMap: next };
        });
      } else if (choice.action === 'complete_errand') {
        gameAudio.playStinger('quest');
        setDialogueSession((prev) => {
          const next = setNpcErrandStatus(prev.relMap, profile.id, 'done', 2);
          queueMicrotask(() => saveNpcRelationshipState(worldId, userId, next));
          return { ...prev, relMap: next };
        });
      } else if (choice.action) {
        onAction(choice.action);
        return;
      }

      if (choice.closesDialogue) {
        onClose();
        return;
      }
      if (choice.nextNodeId && profile.nodes[choice.nextNodeId]) {
        goToNextNode(choice.nextNodeId);
      }
    },
    [advConfig.voiceEnabled, profile.id, profile.nodes, worldId, userId, onAction, onClose, goToNextNode],
  );

  const updateConfig = useCallback((patch: Partial<AdvConfig>) => {
    setAdvConfig((prev) => saveAdvConfig(normalizeAdvConfig({ ...prev, ...patch })));
  }, []);

  const cycleTier = useCallback(() => {
    const order: AdvTier[] = ['quick', 'adv', 'cinematic'];
    const next = order[(order.indexOf(advConfig.tier) + 1) % order.length]!;
    updateConfig({ tier: next });
  }, [advConfig.tier, updateConfig]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (subPanel !== 'none') {
          setSubPanel('none');
        } else if (hideUi) {
          setHideUi(false);
        } else {
          onClose();
        }
        return;
      }
      if (subPanel !== 'none') return;
      const lower = e.key.toLowerCase();
      if (lower === 'h') {
        e.preventDefault();
        e.stopPropagation();
        setHideUi((cur) => !cur);
        return;
      }
      if (lower === 'l') {
        e.preventDefault();
        e.stopPropagation();
        setSubPanel((cur) => (cur === 'backlog' ? 'none' : 'backlog'));
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyJ') {
        if (document.activeElement instanceof HTMLButtonElement && e.code === 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        handleAdvanceOrSkip();
        return;
      }
      if (typingDone && choices.length > 0) {
        const idx = Number(e.key) - 1;
        if (Number.isInteger(idx) && idx >= 0 && idx < choices.length) {
          e.preventDefault();
          e.stopPropagation();
          handleSelectChoice(choices[idx]!);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [subPanel, hideUi, onClose, handleAdvanceOrSkip, handleSelectChoice, typingDone, choices]);

  const filledHearts = Math.min(5, Math.max(1, Math.ceil(rel.affinity / 2)));
  const cam = MOOD_CAMERA[node.mood] ?? MOOD_CAMERA.warm;

  return (
    <div
      className="adv-stage-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Trò chuyện với ${profile.nameVi}`}
      data-testid="npc-dialogue-overlay"
      data-adv-tier={advConfig.tier}
      data-hidden-ui={String(hideUi)}
      onClick={hideUi ? () => setHideUi(false) : onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        setHideUi((cur) => !cur);
      }}
    >
      <div className="adv-stage-letterbox adv-stage-letterbox--top" />
      <div className="adv-stage-letterbox adv-stage-letterbox--bottom" />

      {/* Camera-choreographed standing portrait */}
      <div
        className="adv-stage-camera"
        style={
          advConfig.tier !== 'quick' && !prefersReducedMotion
            ? { transform: `translate3d(${cam.panX}px, ${cam.panY}px, 0) scale(${cam.zoom})` }
            : undefined
        }
      >
        <div className="adv-stage__portrait-anchor">
          <AdvCharacterBust
            npcId={profile.id}
            nameVi={profile.nameVi}
            avatarConfig={profile.avatarConfig}
            mood={node.mood}
            accentHex={profile.accentHex}
          />
        </div>
      </div>

      {/* GPU-only atmospheric petals */}
      <div className="adv-stage__petals" aria-hidden="true">
        {PETALS_STYLE.map((p, idx) => (
          <span
            key={idx}
            className="adv-stage__petal"
            style={{
              left: p.left,
              ['--petal-dur' as string]: p.dur,
              ['--petal-delay' as string]: p.delay,
            }}
          />
        ))}
      </div>

      {hideUi && (
        <button
          type="button"
          className="adv-stage__restore-btn"
          onClick={(e) => {
            e.stopPropagation();
            setHideUi(false);
          }}
        >
          Hiện lại khung thoại (H)
        </button>
      )}

      {/* Branching choices */}
      {typingDone && choices.length > 0 && !hideUi && (
        <div
          className="adv-stage__choices-wrap"
          data-testid="npc-dialogue-choices"
          onClick={(e) => e.stopPropagation()}
        >
          {choices.map((choice, idx) => (
            <button
              key={choice.id}
              type="button"
              className={`adv-stage__choice-btn ${choice.action ? 'adv-stage__choice-btn--primary' : ''}`}
              data-testid={`npc-choice-${choice.id}`}
              onClick={() => handleSelectChoice(choice)}
            >
              <span className="adv-stage__choice-num">{idx + 1}</span>
              <span>{choice.labelVi}</span>
              {choice.badgeVi ? (
                <span className="adv-stage__choice-badge">{choice.badgeVi}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {/* Visual Novel Glass Dialogue Shell */}
      <div className="adv-stage__shell" onClick={(e) => e.stopPropagation()}>
        <div className="adv-stage__top-row">
          <div className="adv-stage__nameplate" style={{ borderColor: profile.accentHex }}>
            <span className="adv-stage__nameplate-dot" style={{ background: profile.accentHex }} />
            <MessageCircle size={13} aria-hidden />
            <strong>{profile.nameVi}</strong>
            <span className="adv-stage__role">{profile.roleTitleVi}</span>
            <span className="adv-stage__affinity" title={`Thân thiết cấp ${rel.affinity}/10`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Heart
                  key={i}
                  size={12}
                  fill={i < filledHearts ? '#ec6d8a' : 'transparent'}
                  color={i < filledHearts ? '#ff8ba5' : '#a88370'}
                />
              ))}
            </span>
          </div>

          <div className="adv-stage__quick-menu">
            <button
              type="button"
              className="adv-stage__qbtn"
              onClick={cycleTier}
              title="Đổi phong cách hiển thị (Quick / ADV / Cinematic)"
            >
              {TIER_LABELS[advConfig.tier]}
            </button>
            <button
              type="button"
              className={`adv-stage__qbtn ${subPanel === 'backlog' ? 'is-on' : ''}`}
              data-testid="btn-npc-adv-backlog"
              onClick={() => setSubPanel((cur) => (cur === 'backlog' ? 'none' : 'backlog'))}
            >
              <BookOpen size={12} /> Nhật ký
            </button>
            <button
              type="button"
              className={`adv-stage__qbtn ${autoMode ? 'is-on' : ''}`}
              data-testid="btn-npc-adv-auto"
              onClick={() => setAutoMode((cur) => !cur)}
            >
              <Play size={12} /> Auto
            </button>
            <button
              type="button"
              className={`adv-stage__qbtn ${skipMode ? 'is-on' : ''}`}
              data-testid="btn-npc-adv-skip"
              onClick={() => setSkipMode((cur) => !cur)}
            >
              <FastForward size={12} /> Skip
            </button>
            <button
              type="button"
              className="adv-stage__qbtn"
              data-testid="btn-npc-adv-hide"
              onClick={() => setHideUi(true)}
            >
              <EyeOff size={12} /> Ẩn
            </button>
            <button
              type="button"
              className={`adv-stage__qbtn ${subPanel === 'config' ? 'is-on' : ''}`}
              data-testid="btn-npc-adv-config"
              onClick={() => setSubPanel((cur) => (cur === 'config' ? 'none' : 'config'))}
            >
              <Settings2 size={12} />
            </button>
            <button
              type="button"
              className="adv-stage__qbtn"
              data-testid="btn-npc-dialogue-close"
              aria-label="Đóng hội thoại"
              onClick={onClose}
            >
              <X size={13} /> Đóng
            </button>
          </div>
        </div>

        <div className="adv-stage__textbox">
          <svg className="adv-stage__filigree adv-stage__filigree--tl" viewBox="0 0 24 24" aria-hidden>
            <path d="M2 22V6Q2 2 6 2H22M6 15V8Q6 6 8 6H15" fill="none" stroke="#f7cf86" strokeWidth="1.6" />
          </svg>
          <svg className="adv-stage__filigree adv-stage__filigree--tr" viewBox="0 0 24 24" aria-hidden>
            <path d="M2 22V6Q2 2 6 2H22M6 15V8Q6 6 8 6H15" fill="none" stroke="#f7cf86" strokeWidth="1.6" />
          </svg>
          <svg className="adv-stage__filigree adv-stage__filigree--bl" viewBox="0 0 24 24" aria-hidden>
            <path d="M2 22V6Q2 2 6 2H22M6 15V8Q6 6 8 6H15" fill="none" stroke="#f7cf86" strokeWidth="1.6" />
          </svg>
          <svg className="adv-stage__filigree adv-stage__filigree--br" viewBox="0 0 24 24" aria-hidden>
            <path d="M2 22V6Q2 2 6 2H22M6 15V8Q6 6 8 6H15" fill="none" stroke="#f7cf86" strokeWidth="1.6" />
          </svg>

          <div
            className="adv-stage__body"
            data-testid="npc-dialogue-text"
            onClick={handleAdvanceOrSkip}
            role="button"
            tabIndex={0}
          >
            <p ref={textRef}>{typingDone ? fullText : undefined}</p>
            {!typingDone ? (
              <span className="adv-stage__cursor" aria-hidden>▌</span>
            ) : (
              <span className="adv-stage__star" aria-hidden>✿</span>
            )}
          </div>

          <div className="adv-stage__footer">
            <span className="adv-stage__hint">
              {!typingDone
                ? 'Nhấn hoặc Space để hiện hết câu'
                : choices.length > 0
                  ? 'Chọn một hướng trò chuyện phía trên'
                  : 'Nhấn hoặc Space để tiếp'}
            </span>

            {!typingDone ? (
              <button
                type="button"
                className="adv-stage__action-btn"
                data-testid="btn-npc-dialogue-skip"
                onClick={handleAdvanceOrSkip}
              >
                <SkipForward size={13} /> Hiện hết chữ (Space)
              </button>
            ) : node.nextNodeId && choices.length === 0 ? (
              <button
                type="button"
                className="adv-stage__action-btn adv-stage__action-btn--primary"
                data-testid="btn-npc-dialogue-next"
                onClick={handleAdvanceOrSkip}
              >
                Tiếp tục →
              </button>
            ) : choices.length === 0 ? (
              <button
                type="button"
                className="adv-stage__action-btn"
                onClick={onClose}
              >
                Kết thúc trò chuyện
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Backlog Sub-modal (Read-only, zero gameplay side effects) */}
      {subPanel === 'backlog' && (
        <div
          className="adv-stage__submodal-backdrop"
          onClick={(e) => {
            e.stopPropagation();
            setSubPanel('none');
          }}
        >
          <div className="adv-stage__submodal" onClick={(e) => e.stopPropagation()}>
            <div className="adv-stage__submodal-head">
              <h3>Nhật ký hội thoại</h3>
              <button type="button" className="adv-stage__qbtn" onClick={() => setSubPanel('none')}>
                <X size={13} /> Đóng (Esc)
              </button>
            </div>
            <div className="adv-stage__submodal-body">
              {backlog.map((entry) => (
                <div key={entry.id} className="adv-stage__log-entry">
                  <div className="adv-stage__log-who">{entry.speakerName} · {entry.speakerRole}</div>
                  <div className="adv-stage__log-text">{entry.text}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Config Sub-modal */}
      {subPanel === 'config' && (
        <div
          className="adv-stage__submodal-backdrop"
          onClick={(e) => {
            e.stopPropagation();
            setSubPanel('none');
          }}
        >
          <div className="adv-stage__submodal" onClick={(e) => e.stopPropagation()}>
            <div className="adv-stage__submodal-head">
              <h3>Cài đặt Visual Novel</h3>
              <button type="button" className="adv-stage__qbtn" onClick={() => setSubPanel('none')}>
                <X size={13} /> Đóng (Esc)
              </button>
            </div>
            <div className="adv-stage__submodal-body">
              <div className="adv-stage__cfg-row">
                <span>Kiểu trình diễn</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['quick', 'adv', 'cinematic'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`adv-stage__qbtn ${advConfig.tier === t ? 'is-on' : ''}`}
                      onClick={() => updateConfig({ tier: t })}
                    >
                      {TIER_LABELS[t]}
                    </button>
                  ))}
                </div>
                <span />
              </div>
              <div className="adv-stage__cfg-row">
                <label htmlFor="advCfgSpeed">Tốc độ gõ chữ</label>
                <input
                  id="advCfgSpeed"
                  type="range"
                  min={20}
                  max={120}
                  value={advConfig.textSpeed}
                  onChange={(e) => updateConfig({ textSpeed: Number(e.target.value) })}
                />
                <span>{advConfig.textSpeed}/s</span>
              </div>
              <div className="adv-stage__cfg-row">
                <label htmlFor="advCfgAuto">Trễ Auto (ms)</label>
                <input
                  id="advCfgAuto"
                  type="range"
                  min={600}
                  max={3500}
                  step={100}
                  value={advConfig.autoDelayMs}
                  onChange={(e) => updateConfig({ autoDelayMs: Number(e.target.value) })}
                />
                <span>{advConfig.autoDelayMs}</span>
              </div>
              <div className="adv-stage__cfg-row">
                <label htmlFor="advCfgVoice">Âm báo thoại</label>
                <input
                  id="advCfgVoice"
                  type="checkbox"
                  checked={advConfig.voiceEnabled}
                  onChange={(e) => updateConfig({ voiceEnabled: e.target.checked })}
                />
                <span>{advConfig.voiceEnabled ? 'Bật' : 'Tắt'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
