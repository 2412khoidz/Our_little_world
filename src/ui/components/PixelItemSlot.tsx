import type { ReactNode } from 'react';
import { CatalogSkuIcon } from './CatalogSkuIcon';

interface Props {
  label: string;
  sku?: string;
  quantity?: number;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  art?: ReactNode;
}

/** A slot button using the Nuvora inventory skin already shared by gameplay panels. */
export function PixelItemSlot({ label, sku, quantity, pressed, disabled, onClick, art }: Props) {
  return <button type="button" className="nuvora-sl" aria-label={label} title={label}
    aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    {art ?? (sku ? <CatalogSkuIcon sku={sku} size={28} /> : <span aria-hidden="true">+</span>)}
    {quantity !== undefined && quantity > 1 && <b className="nuvora-sl__qty">{quantity}</b>}
  </button>;
}
