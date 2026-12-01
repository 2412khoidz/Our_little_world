import { useRef, useState, type PointerEvent } from 'react';
import { ArrowLeftRight, Backpack, Footprints, Hand, Heart, MousePointer2, X } from 'lucide-react';
import {
  defaultMobileHud, MOBILE_HUD_CONTROLS, MOBILE_HUD_IDS, resolveHudBoxes,
  type HudControl, type HudOrientation, type MobileHudControlId, type MobileHudSettings,
} from '../../../shared/viewport/mobileHudLayout';
import type { JoystickMode } from '../../../shared/viewport/viewportPolicy';

export function MobileHudEditor({ settings, orientation, joystickMode, onSave, onClose }: {
  settings: MobileHudSettings;
  orientation: HudOrientation;
  joystickMode: JoystickMode;
  onSave: (settings: MobileHudSettings) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [view, setView] = useState(orientation);
  const [selected, setSelected] = useState<MobileHudControlId>('joystick');
  const drag = useRef<{ pointer: number; id: MobileHudControlId; x: number; y: number; left: number; top: number } | null>(null);
  const layout = draft[view] ?? { ...defaultMobileHud(view), mode: joystickMode };
  const width = view === 'portrait' ? 360 : 760;
  const height = view === 'portrait' ? 680 : 270;
  const boxes = resolveHudBoxes(layout, width, height, view === 'landscape');
  const control = layout.controls[selected];
  const change = (id: MobileHudControlId, patch: Partial<HudControl>) =>
    setDraft((current) => {
      const active = current[view] ?? { ...defaultMobileHud(view), mode: joystickMode };
      return { ...current, [view]: { ...active, controls: {
        ...active.controls, [id]: { ...active.controls[id], ...patch },
      } } };
    });
  const replace = (next: MobileHudSettings[HudOrientation]) => setDraft((current) => ({ ...current, [view]: next }));
  const endDrag = (event: PointerEvent) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };

  return (
    <div className="modal-backdrop olw-hud-editor" role="dialog" aria-modal="true"
      aria-labelledby="olw-hud-editor-title" data-testid="mobile-hud-editor"
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="olw-game-window olw-hud-editor__panel">
        <header>
          <h2 id="olw-hud-editor-title">Tùy chỉnh điều khiển</h2>
          <button className="olw-m-icon-btn" type="button" aria-label="Hủy chỉnh sửa" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="olw-hud-editor__choices">
          <button type="button" aria-pressed={view === 'portrait'} onClick={() => setView('portrait')}>Màn hình dọc</button>
          <button type="button" aria-pressed={view === 'landscape'} onClick={() => setView('landscape')}>Màn hình ngang</button>
          <button type="button" onClick={() => replace({ ...defaultMobileHud(view, true), mode: layout.mode, deadzone: layout.deadzone })}>Thuận tay trái</button>
          <button type="button" onClick={() => replace({ ...defaultMobileHud(view), mode: layout.mode, deadzone: layout.deadzone })}>Thuận tay phải</button>
        </div>
        <div className="olw-hud-editor__body">
          <div className="olw-hud-editor__preview" aria-label="Xem trước bố cục"
            style={{ aspectRatio: width / height, maxWidth: view === 'portrait' ? 236 : undefined }}>
            {MOBILE_HUD_IDS.map((id) => {
              const box = boxes[id];
              return (
                <button type="button" key={id} aria-label={MOBILE_HUD_CONTROLS[id]} aria-pressed={selected === id}
                  data-testid={`hud-preview-${id}`} data-preview-control={id}
                  data-preview-mode={id === 'joystick' ? layout.mode : undefined}
                  style={{ left: `${100 * box.x / width}%`, top: `${100 * box.y / height}%`,
                    width: `${100 * box.width / width}%`, height: `${100 * box.height / height}%`,
                    opacity: layout.controls[id].opacity }}
                  onClick={() => setSelected(id)}
                  onPointerDown={(event) => {
                    if (drag.current || event.button !== 0) return;
                    setSelected(id);
                    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic pointer. */ }
                    drag.current = { pointer: event.pointerId, id, x: event.clientX, y: event.clientY, left: box.x, top: box.y };
                  }}
                  onPointerMove={(event) => {
                    const start = drag.current;
                    if (!start || start.pointer !== event.pointerId) return;
                    const field = event.currentTarget.parentElement!.getBoundingClientRect();
                    const x = start.left + (event.clientX - start.x) * width / field.width;
                    const y = start.top + (event.clientY - start.y) * height / field.height;
                    change(start.id, {
                      x: Math.max(0, Math.min(1, x / Math.max(1, width - box.width))),
                      y: Math.max(0, Math.min(1, y / Math.max(1, height - box.height))),
                    });
                  }}
                  onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
                  {id === 'joystick' ? <span className="olw-hud-editor__stick" /> :
                    id === 'hotbar' ? Array.from({ length: view === 'portrait' ? 4 : 8 }, (_, slot) => <i key={slot} />) :
                      id === 'recall' ? <img src="/assets/ui/hybrid/emotes/cat_happy.png" alt="" /> :
                      id === 'trade' ? <ArrowLeftRight /> : id === 'social' ? <Heart /> :
                        id === 'backpack' ? <Backpack /> : id === 'quickExit' ? <X /> :
                          id === 'sprint' ? <Footprints /> :
                            id === 'primary' ? <Hand /> : <MousePointer2 />}
                </button>
              );
            })}
          </div>
          <div className="olw-hud-editor__options">
            <label>Nút điều khiển
              <select value={selected} onChange={(event) => setSelected(event.target.value as MobileHudControlId)}>
                {MOBILE_HUD_IDS.map((id) => <option key={id} value={id}>{MOBILE_HUD_CONTROLS[id]}</option>)}
              </select>
            </label>
            <label>Kích thước · {Math.round(control.size * 100)}%
              <input type="range" min="0.85" max="1.45" step="0.05" value={control.size}
                onChange={(event) => change(selected, { size: event.target.valueAsNumber })} />
            </label>
            <label>Độ đậm · {Math.round(control.opacity * 100)}%
              <input type="range" min="0.35" max="1" step="0.05" value={control.opacity}
                onChange={(event) => change(selected, { opacity: event.target.valueAsNumber })} />
            </label>
            {selected === 'joystick' && <>
              <label>Kiểu cần điều khiển
                <select value={layout.mode} onChange={(event) => replace({ ...layout, mode: event.target.value as JoystickMode })}>
                  <option value="fixed">Cố định</option><option value="floating">Nổi theo ngón tay</option>
                </select>
              </label>
              <label>Vùng chết · {Math.round(layout.deadzone * 100)}%
                <input type="range" min="0" max="0.45" step="0.01" value={layout.deadzone}
                  onChange={(event) => replace({ ...layout, deadzone: event.target.valueAsNumber })} />
              </label>
            </>}
          </div>
        </div>
        <footer>
          <button className="btn btn--secondary" type="button" onClick={() => replace(defaultMobileHud(view))}>Mặc định</button>
          <button className="btn btn--secondary" type="button" onClick={onClose}>Hủy</button>
          <button className="btn btn--primary" type="button" onClick={() => onSave(draft)}>Lưu</button>
        </footer>
      </div>
    </div>
  );
}
