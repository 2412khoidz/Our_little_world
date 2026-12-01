import { X } from 'lucide-react';

export default function DeveloperToolsModal({ actions, onClose }: {
  actions: Array<{ id: string; label: string; run: () => void }>;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Công cụ phát triển">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">Công cụ phát triển</h2>
          <button type="button" className="btn btn--secondary btn--sm" aria-label="Đóng" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {actions.map(({ id, label, run }) => (
          <button type="button" className="btn btn--secondary" key={id} data-testid={id} onClick={run}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
