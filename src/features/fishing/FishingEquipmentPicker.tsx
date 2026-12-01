import { PixelItemSlot } from '../../ui/components/PixelItemSlot';
import { describeGear, gearKinds, gearLabels, gearUnavailable, type EquipmentItem, type GearKind } from './fishingEquipment';
import hookArt from './hook-slot.png';
import lineArt from './line-slot.png';
import './fishingEquipmentPicker.css';

function gearArt(kind: GearKind, item?: EquipmentItem) {
  return item && (item.sku === 'line_basic' || item.sku === 'hook_standard')
    ? <img className="fishing-gear__icon" src={kind === 'hook' ? hookArt : lineArt} width={28} height={28} alt="" />
    : undefined;
}

export function FishingEquipmentPicker({ options, selected, open, onOpen, onSelect, busy }: {
  options: Record<GearKind, EquipmentItem[]>;
  selected: Partial<Record<GearKind, EquipmentItem>>;
  open: GearKind | null;
  onOpen: (kind: GearKind | null) => void;
  onSelect: (kind: GearKind, item: EquipmentItem) => void;
  busy: boolean;
}) {
  return <section className="fishing-gear" aria-label="Bộ đồ câu">
    <div className="fishing-gear__slots">
      {gearKinds.map((kind) => {
        const item = selected[kind];
        const label = gearLabels[kind];
        const detail = item && describeGear(item);
        return <div key={kind}>
          <PixelItemSlot label={`${label}: ${detail?.name ?? 'Chưa chọn'}`}
            sku={item?.sku} art={gearArt(kind, item)} pressed={open === kind} disabled={busy}
            quantity={item?.qty} onClick={() => onOpen(open === kind ? null : kind)} />
          <strong>{label}</strong>
          {detail && <small>{[detail.quality, detail.stats, detail.specialty].filter(Boolean).join(' · ')}</small>}
        </div>;
      })}
    </div>
    {open && <div className="fishing-gear__picker" role="group" aria-label={`Chọn ${gearLabels[open].toLowerCase()}`}>
      {options[open].length === 0 && <p>Ba lô chưa có món nào.</p>}
      {options[open].map((item) => {
        const { name, quality, stats, specialty } = describeGear(item);
        const why = gearUnavailable(item, selected.rod);
        return <div className="fishing-gear__choice" key={item.stackId}>
          <PixelItemSlot label={[name, quality, why].filter(Boolean).join(' · ')} sku={item.sku} quantity={item.qty}
            art={gearArt(open, item)} pressed={selected[open]?.stackId === item.stackId}
            disabled={busy || Boolean(why)} onClick={() => onSelect(open, item)} />
          <span><strong>{name}</strong><small>{why ?? [quality, stats, specialty].filter(Boolean).join(' · ')}</small></span>
        </div>;
      })}
    </div>}
  </section>;
}
