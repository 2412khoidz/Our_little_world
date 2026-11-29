import { useState, type FormEvent } from 'react';
import { GameViewport } from '../home/GameViewport';
import { CALENDAR_SEASONS, SEASON_SHORT_VI, formatCalendarDateVi, type CalendarSeason } from '../../shared/world/worldCalendar';
import { WEATHER_DEFS, type WeatherId } from '../../shared/donor/webfarmville-c420bc2/weatherRules';
import { ADMIN_WEATHER_IDS, DEFAULT_WEATHER_WEIGHTS, type WorldConditions, type WorldRules, type WorldWeatherOverride } from '../../shared/world/worldRules';
import './worldAdmin.css';

interface WorldChoice { id: string; name: string }
interface AdminState {
  rules: WorldRules;
  revision: number;
  conditions: WorldConditions;
  override: WorldWeatherOverride | null;
  history: { version: number; atMs: number; actor: string; restoredFrom?: number }[];
}

const worldPath = (id: string) => '/environment?' + new URLSearchParams({ worldId: id });

class AdminRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function adminRequest<T>(path: string, token?: string, payload?: object): Promise<T> {
  const response = await fetch('/api/world-admin' + path, {
    method: payload ? 'POST' : 'GET',
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(payload && { 'Content-Type': 'application/json' }),
    },
    body: payload && JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!result?.ok) throw new AdminRequestError(response.status, result?.message ?? 'Máy chủ chưa mở bảng điều hành.');
  return result.data;
}

function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = event.currentTarget;
    const fields = new FormData(form);
    form.reset();
    try {
      const { token } = await adminRequest<{ token: string }>('/login', undefined, {
        username: fields.get('username'), password: fields.get('password'),
      });
      onLogin(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể đăng nhập.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="world-admin__card" onSubmit={(event) => void submit(event)}>
      <label>Tài khoản điều hành<input name="username" autoComplete="username" maxLength={100} required /></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
      <button className="btn btn--primary" disabled={busy}>Đăng nhập</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Preview() {
  return (
    <section className="world-admin__preview" aria-label="Xem thử trong tab này">
      <p>Hiệu ứng xem thử chỉ xuất hiện trong tab này.</p>
      <div className="world-admin__stage">
        <GameViewport adminPreview worldId="admin-preview" localUserId="admin-preview" sessionId="admin-preview"
          currentMapId="farm" members={[]} placements={[]} presences={[]} decorateActive={false}
          activeSku={null} selectedPlacementId={null} decoratePreviewRotated={false}
          showJoystick={false} isModalOpen={false} contextualInteractionHud movementConnection={null} toast={null} />
      </div>
    </section>
  );
}

function EnvironmentForm({ state, busy, onSave, onRestore, onExport }: {
  state: AdminState; busy: boolean; onSave: (payload: object) => void; onRestore: (version: number) => void; onExport: () => void;
}) {
  const [rules, setRules] = useState(state.rules);
  const [weather, setWeather] = useState<'keep' | 'natural' | 'override'>('keep');
  const [hour, setHour] = useState('');
  const [season, setSeason] = useState('');
  const [weightSeason, setWeightSeason] = useState<CalendarSeason>(state.conditions.calendar.season);
  const [backup, setBackup] = useState('');
  const [weatherId, setWeatherId] = useState<WeatherId>(state.override?.id ?? 'rain');
  const [intensity, setIntensity] = useState(state.override?.intensity ?? 0.6);
  const [duration, setDuration] = useState(15);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({
      action: 'configure', expectedVersion: state.revision, rules,
      ...(hour && { hour: Number(hour) }), ...(season && { season }),
      weather: weather === 'override' ? { id: weatherId, intensity, durationMinutes: duration } : weather === 'keep' ? 'keep' : null,
    });
  }

  const weights = rules.weatherWeights?.[weightSeason];
  const total = weights ? Object.values(weights).reduce((sum, weight) => sum + weight, 0) : 100;
  return (
    <>
      <p>{formatCalendarDateVi(state.conditions.calendar)} · {state.conditions.weather.nameVi} · bản {state.revision}</p>
      {state.override && <p>Thời tiết đặt tay đến {new Date(state.override.untilMs).toLocaleString('vi-VN')}.</p>}
      <form className="world-admin__card" onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Lịch và đồng hồ</legend>
          <label>Phút thực mỗi ngày<input type="number" min="1" max="1440" step="any"
            value={rules.dayDurationMs / 60_000} onChange={(event) => setRules({ ...rules, dayDurationMs: Math.round(event.target.valueAsNumber * 60_000) })} required /></label>
          <label>Số ngày mỗi mùa<input type="number" min="1" max="112" step="1" value={rules.daysPerSeason}
            onChange={(event) => setRules({ ...rules, daysPerSeason: event.target.valueAsNumber })} required /></label>
          <label>Tốc độ đồng hồ<input type="number" min="0" max="16" step="0.1" value={rules.speed}
            onChange={(event) => setRules({ ...rules, speed: event.target.valueAsNumber })} required /></label>
          <label className="world-admin__check"><input type="checkbox" checked={rules.automaticSeasons}
            onChange={(event) => setRules({ ...rules, automaticSeasons: event.target.checked })} />Tự chuyển mùa</label>
          <label>Đặt giờ (0–23,99)<input type="number" min="0" max="23.99" step="0.01"
            placeholder="Giữ giờ hiện tại" value={hour} onChange={(event) => setHour(event.target.value)} /></label>
          <label>Chuyển sang mùa<select value={season} onChange={(event) => setSeason(event.target.value)}>
            <option value="">Giữ mùa hiện tại</option>
            {CALENDAR_SEASONS.map((key) => <option key={key} value={key}>{SEASON_SHORT_VI[key]}</option>)}
          </select></label>
          <p>Đặt giờ trong ngày hiện tại. Đổi mùa bắt đầu từ ngày 1. Tốc độ 0 dừng lịch và giờ, cây vẫn lớn theo thời gian thực.</p>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Thời tiết</legend>
          <label>Chế độ<select value={weather} onChange={(event) => setWeather(event.target.value as typeof weather)}>
            <option value="keep">Giữ chế độ hiện tại</option>
            <option value="natural">Trở lại tự nhiên</option>
            <option value="override">Đặt tạm thời</option>
          </select></label>
          {weather === 'override' && <>
            <label>Kiểu thời tiết<select value={weatherId} onChange={(event) => setWeatherId(event.target.value as WeatherId)}>
              {ADMIN_WEATHER_IDS.map((id) => <option key={id} value={id}>{WEATHER_DEFS[id].nameVi}</option>)}
            </select></label>
            <label>Cường độ<input type="number" min="0" max="1" step="0.05" value={intensity}
              onChange={(event) => setIntensity(event.target.valueAsNumber)} required /></label>
            <label>Thời hạn (phút thực)<input type="number" min="1" max="10080" value={duration}
              onChange={(event) => setDuration(event.target.valueAsNumber)} required /></label>
          </>}
          <label className="world-admin__check"><input type="checkbox" checked={Boolean(rules.weatherWeights)}
            onChange={(event) => setRules({ ...rules, weatherWeights: event.target.checked ? structuredClone(DEFAULT_WEATHER_WEIGHTS) : null })} />
            Tùy chỉnh xác suất theo mùa</label>
          {rules.weatherWeights && weights && <>
            <label>Mùa cần chỉnh<select value={weightSeason} onChange={(event) => setWeightSeason(event.target.value as CalendarSeason)}>
              {CALENDAR_SEASONS.map((key) => <option key={key} value={key}>{SEASON_SHORT_VI[key]}</option>)}
            </select></label>
            {ADMIN_WEATHER_IDS.map((id) => <label key={id}>{WEATHER_DEFS[id].nameVi} (%)<input type="number" min="0" max="100" step="1"
              value={weights[id]} onChange={(event) => setRules({ ...rules, weatherWeights: {
                ...rules.weatherWeights!, [weightSeason]: { ...weights, [id]: event.target.valueAsNumber },
              } })} required /></label>)}
            <p>Tổng mùa {SEASON_SHORT_VI[weightSeason]} {total}% / 100%</p>
          </>}
        </fieldset>
        <button className="btn btn--primary" disabled={busy}>Áp dụng cho cả hai người chơi</button>
      </form>
      <details className="world-admin__card">
        <summary>Bản sao cấu hình và nhật ký</summary>
        <ul>{state.history.map((entry) => <li key={entry.version}>
          Bản {entry.version} · {new Date(entry.atMs).toLocaleString('vi-VN')} · {entry.actor}
          {entry.restoredFrom !== undefined && ` · phục hồi từ bản ${entry.restoredFrom}`}
        </li>)}</ul>
        <label>Phục hồi bản<select value={backup} onChange={(event) => setBackup(event.target.value)}>
          <option value="">Chọn bản cấu hình</option>
          <option value="0">Mặc định</option>
          {state.history.slice(1).map(({ version }) => <option key={version} value={version}>Bản {version}</option>)}
        </select></label>
        <button className="btn btn--secondary" type="button" disabled={!backup || busy}
          onClick={() => onRestore(Number(backup))}>Phục hồi cấu hình</button>
        <button className="btn btn--secondary" type="button" disabled={busy} onClick={onExport}>Tải bản sao JSON</button>
      </details>
    </>
  );
}

export default function WorldAdminConsole() {
  const [token, setToken] = useState('');
  const [worlds, setWorlds] = useState<WorldChoice[]>([]);
  const [worldId, setWorldId] = useState('');
  const [state, setState] = useState<AdminState | null>(null);
  const [mode, setMode] = useState<'preview' | 'live'>('preview');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function handleError(error: unknown) {
    if (error instanceof AdminRequestError && error.status === 401) setToken('');
    setMessage(error instanceof Error ? error.message : 'Chưa thể hoàn tất thao tác.');
  }

  async function authenticate(nextToken: string) {
    try {
      const choices = await adminRequest<WorldChoice[]>('/worlds', nextToken);
      setToken(nextToken);
      setWorlds(choices);
      setState(null);
      setMode('preview');
      setWorldId(choices[0]?.id ?? '');
      setMessage('');
    } catch (err) { handleError(err); }
  }

  async function load(id: string) {
    setBusy(true);
    setState(null);
    setMessage('');
    try {
      setState(await adminRequest<AdminState>(worldPath(id), token));
    } catch (err) { handleError(err); }
    finally { setBusy(false); }
  }

  async function update(payload: object) {
    setBusy(true);
    setMessage('');
    try {
      setState(await adminRequest<AdminState>(worldPath(worldId), token, payload));
      setMessage('Đã lưu cấu hình thế giới.');
    } catch (err) { handleError(err); }
    finally { setBusy(false); }
  }

  async function exportBackup() {
    try {
      const path = '/environment/backup?' + new URLSearchParams({ worldId });
      const backup = await adminRequest<object>(path, token);
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'olw-world-settings-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (err) { handleError(err); }
  }

  async function signOut() {
    try { await adminRequest('/logout', token, {}); }
    catch (err) { handleError(err); }
    finally { setToken(''); setState(null); }
  }

  return (
    <main className="world-admin">
      <header>
        <h1>Bảng điều hành thế giới</h1>
        <a href="/">Về Our Little World</a>
        {token && <button type="button" className="btn btn--secondary" onClick={() => void signOut()}>Đăng xuất</button>}
      </header>
      {message && <p role="status">{message}</p>}
      {!token ? <Login onLogin={(next) => void authenticate(next)} /> : <>
        <nav aria-label="Chế độ điều hành">
          <button type="button" className="btn btn--secondary" aria-pressed={mode === 'preview'} disabled={busy}
            onClick={() => setMode('preview')}>Xem thử</button>
          <button type="button" className="btn btn--secondary" aria-pressed={mode === 'live'} disabled={busy}
            onClick={() => { setMode('live'); if (worldId) void load(worldId); }}>Điều hành trực tiếp</button>
        </nav>
        {mode === 'preview' ? <Preview /> : <>
          <div className="world-admin__chooser">
            <label>Thế giới<select value={worldId} disabled={busy} onChange={(event) => {
              setWorldId(event.target.value);
              void load(event.target.value);
            }}>
              {worlds.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            <button type="button" className="btn btn--secondary" disabled={!worldId || busy}
              onClick={() => void load(worldId)}>Tải lại</button>
          </div>
          {state ? <EnvironmentForm key={worldId + ':' + state.revision} state={state} busy={busy}
            onSave={(payload) => void update(payload)} onExport={() => void exportBackup()}
            onRestore={(version) => void update({ action: 'restore', version, expectedVersion: state.revision })} />
            : <p>{busy ? 'Đang tải cấu hình…' : worldId ? 'Chưa tải được cấu hình.' : 'Chưa có thế giới để điều hành.'}</p>}
        </>}
      </>}
    </main>
  );
}