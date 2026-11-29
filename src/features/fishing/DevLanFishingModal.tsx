import { useCallback, useEffect, useRef, useState } from 'react';
import { devLanRequestHeaders } from '../../lib/backend/devLanSessionHeaders';
import { gameEventBus } from '../../game/eventBus';
import { createFishingCastId } from '../../shared/fishing/fishingCastId';
import { BAITS, FISHING_LOCATIONS, HOOKS, LINES, PROGRESSION_FISH, type FishingLocation } from '../../shared/fishing/progression/catalog';
import { FISHING_DT } from '../../shared/fishing/progression/encounter';
import { isFishingTerminal, stepFishing } from '../../shared/fishing/progression/engine';
import { fishingInputChange, type FishingInputChange } from '../../shared/fishing/progression/replay';
import type { AvatarConfig } from '../../shared/types';
import type { Facing8 } from '../../shared/movement/facing8';
import type { WorldFishingSnapshot } from '../../server/fishing/worldFishingService';
import { FishingModalFrame } from '../donor/FishingModalFrame';
import { FishingProductionView } from './FishingProductionView';

type Slot = { index: number; stackId: string };
type EquipmentItem = Slot & { sku: string };
type Setup = { session: WorldFishingSnapshot | null; equipment: EquipmentItem[]; journal: Record<string, { count: number; firstAtMs: number }> };
type Props = {
  worldId: string; spot: FishingLocation; rod?: Slot; avatar: AvatarConfig; facing: Facing8;
  onClose: () => void; onInventoryRefresh: (worldId: string) => Promise<void>;
};

async function fishingRequest<T>(worldId: string, body?: object): Promise<T> {
  if (!import.meta.env.DEV) throw new Error('Bạn chỉ có thể mở ở bản chơi thử LAN.');
  const response = await fetch('/api/dev-lan/fishing?' + new URLSearchParams({ worldId }), {
    headers: devLanRequestHeaders(), method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  const result = await response.json() as { ok: boolean; data?: T; message?: string };
  if (!response.ok || !result.ok) throw new Error(result.message ?? 'Chưa kết nối được với điểm câu.');
  return result.data as T;
}

function ActiveFishing({ initial, props }: { initial: WorldFishingSnapshot; props: Props }) {
  const { worldId, avatar, facing, onInventoryRefresh, onClose } = props;
  const { encounter } = initial;
  const state = useRef(initial.state);
  const displayed = useRef(initial.state);
  const receipt = useRef(initial.receipt);
  const controls = useRef({ ...initial.state.controls, action: false });
  const pressed = useRef(false);
  const unacked = useRef<FishingInputChange[]>([]);
  const ack = useRef(initial.state.tick);
  const activeRequest = useRef<Promise<void> | null>(null);
  const paused = useRef(false);
  const closeOperation = useRef<Promise<void> | null>(null);
  const sendAt = useRef(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let frame = 0;
    let previous = performance.now();
    let elapsed = 0;
    let live = true;
    const tick = (now: number) => {
      const dt = now - previous;
      previous = now;
      if (!document.hidden && !paused.current && !receipt.current && !isFishingTerminal(state.current) && unacked.current.length < 96) {
        elapsed += Math.min(dt / 1000, .10);
        while (elapsed >= FISHING_DT && !isFishingTerminal(state.current) && unacked.current.length < 96) {
          const next = { ...controls.current, action: controls.current.action || (pressed.current && !state.current.controls.action) };
          if (next.action) pressed.current = false;
          const change = fishingInputChange(state.current.tick + 1, state.current.controls, next);
          if (change) unacked.current.push(change);
          state.current = stepFishing(state.current, encounter, next);
          if (!isFishingTerminal(state.current)) displayed.current = state.current;
          elapsed -= FISHING_DT;
        }
      } else elapsed = 0;
      if (!document.hidden && !paused.current && !receipt.current && !activeRequest.current && state.current.tick > ack.current && now >= sendAt.current) {
        sendAt.current = now + 350;
        activeRequest.current = fishingRequest<WorldFishingSnapshot>(worldId, {
          kind: 'checkpoint', sessionId: encounter.sessionId, throughTick: state.current.tick, changes: [...unacked.current],
        }).then((reply) => {
          ack.current = reply.state.tick;
          unacked.current = unacked.current.filter(([at]) => at > ack.current);
          if (reply.state.tick > state.current.tick) {
            state.current = reply.state;
            displayed.current = reply.state;
            controls.current = { ...reply.state.controls, action: false };
          }
          if (reply.receipt) {
            receipt.current = reply.receipt;
            if (reply.receipt.reason === 'finished') displayed.current = reply.state;
            else if (live) setNotice('Lượt câu đã hết hạn.');
            void onInventoryRefresh(worldId);
          } else if (live) setNotice('');
        }).catch(() => { if (live) setNotice('Đang thử gửi lại lượt câu…'); })
          .finally(() => { activeRequest.current = null; });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [encounter, worldId, onInventoryRefresh]);

  const release = () => {
    pressed.current = false;
    controls.current.action = false;
    if (state.current.activity?.mode === 'underwater') {
      const { hook } = state.current.activity.state;
      controls.current.x = Math.round(hook.x * 255);
      controls.current.y = Math.round(hook.y * 255);
    }
  };
  const cancel = useCallback(() => {
    paused.current = true;
    closeOperation.current ??= (async () => {
      await activeRequest.current;
      if (receipt.current) return;
      if (state.current.tick > ack.current && !isFishingTerminal(state.current)) {
        try {
          await fishingRequest(worldId, { kind: 'checkpoint', sessionId: encounter.sessionId,
            throughTick: state.current.tick, changes: unacked.current });
        } catch { /* The confirmed checkpoint still settles on cancel. */ }
      }
      await fishingRequest(worldId, { kind: 'cancel', sessionId: encounter.sessionId });
      await onInventoryRefresh(worldId);
    })().catch(() => { /* The encounter remains resumable until its lease expires. */ });
  }, [encounter.sessionId, worldId, onInventoryRefresh]);
  useEffect(() => gameEventBus.on('cmd:fishing-close', () => {
    cancel();
    void closeOperation.current?.finally(onClose);
  }), [cancel, onClose]);

  return <FishingProductionView encounter={encounter} avatar={avatar} facing={facing} readState={() => displayed.current}
    statusMessage={notice} onAction={(held) => { if (held && !controls.current.action) pressed.current = true; controls.current.action = held; }}
    onAim={(x, y) => {
      if (state.current.activity?.mode === 'underwater') controls.current = { ...controls.current, x, y };
    }} onRelease={release} onCancel={cancel} onClose={() => { void (closeOperation.current ?? Promise.resolve()).finally(onClose); }} />;
}

export default function DevLanFishingModal(props: Props) {
  const { worldId, spot, rod, onClose } = props;
  const [setup, setSetup] = useState<Setup | null>(null);
  const [session, setSession] = useState<WorldFishingSnapshot | null>(null);
  const [message, setMessage] = useState('Đang lấy đồ câu…');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState({ line: '', hook: '', bait: '' });
  const castAttempt = useRef<{ signature: string; id: string } | null>(null);
  useEffect(() => {
    let live = true;
    void fishingRequest<Setup>(worldId).then((result) => {
      if (!live) return;
      setSetup(result);
      setSession(result.session);
      setMessage('');
    }).catch((error: Error) => { if (live) setMessage(error.message); });
    return () => { live = false; };
  }, [worldId]);
  useEffect(() => gameEventBus.on('cmd:fishing-close', () => {
    if (!busy && !session) onClose();
  }), [busy, session, onClose]);
  const equipment = setup?.equipment ?? [];
  const lines = equipment.filter(({ sku }) => Object.hasOwn(LINES, sku));
  const hooks = equipment.filter(({ sku }) => Object.hasOwn(HOOKS, sku));
  const baits = equipment.filter(({ sku }) => Object.hasOwn(BAITS, sku));
  const line = lines.find(({ stackId }) => stackId === selected.line) ?? lines[0];
  const hook = hooks.find(({ stackId }) => stackId === selected.hook) ?? hooks[0];
  const bait = baits.find(({ stackId }) => stackId === selected.bait) ?? baits.find(({ sku }) => sku === 'bait_free_worm');
  const slot = ({ index, stackId }: Slot): Slot => ({ index, stackId });

  async function cast() {
    if (!rod || !line || !hook || busy) return;
    setBusy(true);
    gameEventBus.emit('cmd:fishing-position');
    try {
      const gear = { rod: slot(rod), line: slot(line), hook: slot(hook), ...(bait ? { bait: slot(bait) } : {}) };
      const signature = JSON.stringify(gear);
      if (castAttempt.current?.signature !== signature) castAttempt.current = { signature, id: createFishingCastId() };
      const result = await fishingRequest<WorldFishingSnapshot>(worldId, { kind: 'cast', castId: castAttempt.current.id, location: spot, depth: 0, gear });
      if (result.receipt) {
        castAttempt.current = null;
        setMessage('Lượt trước đã kết thúc. Chờ một chút rồi quăng lại nhé.');
      } else {
        setSession(result);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Chưa quăng được cần.'); }
    finally { setBusy(false); }
  }

  if (session) return <ActiveFishing key={session.encounter.sessionId} initial={session} props={props} />;
  return <FishingModalFrame title={FISHING_LOCATIONS[spot].label} testId="m3g-world-fishing" onClose={() => { if (!busy) onClose(); }}>
    <p role="status">{message || (!rod ? 'Hãy cầm cần câu trên hàng nhanh.' : !line || !hook ? 'Lấy dây và lưỡi câu trong bộ dụng cụ ở Ba lô.' : 'Đã sẵn sàng quăng vào vùng nước gần nhất.')}</p>
    <label>Dây câu <select value={line?.stackId ?? ''} onChange={(event) => setSelected({ ...selected, line: event.target.value })}>
      {lines.map(({ stackId, sku }) => <option key={stackId} value={stackId}>{LINES[sku as keyof typeof LINES].name}</option>)}
    </select></label>
    <label>Lưỡi câu <select value={hook?.stackId ?? ''} onChange={(event) => setSelected({ ...selected, hook: event.target.value })}>
      {hooks.map(({ stackId, sku }) => <option key={stackId} value={stackId}>{HOOKS[sku as keyof typeof HOOKS].name}</option>)}
    </select></label>
    <label>Mồi <select value={bait?.stackId ?? ''} onChange={(event) => setSelected({ ...selected, bait: event.target.value })}>
      {!baits.some(({ sku }) => sku === 'bait_free_worm') && <option value="">{BAITS.bait_free_worm.name}</option>}
      {baits.map(({ stackId, sku }) => <option key={stackId} value={stackId}>{BAITS[sku as keyof typeof BAITS].name}</option>)}
    </select></label>
    <button className="btn btn--primary" type="button" disabled={!setup || !rod || !line || !hook || busy} onClick={() => void cast()}>Quăng cần</button>
    {setup && <details><summary>Sổ cá</summary><ul>{PROGRESSION_FISH.filter(({ sku }) => setup.journal[sku]).map(({ sku, labelVi }) =>
      <li key={sku}>{labelVi} × {setup.journal[sku]?.count}</li>)}</ul></details>}
  </FishingModalFrame>;
}
