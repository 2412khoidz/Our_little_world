import { ART_ATLAS_PATH } from '../../game/art/atlasProfile';
import {
  Backpack,
  BookOpen,
  Cat,
  CircleDot,
  ClipboardCheck,
  Factory,
  Flower2,
  Gamepad2,
  LogOut,
  Mail,
  Settings,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';

interface MenuModalProps {
  worldName: string;
  showJoystick: boolean;
  onOpenSettings: () => void;
  onToggleJoystick: () => void;
  onOpenHudEditor: () => void;
  onOpenInvite: () => void;
  onOpenInventory?: () => void;
  onOpenPet?: () => void;
  onOpenStudy?: () => void;
  onOpenMailbox?: () => void;
  mailboxUnreadCount?: number;
  onOpenBilliards?: () => void;
  onOpenPwaGuide: () => void;
  onOpenDonorWorkshop?: () => void;
  onOpenFlowerOrchard?: () => void;
  onOpenLivestock?: () => void;
  onOpenOrderBoard?: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function MenuModal({
  worldName,
  showJoystick,
  onOpenSettings,
  onToggleJoystick,
  onOpenHudEditor,
  onOpenInvite,
  onOpenInventory,
  onOpenPet,
  onOpenStudy,
  onOpenMailbox,
  mailboxUnreadCount = 0,
  onOpenBilliards,
  onOpenPwaGuide,
  onOpenDonorWorkshop,
  onOpenFlowerOrchard,
  onOpenLivestock,
  onOpenOrderBoard,
  onSignOut,
  onClose,
}: MenuModalProps) {

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Menu chính">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">{worldName}</h2>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={16} />
          </button>
        </div>

        <button
          type="button"
          className="btn btn--secondary"
          data-testid="menu-invite"
          onClick={() => {
            onClose();
            onOpenInvite();
          }}
        >
          <UserPlus size={17} /> Ghép cặp &amp; Mã mời
        </button>

        {onOpenInventory && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-inventory"
            onClick={() => {
              onClose();
              onOpenInventory();
            }}
          >
            <Backpack size={17} /> Túi đồ &amp; Hạt mèo (0₫)
          </button>
        )}

        {onOpenPet && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-pet"
            onClick={() => {
              onClose();
              onOpenPet();
            }}
          >
            <Cat size={17} /> Bé mèo cam
          </button>
        )}

        {onOpenStudy && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-study"
            onClick={() => {
              onClose();
              onOpenStudy();
            }}
          >
            <BookOpen size={17} /> Phòng học yên tĩnh (Pomodoro)
          </button>
        )}

        {onOpenMailbox && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-mailbox"
            onClick={() => {
              onClose();
              onOpenMailbox();
            }}
          >
            <Mail size={17} /> Hộp thư &amp; Quà{mailboxUnreadCount > 0 ? ` (${mailboxUnreadCount} mới)` : ''}
          </button>
        )}

        {onOpenBilliards && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-billiards"
            onClick={() => {
              onClose();
              onOpenBilliards();
            }}
          >
            <CircleDot size={17} /> Bi-a 8 &amp; 9 bi
          </button>
        )}

        {onOpenFlowerOrchard && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-flower-orchard"
            onClick={() => {
              onClose();
              onOpenFlowerOrchard();
            }}
          >
            <Flower2 size={17} /> Hoa lai &amp; Vườn cây ăn quả
          </button>
        )}

        {onOpenLivestock && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-livestock"
            onClick={() => {
              onClose();
              onOpenLivestock();
            }}
          >
            <Cat size={17} /> Chuồng vật nuôi chung
          </button>
        )}

        {onOpenDonorWorkshop && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-workshops"
            onClick={() => {
              onClose();
              onOpenDonorWorkshop();
            }}
          >
            <Factory size={17} /> Xưởng chế biến 8 nghề
          </button>
        )}

        {onOpenOrderBoard && (
          <button
            type="button"
            className="btn btn--secondary"
            data-testid="menu-order-board"
            onClick={() => {
              onClose();
              onOpenOrderBoard();
            }}
          >
            <ClipboardCheck size={17} /> Bảng Đơn Hàng Làng
          </button>
        )}

        <button type="button" className="btn btn--secondary" data-testid="menu-settings" onClick={onOpenSettings}>
          <Settings size={16} /> Cài đặt
        </button>
        <button type="button" className="btn btn--secondary" onClick={onOpenHudEditor}>Tùy chỉnh điều khiển</button>
        <button type="button" className="btn btn--secondary" onClick={onToggleJoystick}>
          <Gamepad2 size={17} />
          {showJoystick ? 'Ẩn cần điều khiển trên màn hình' : 'Hiện cần điều khiển trên màn hình'}
        </button>

        <button
          type="button"
          className="btn btn--secondary"
          data-testid="menu-pwa-guide"
          onClick={() => {
            onClose();
            onOpenPwaGuide();
          }}
        >
          <Smartphone size={17} /> Thêm lên màn hình chính (iPhone)
        </button>


        <a className="btn btn--secondary btn--sm" href={ART_ATLAS_PATH + '/CREDITS.md'} target="_blank" rel="noopener">
          Nguồn hình ảnh
        </a>
        <button type="button" className="btn btn--danger" onClick={onSignOut}>
          <LogOut size={17} /> Đăng xuất
        </button>
      </div>
    </div>
  );
}
