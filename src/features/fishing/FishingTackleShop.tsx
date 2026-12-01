import { useEffect, useRef, useState } from 'react';
import { gameEventBus } from '../../game/eventBus';
import { CatalogSkuIcon } from '../../ui/components/CatalogSkuIcon';
import { devLanRequestHeaders } from '../../lib/backend/devLanSessionHeaders';
import { createFishingCastId } from '../../shared/fishing/fishingCastId';
import { findFishingShopItem } from '../../shared/fishing/fishingShop';
import { FISHING_TACKLE_ECONOMY, FISHING_XP, type FishingTackleStatus } from '../../shared/fishing/progression/career';
import '../fishing/fishingTackleShop.css';

async function request(worldId: string, body?: object) {
  const response = await fetch('/api/dev-lan/fishing/tackle?' + new URLSearchParams({ worldId }), {
    headers: devLanRequestHeaders(), method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
  const result = await response.json() as { ok: boolean; data?: FishingTackleStatus; message?: string };
  if (!response.ok || !result.ok || !result.data) throw Error(result.message || 'Chưa tải được đồ câu.');
  return result.data;
}

export default function FishingTackleShop({ worldId, onChanged }: {
  worldId: string;
  onChanged: (coins: number) => void;
}) {
  const [data, setData] = useState<FishingTackleStatus>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; isError?: boolean } | null>(null);
  const attempt = useRef<{ key: string; requestId: string } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    gameEventBus.emit('cmd:fishing-position');
    void request(worldId).then((result) => { if (active) setData(result); })
      .catch((reason: unknown) => { if (active) setStatus({ text: reason instanceof Error ? reason.message : 'Chưa tải được đồ câu.', isError: true }); });
    return () => { active = false; };
  }, [worldId]);

  async function act(body: object) {
    const key = JSON.stringify(body);
    if (attempt.current?.key !== key) attempt.current = { key, requestId: createFishingCastId() };
    setBusy(true);
    setStatus(null);
    gameEventBus.emit('cmd:fishing-position');
    try {
      const updated = await request(worldId, { ...body, requestId: attempt.current?.requestId });
      setData(updated);
      onChanged(updated.coins);
      attempt.current = undefined;
      setStatus({ text: 'Đã cập nhật đồ câu.' });
    } catch (error) { setStatus({ text: error instanceof Error ? error.message : 'Chưa đổi được đồ câu.', isError: true }); }
    finally { setBusy(false); }
  }
  if (!data) return <p role="status">{status?.text || 'Đang tải đồ câu…'}</p>;
  return <section className="fishing-tackle-shop" aria-label="Cửa hàng đồ câu">
    <h3>Đồ câu <small>{data.coins.toLocaleString('vi')} xu</small></h3>
    <p>Cấp {data.level} · {data.xp.toLocaleString('vi')} XP{FISHING_XP[data.level] !== undefined
      ? ' · Cấp sau ở ' + FISHING_XP[data.level]?.toLocaleString('vi') + ' XP' : ' · Cấp tối đa'}</p>
    {status && <p className={status.isError ? 'fishing-tackle-shop__status fishing-tackle-shop__status--error' : 'fishing-tackle-shop__status'} role="status">{status.text}</p>}
    <div className="fishing-tackle-shop__items">{data.items.map((item) => {
      const product = findFishingShopItem(item.sku);
      const title = product?.nameVi ?? item.sku;
      const spec = FISHING_TACKLE_ECONOMY[item.sku];
      return <article key={item.sku} data-testid={'fishing-tackle-' + item.sku}>
        <header><CatalogSkuIcon sku={item.sku} size={24} /><strong>{title}</strong></header>
        {product?.shopNote && <small>{product.shopNote}</small>}
        {item.sku === 'bait_free_worm' && <small>5 con · 1 xu/con · dùng một lần</small>}
        {item.sku === 'bait_lure' && <small>4 lượt/mồi · ít hút cá hiếm</small>}
        {item.owned ? <small>{item.fee !== undefined ? 'Đã mở khóa' : 'Đã sở hữu'}</small> : <small>{item.price.toLocaleString('vi')} xu · Cấp {spec.level}</small>}
        {item.fee !== undefined && <small>{item.fee} xu mỗi lượt{item.sku === 'bait_lure' ? ' · Ít hút cá hiếm' : ''}</small>}
        {item.replacement !== undefined && <small>Thay khi hỏng · {item.replacement} xu</small>}
        {!item.owned && <ul>{item.requirements.filter(({ met }) => !met).map(({ label }) => <li key={label}>{label}</li>)}</ul>}
        {(!item.owned || item.canBuy) && <button className="btn btn--secondary btn--sm" type="button"
          disabled={busy || !item.canBuy} onClick={() => void act({ kind: 'tackle_buy', sku: item.sku })}>
          {item.sku === 'bait_free_worm' || item.sku === 'bait_lure' ? 'Mua mồi' : item.owned ? 'Phục hồi / thay' : item.fee === undefined ? 'Mua' : 'Mở khóa'} · {item.price.toLocaleString('vi')} xu
        </button>}
        {item.service.map((rod) => <div key={rod.stackId}>
          <small>Ô {rod.index + 1} · Độ bền {Math.round(rod.durability * 10) / 10}/{rod.maximum}</small>
          {rod.durability < rod.maximum && <button className="btn btn--secondary btn--sm" type="button"
            disabled={busy || rod.price > data.coins} onClick={() => void act({ kind: 'tackle_repair', index: rod.index, stackId: rod.stackId })}>
            Sửa · {rod.price.toLocaleString('vi')} xu
          </button>}
        </div>)}
      </article>;
    })}</div>
  </section>;
}
