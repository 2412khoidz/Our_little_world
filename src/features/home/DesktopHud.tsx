import type { ComponentProps } from 'react';
import { Maximize2, Minimize2, UserPlus } from 'lucide-react';
import { useGlobalViewport } from '../../app/viewport/GlobalViewportContext';
import type { ConnectionStatus } from '../../lib/backend/types';
import { getMapDefinition } from '../../shared/maps';
import { selectLatestPresenceByUser } from '../../shared/realtime';
import type { PresencePayload, WorldMember } from '../../shared/types';
import type { WorldClockPresentation } from '../../shared/world/worldClock';
import { DesktopShortcuts } from './DesktopShortcuts';
import { WorldClockHud } from './WorldClockHud';

interface DesktopHudProps extends ComponentProps<typeof DesktopShortcuts> {
  connectionStatus: ConnectionStatus;
  partner: WorldMember | null;
  presences: PresencePayload[];
  localUserId: string;
  clock: WorldClockPresentation | null;
  walletCoins: number | null;
  onOpenInvite: () => void;
}

export function DesktopHud({
  connectionStatus, partner, presences, localUserId, clock, walletCoins, onOpenInvite, ...shortcuts
}: DesktopHudProps) {
  const { canNativeFullscreen, isFullscreenOrExpanded, toggleAppFullscreen } = useGlobalViewport();
  const presence = partner ? selectLatestPresenceByUser(presences, localUserId).get(partner.userId) : undefined;
  const partnerStatus = presence ? `đang ở ${getMapDefinition(presence.mapId).nameVi}` : 'đang nghỉ ngơi';
  const connecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';
  const connectionLabel = connectionStatus === 'connected'
    ? 'Trực tuyến' : connecting ? 'Đang kết nối lại...' : 'Đang mất mạng';
  const fullscreenLabel = isFullscreenOrExpanded ? 'Thoát toàn màn hình' : 'Toàn màn hình';

  return (
    <div className="desktop-hud" data-testid="desktop-hud">
      <div className="desktop-hud__left">
        <div className="desktop-hud__status">
          <span className="desktop-hud__location">{getMapDefinition(shortcuts.currentMapId).nameVi}</span>
          {partner ? (
            <span className="desktop-hud__partner" data-testid="partner-presence-pill" data-online={presence ? '1' : '0'}>
              <span className={presence ? 'status-dot' : 'status-dot status-dot--idle'} aria-hidden />
              {partner.nickname} {partnerStatus}
            </span>
          ) : (
            <button type="button" className="desktop-hud__invite" data-testid="btn-top-invite" onClick={onOpenInvite}>
              <UserPlus size={13} /> Mời người thương
            </button>
          )}
          <span className="desktop-hud__connection" data-testid="connection-pill" title={connectionLabel} role="status">
            <span className={`status-dot${connecting ? ' status-dot--reconnecting' : connectionStatus === 'connected' ? '' : ' status-dot--offline'}`} />
            <span className={connectionStatus === 'connected' ? 'desktop-hud__sr-only' : undefined}>{connectionLabel}</span>
          </span>
        </div>
        <DesktopShortcuts {...shortcuts}>
          {canNativeFullscreen && (
            <button
              type="button"
              className="nav-btn"
              data-testid="btn-global-fullscreen"
              aria-label={fullscreenLabel}
              aria-pressed={isFullscreenOrExpanded}
              title={`${fullscreenLabel} (F11)`}
              onClick={toggleAppFullscreen}
            >
              {isFullscreenOrExpanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          )}
        </DesktopShortcuts>
      </div>
      {clock && <WorldClockHud presentation={clock} walletCoins={walletCoins} />}
    </div>
  );
}
