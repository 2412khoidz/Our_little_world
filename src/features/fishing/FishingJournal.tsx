import { useEffect, useState } from 'react';
import { PROGRESSION_FISH } from '../../shared/fishing/progression/catalog';
import { loadFishingAtlas } from './fishingAssets';

export type FishingJournalEntries = Record<string, { count: number; firstAtMs: number; maxCm?: number }>;

export function FishingJournal({ entries }: { entries: FishingJournalEntries }) {
  const [open, setOpen] = useState(false);
  const [atlas, setAtlas] = useState<Awaited<ReturnType<typeof loadFishingAtlas>>>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void loadFishingAtlas().then((loaded) => { if (live) setAtlas(loaded); });
    return () => { live = false; };
  }, [open]);

  const discovered = PROGRESSION_FISH.filter(({ sku }) => Object.hasOwn(entries, sku));
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Sổ cá</summary>
    {discovered.length === 0 ? <p>Chưa bắt được cá.</p> : <ul className="fishing-journal">
      {discovered.map(({ sku, labelVi }) => {
        const art = atlas?.manifest.frames[sku]?.frame;
        const size = atlas?.manifest.meta.size;
        const scale = 1.5;
        return <li key={sku}>
          {art && size && atlas && <span aria-hidden className="fishing-journal__icon" style={{
            width: art.w * scale, height: art.h * scale, imageRendering: 'pixelated',
            backgroundImage: 'url(' + atlas.image.src + ')', backgroundSize: size.w * scale + 'px ' + size.h * scale + 'px',
            backgroundPosition: -art.x * scale + 'px ' + -art.y * scale + 'px',
          }} />}
          {labelVi} × {entries[sku]?.count}{entries[sku]?.maxCm ? ' · Kỷ lục ' + entries[sku]?.maxCm + ' cm' : ''}
        </li>;
      })}
    </ul>}
  </details>;
}
