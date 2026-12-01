import { useCallback, useEffect, useRef, useState } from 'react';
import { devLanRequestHeaders } from '../../lib/backend/devLanSessionHeaders';
import { gameEventBus } from '../../game/eventBus';
import { createFishingCastId } from '../../shared/fishing/fishingCastId';
import { BAITS, FISHING_LOCATIONS, PROGRESSION_FISH, type FishingLocation } from '../../shared/fishing/progression/catalog';
import { fishingTackleEligible, type FishingTackle } from '../../shared/fishing/progression/balanceV9';
import { FISHING_SITE_LEVEL, fishingBaitFee } from '../../shared/fishing/progression/career';
import { FISHING_DT, FISHING_SIM_VERSION } from '../../shared/fishing/progression/encounter';
import { isFishingTerminal, stepFishing } from '../../shared/fishing/progression/engine';
import { fishingInputChange, type FishingInputChange } from '../../shared/fishing/progression/replay';
import type { AvatarConfig } from '../../shared/types';
import type { Facing8 } from '../../shared/movement/facing8';
import type { WorldFishingSnapshot } from '../../server/fishing/worldFishingService';
import { FishingModalFrame } from '../donor/FishingModalFrame';
import { FishingProductionView } from './FishingProductionView';
import { FishingJournal, type FishingJournalEntries } from './FishingJournal';

import { FishingEquipmentPicker } from './FishingEquipmentPicker';
import { chooseFishingRod, chooseGear, gearOptions,
  type EquipmentItem, type FishingSlot as Slot, type GearKind } from './fishingEquipment';
type Setup = { session: WorldFishingSnapshot | null; equipment: EquipmentItem[]; journal: FishingJournalEntries;
  career?: { xp: number; level: number; coins: number; bait: (keyof typeof BAITS)[] } };
type Props = {
  worldId: string; spot: FishingLocation; avatar: AvatarConfig; facing: Facing8;
  onWalletChanged: (coins: number) => void;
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
  const { worldId, avatar, facing, onInventoryRefresh, onWalletChanged, onClose } = props;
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
    let wasConnected = true;
    let live = true;
    const tick = (now: number) => {
      const dt = now - previous;
      previous = now;
      const connected = navigator.onLine;
      if (connected !== wasConnected) {
        wasConnected = connected;
        if (!connected) {
          pressed.current = false;
          controls.current = { ...state.current.controls, action: false };
        }
        if (live && !receipt.current) setNotice(connected ? '' : 'Mất kết nối · Lượt câu đang tạm dừng.');
      }
      if (connected && !document.hidden && !paused.current && !receipt.current && !isFishingTerminal(state.current) && unacked.current.length < 96) {
        elapsed += Math.min(dt / 1000, .10);
        while (elapsed >= FISHING_DT && !isFishingTerminal(state.current) && unacked.current.length < 96) {
          const next = { ...controls.current, action: controls.current.action || (pressed.current && !state.current.controls.action) };
          if (next.action) pressed.current = false;
          const change = fishingInputChange(state.current.tick + 1, state.current.controls, next);
          if (change) unacked.current.push(change);
          const previousMode = state.current.activity?.mode;
          state.current = stepFishing(state.current, encounter, next);
          if (previousMode === 'underwater' && state.current.activity?.mode !== 'underwater') {
            controls.current = { ...controls.current, x: 128, y: 23 };
          }
          if (!isFishingTerminal(state.current)) displayed.current = state.current;
          elapsed -= FISHING_DT;
        }
      } else elapsed = 0;
      if (connected && !document.hidden && !paused.current && !receipt.current && !activeRequest.current && state.current.tick > ack.current && now >= sendAt.current) {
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
            if (reply.walletCoins !== undefined) onWalletChanged(reply.walletCoins);
            if (reply.receipt.reason === 'finished') {
              displayed.current = reply.state;
              if (live && reply.receipt.outcome.fishSku) {
                setNotice('Đã cất cá. Mang đến chợ hoặc thùng hàng để bán lấy xu.');
              } else if (live && reply.receipt.outcome.baitUnits) {
                setNotice('Đã dùng 1 ' + BAITS[encounter.equipment.bait].name.toLocaleLowerCase('vi') + '.');
              } else if (live && reply.receipt.outcome.baitWear) setNotice('Mồi giả đã hao 1 lượt.');
            } else if (live) setNotice('Lượt câu đã hết hạn.');
            void onInventoryRefresh(worldId);
          } else if (live && navigator.onLine) setNotice('');
        }).catch(() => { if (live && navigator.onLine) setNotice('Đang thử gửi lại lượt câu…'); })
          .finally(() => { activeRequest.current = null; });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [encounter, worldId, onInventoryRefresh, onWalletChanged]);

  const release = () => {
    pressed.current = false;
    controls.current.action = false;
    if (state.current.activity?.mode === 'side') controls.current = { ...controls.current, x: 128, y: 23 };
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
      const result = await fishingRequest<WorldFishingSnapshot>(worldId, { kind: 'cancel', sessionId: encounter.sessionId });
      if (result.walletCoins !== undefined) onWalletChanged(result.walletCoins);
      await onInventoryRefresh(worldId);
    })().catch(() => { /* The encounter remains resumable until its lease expires. */ });
  }, [encounter.sessionId, worldId, onInventoryRefresh, onWalletChanged]);
  useEffect(() => gameEventBus.on('cmd:fishing-close', () => {
    cancel();
    void closeOperation.current?.finally(onClose);
  }), [cancel, onClose]);

  return <FishingProductionView encounter={encounter} avatar={avatar} facing={facing} readState={() => displayed.current}
    statusMessage={notice || (initial.baitFee ? `Đã trừ ${initial.baitFee} xu tiền mồi · Còn ${initial.walletCoins} xu` : '')} onAction={(held) => { if (held && !controls.current.action) pressed.current = true; controls.current.action = held; }}
    onAim={(x, y) => {
      const mode = state.current.activity?.mode;
      if (mode === 'underwater' || mode === 'side') controls.current = { ...controls.current, x, y: mode === 'side' ? 23 : y };
    }} onRelease={release} onCancel={cancel} onClose={() => { void (closeOperation.current ?? Promise.resolve()).finally(onClose); }} />;
}

export default function DevLanFishingModal(props: Props) {
  const { worldId, spot, onClose } = props;
  const [setup, setSetup] = useState<Setup | null>(null);
  const [session, setSession] = useState<WorldFishingSnapshot | null>(null);
  const [message, setMessage] = useState('Đang lấy đồ câu…');
  const [busy, setBusy] = useState(false);
  const [castFar, setCastFar] = useState(false);
  const [selected, setSelected] = useState<Partial<Record<GearKind, string>>>({});
  const [open, setOpen] = useState<GearKind | null>(null);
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
  const licensed = setup?.career?.bait ?? [];
  const paidBait = licensed.map((sku): EquipmentItem => ({
    index: -1, stackId: 'bait-license-' + sku, sku, quality: 'normal', qty: 1, reserved: false, protected: false,
  }));
  const equipment = [...(setup?.equipment ?? []), ...paidBait];
  const options = {
    rod: gearOptions('rod', equipment), line: gearOptions('line', equipment),
    hook: gearOptions('hook', equipment), bait: gearOptions('bait', equipment),
  };
  const rod = chooseFishingRod(options.rod, options.line, selected.rod);
  const line = chooseGear(options.line, selected.line, rod);
  const hook = chooseGear(options.hook, selected.hook);
  const baitChoices = options.bait.filter((item) => item.index >= 0 || fishingBaitFee(item.sku as keyof typeof BAITS) <= (setup?.career?.coins ?? 0));
  const bait = chooseGear(baitChoices, selected.bait);
  const levelLocked = setup?.career && setup.career.level < FISHING_SITE_LEVEL[spot];
  const baitSpec = bait && BAITS[bait.sku as keyof typeof BAITS];
  const eligibleSpecial = rod && line && hook && bait ? PROGRESSION_FISH.filter((fish) =>
    fish.rarity !== 'common' && fish.rarity !== 'uncommon' && fish.habitat.includes(spot)
    && fishingTackleEligible(fish, { rod: rod.sku as FishingTackle['rod'], line: line.sku as FishingTackle['line'],
      hook: hook.sku as FishingTackle['hook'], bait: bait.sku as FishingTackle['bait'] }, FISHING_SIM_VERSION)) : null;
  const slot = ({ index, stackId }: Slot): Slot => ({ index, stackId });

  async function cast() {
    if (!rod || !line || !hook || !bait || busy || levelLocked) return;
    setBusy(true);
    gameEventBus.emit('cmd:fishing-position');
    try {
      const gear = { rod: slot(rod), line: slot(line), hook: slot(hook), ...(bait.index >= 0 ? { bait: slot(bait) } : {}) };
      const licensedBait = bait.index < 0 ? bait.sku : undefined;
      const signature = JSON.stringify({ gear, castFar, licensedBait });
      if (castAttempt.current?.signature !== signature) castAttempt.current = { signature, id: createFishingCastId() };
      const result = await fishingRequest<WorldFishingSnapshot>(worldId, { kind: 'cast', castId: castAttempt.current.id, location: spot, depth: castFar ? 1 : 0, gear, licensedBait });
      if (result.walletCoins !== undefined) props.onWalletChanged(result.walletCoins);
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
    <p role="status">{message || (!rod ? 'Chưa có cần dùng được trong Ba lô. Lấy cần ở tủ kho hoặc nhận bộ cơ bản tại nhà.'
      : !line || !hook ? 'Cần dây tương thích và lưỡi câu trong Ba lô.'
      : !bait ? 'Chưa có mồi dùng được. Nhận mồi khởi đầu ở nhà hoặc mua tại Quầy dụng cụ.'
      : levelLocked ? 'Điểm câu mở ở cấp nghề ' + FISHING_SITE_LEVEL[spot] + '.'
      : 'Đã sẵn sàng quăng vào vùng nước trong tầm cần.')}</p>
    {setup?.career && <small>Cấp nghề {setup.career.level} · {setup.career.xp} XP · {setup.career.coins} xu</small>}
    {setup && <FishingEquipmentPicker options={{ ...options, bait: baitChoices }} selected={{ rod, line, hook, bait }}
      open={open} onOpen={setOpen} busy={busy}
      onSelect={(kind, item) => { setSelected((current) => ({ ...current, [kind]: item.stackId })); setOpen(null); }} />}
    {spot === 'meadow_pond' && <small className="fishing-setup-note">Ao yên, thường gặp cá chép và dễ gặp lượt Thư giãn.</small>}
    {spot === 'east_stream' && <small className="fishing-setup-note">Suối chảy, dễ gặp cá hồi suối và các lượt cần ghìm hoặc bám cá.</small>}
    {eligibleSpecial && <small className="fishing-setup-note">{eligibleSpecial.length
      ? 'Đồ câu mở cơ hội gặp: ' + eligibleSpecial.map(({ labelVi }) => labelVi).join(', ') + '.'
      : 'Bộ này phù hợp với cá thường và ít gặp tại đây.'}</small>}
    {bait && bait.index < 0 && <small className="fishing-setup-note">{baitSpec?.name} · Trừ {fishingBaitFee(bait.sku as keyof typeof BAITS)} xu khi quăng</small>}
    {baitSpec && bait && bait.index >= 0 && bait.sku !== 'bait_lure' && <small className="fishing-setup-note">
      {baitSpec.name + ': còn ' + bait?.qty + ' · trừ 1 khi lượt kết thúc.'}
    </small>}
    {setup && <button className="btn btn--secondary btn--sm" type="button" aria-pressed={castFar}
      disabled={busy} onClick={() => setCastFar(!castFar)}>{castFar ? 'Tầm ném: xa bờ' : 'Tầm ném: gần bờ'}</button>}
    {setup && <small className="fishing-setup-note">{castFar
      ? 'Nhắm vùng nước xa nhất cần với tới. Cá ưa nước sâu có cơ hội cao hơn nếu hợp đồ câu.'
      : 'Nhắm vùng nước gần bờ. Độ sâu thay đổi cơ hội từng loài.'}</small>}
    <button className="btn btn--primary" type="button" disabled={!setup || !rod || !line || !hook || !bait || busy || Boolean(levelLocked)} onClick={() => void cast()}>Quăng cần</button>
    {setup && <FishingJournal entries={setup.journal} />}
  </FishingModalFrame>;
}
