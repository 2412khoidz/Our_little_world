import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { gameAudio, type GameAudioSettings } from '../../game/audio/gameAudioManager';
import {
  DESKTOP_HUD_SCALES, normalizeDesktopHud, type DesktopHudPreferences,
} from '../../shared/viewport/desktopHud';

const AUDIO_LEVELS = [
  ['masterVolume', 'Âm lượng tổng'],
  ['musicVolume', 'Nhạc nền'],
  ['sfxVolume', 'Hiệu ứng'],
] as const;

export function DesktopSettingsModal({ preferences, onChange, onClose }: {
  preferences: DesktopHudPreferences;
  onChange: (settings: DesktopHudPreferences) => void;
  onClose: () => void;
}) {
  const [audio, setAudio] = useState<GameAudioSettings>(() => gameAudio.getSettings());
  useEffect(() => gameAudio.subscribe(setAudio), []);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cài đặt">
      <div className="modal-panel desktop-settings" data-testid="desktop-settings">
        <div className="modal-header">
          <h2 className="modal-title">Cài đặt</h2>
          <button type="button" className="btn btn--secondary btn--sm" aria-label="Quay lại menu" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <fieldset>
          <legend>Giao diện máy tính</legend>
          <label>
            Kích thước HUD
            <select value={preferences.scale} onChange={(e) => onChange(normalizeDesktopHud({
              ...preferences, scale: Number(e.target.value),
            }))}>
              {DESKTOP_HUD_SCALES.map((scale) => <option key={scale} value={scale}>{Math.round(scale * 100)}%</option>)}
            </select>
          </label>
          <label>
            Vị trí thanh vật phẩm
            <select value={preferences.hotbar} onChange={(e) => onChange(normalizeDesktopHud({
              ...preferences, hotbar: e.target.value as DesktopHudPreferences['hotbar'],
            }))}>
              <option value="auto">Tự động</option>
              <option value="top">Cố định ở trên</option>
              <option value="bottom">Cố định ở dưới</option>
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>Âm thanh</legend>
          <label>
            Tắt tiếng
            <input type="checkbox" checked={audio.muted} onChange={(e) => {
              void gameAudio.unlock();
              gameAudio.setSettings({ muted: e.target.checked });
            }} />
          </label>
          {AUDIO_LEVELS.map(([key, label]) => (
            <label key={key}>
              {label} ({Math.round(audio[key] * 100)}%)
              <input type="range" min={0} max={100} value={Math.round(audio[key] * 100)} onChange={(e) => {
                void gameAudio.unlock();
                gameAudio.setSettings({
                  [key]: Number(e.target.value) / 100,
                  ...(key === 'masterVolume' ? { muted: false } : {}),
                });
                if (key === 'sfxVolume') gameAudio.playSfx('ui_select', { volumeScale: 0.8 });
              }} />
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
