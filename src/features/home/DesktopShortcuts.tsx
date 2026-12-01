import type { ReactNode } from 'react';
import { Armchair, Compass, Home, Menu, Shirt, Sprout, Trees } from 'lucide-react';
import { isOutdoorMapUnlocked } from '../../shared/maps';
import type { MapId } from '../../shared/types';

const DONOR_WORLD_NAV_IDS: MapId[] = [
  'village',
  'beach',
  'shop',
  'shop_seed',
  'shop_tool',
  'shop_crop_market',
  'shop_town_hall',
  'forest',
  'outdoor',
];

interface DesktopShortcutsProps {
  currentMapId: MapId;
  children?: ReactNode;
  onSelectMap: (mapId: MapId) => void;
  onToggleDecorate: () => void;
  onOpenOutdoorNav?: () => void;
  onOpenAvatar: () => void;
  onOpenMenu: () => void;
}

export function DesktopShortcuts({
  currentMapId,
  children,
  onSelectMap,
  onToggleDecorate,
  onOpenOutdoorNav,
  onOpenAvatar,
  onOpenMenu,
}: DesktopShortcutsProps) {
  const outdoorUnlocked = isOutdoorMapUnlocked();
  return (
    <nav className="desktop-shortcuts" aria-label="Điều hướng nhanh">
      <button
        type="button"
        className={`nav-btn ${currentMapId === 'home' ? 'nav-btn--active' : ''}`}
        data-testid="nav-home"
        aria-label="Nhà"
        title="Nhà"
        onClick={() => onSelectMap('home')}
      >
        <Home size={19} />
      </button>

      <button
        type="button"
        className={`nav-btn ${currentMapId === 'garden' ? 'nav-btn--active' : ''}`}
        data-testid="nav-garden"
        aria-label="Vườn nhà"
        title="Vườn nhà"
        onClick={() => onSelectMap('garden')}
      >
        <Sprout size={19} />
      </button>

      <button
        type="button"
        className={`nav-btn ${currentMapId === 'farm' ? 'nav-btn--active' : ''}`}
        data-testid="nav-farm"
        aria-label="Trang trại"
        title="Trang trại"
        onClick={() => onSelectMap('farm')}
      >
        <Trees size={19} />
      </button>

      {outdoorUnlocked && (
        <button
          type="button"
          className={`nav-btn ${DONOR_WORLD_NAV_IDS.includes(currentMapId) ? 'nav-btn--active' : ''}`}
          data-testid="nav-outdoor"
          aria-label="Khám phá"
          title="Khám phá"
          onClick={() => (onOpenOutdoorNav ? onOpenOutdoorNav() : onSelectMap('village'))}
        >
          <Compass size={19} />
          </button>
      )}

      <button
        type="button"
        className="nav-btn"
        data-testid="nav-decorate"
        aria-label="Trang trí"
        title="Trang trí"
        onClick={onToggleDecorate}
      >
        <Armchair size={19} />
      </button>

      <button
        type="button"
        className="nav-btn"
        data-testid="nav-avatar"
        aria-label="Ngoại hình"
        title="Ngoại hình"
        onClick={onOpenAvatar}
      >
        <Shirt size={19} />
      </button>

      <button
        type="button"
        className="nav-btn"
        data-testid="nav-menu"
        aria-label="Menu"
        title="Menu"
        onClick={onOpenMenu}
      >
        <Menu size={19} />
      </button>
      {children}
    </nav>
  );
}