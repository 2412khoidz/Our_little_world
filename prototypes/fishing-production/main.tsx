import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles/app.css';
import { DEFAULT_AVATAR_PARTNER_A, DEFAULT_AVATAR_PARTNER_B } from '../../src/shared/avatar';
import { createFishingCastId } from '../../src/shared/fishing/fishingCastId';
import { STARTER_LOADOUT, RODS, type FishingMode } from '../../src/shared/fishing/progression/catalog';
import { FISHING_HZ, FISHING_SIM_VERSION, type FishingEncounter } from '../../src/shared/fishing/progression/encounter';
import { createFishingState, isFishingTerminal, NEUTRAL_CONTROLS, stepFishing } from '../../src/shared/fishing/progression/engine';
import { createFishingScenarioForDev } from '../fishing/scenario';

if (!import.meta.env.DEV) throw new Error('Fishing acceptance fixtures require Vite DEV.');
const FishingProductionView = lazy(async () => {
  const module = await import('../../src/features/fishing/FishingProductionView');
  return { default: module.FishingProductionView };
});

const recipes = {
  relaxed: ['meadow_pond', 'carp_pond', 'Thư giãn'],
  precision: ['meadow_pond', 'koi_pastel', 'Chuẩn nhịp'],
  tracking: ['east_stream', 'fish_pike', 'Bám cá'],
  tension: ['gull_bay', 'fish_golden_koi', 'Ghìm dây'],
  underwater: ['gull_bay', 'fish_puffer', 'Dẫn lưỡi'],
} as const;

export function Session({ encounter, partner, leave }: { encounter: FishingEncounter; partner: boolean; leave: () => void }) {
  const state = useRef(createFishingState());
  const input = useRef(NEUTRAL_CONTROLS);
  const pressed = useRef(false);
  const cancelled = useRef(false);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const readState = () => state.current;
  const release = () => {
    pressed.current = false;
    const activity = state.current.activity;
    input.current = activity?.mode === 'underwater'
      ? { action: false, x: Math.round(activity.state.hook.x * 255), y: Math.round(activity.state.hook.y * 255) }
      : NEUTRAL_CONTROLS;
  };
  useEffect(() => {
    let frame = 0;
    let last: number | null = null;
    let elapsed = 0;
    const update = (now: number) => {
      elapsed = document.hidden ? 0 : elapsed + (last === null ? 0 : Math.min(100, now - last));
      last = now;
      while (elapsed >= 1000 / FISHING_HZ) {
        elapsed -= 1000 / FISHING_HZ;
        if (cancelled.current || isFishingTerminal(state.current) || (state.current.phase === 'prepare' && !pressed.current && !input.current.action)) continue;
        if (pressed.current && state.current.controls.action && !input.current.action) {
          state.current = stepFishing(state.current, encounter, input.current);
          continue;
        }
        state.current = stepFishing(state.current, encounter, { ...input.current, action: input.current.action || pressed.current });
        pressed.current = false;
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [encounter]);
  useEffect(() => {
    const resume = () => {
      state.current = { ...state.current, controls: { ...state.current.controls, action: false } };
      setSyncEpoch((epoch) => epoch + 1);
    };
    window.addEventListener('m3g-acceptance-resume', resume);
    return () => window.removeEventListener('m3g-acceptance-resume', resume);
  }, []);

  return <FishingProductionView encounter={encounter} avatar={partner ? DEFAULT_AVATAR_PARTNER_B : DEFAULT_AVATAR_PARTNER_A}
    facing={partner ? 'left' : 'right'} readState={readState} syncEpoch={syncEpoch}
    onAction={(action) => {
      if (action && !input.current.action) pressed.current = true;
      input.current = { ...input.current, action };
    }}
    onAim={(x, y) => { input.current = { ...input.current, x, y }; }} onRelease={release} onCancel={() => { cancelled.current = true; }} onClose={leave}
  />;
}

export function Acceptance() {
  const [active, setActive] = useState<FishingMode | 'side' | 'two-stage' | null>(null);
  const [partner, setPartner] = useState(false);
  const encounter = useMemo(() => {
    if (!active) return null;
    const mode = active === 'two-stage' ? 'relaxed' : active === 'side' ? 'tracking' : active;
    const [location, sku] = active === 'side' ? ['meadow_pond', 'carp_pond'] as const : recipes[mode];
    const equipment = active === 'tension' ? { ...STARTER_LOADOUT, rod: 'rod_deep' as const, line: 'line_heavy' as const,
      hook: 'hook_large' as const, durability: RODS.rod_deep.maximum } : STARTER_LOADOUT;
    return createFishingScenarioForDev({
      sessionId: createFishingCastId(), worldId: 'local-fixture', anglerId: partner ? 'nang' : 'may',
      seed: 23, location, mode, depth: .30, equipment,
      environment: { weather: 'clear', light: 'dusk', season: 'summer' },
    }, sku, active === 'two-stage' ? ['precision'] : [], active === 'side' ? FISHING_SIM_VERSION : undefined);
  }, [active, partner]);
  return (
    <div style={{ padding: 20 }}>
      {!encounter && <>
        <h1>Nghiệm thu câu cá</h1>
        <label><input type="checkbox" checked={partner} onChange={(event) => setPartner(event.target.checked)} /> Dùng ngoại hình Nắng</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {Object.entries(recipes).map(([id, data]) => <button key={id} type="button" onClick={() => setActive(id as FishingMode)}>{data[2]}</button>)}
          <button type="button" onClick={() => setActive('side')}>Ghìm hướng</button>
          <button type="button" onClick={() => setActive('two-stage')}>Hai chặng</button>
        </div>
      </>}
      <Suspense fallback={<p>Đang tải khung câu cá…</p>}>
        {encounter && <Session encounter={encounter} partner={partner} leave={() => setActive(null)} />}
      </Suspense>
    </div>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Acceptance />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
