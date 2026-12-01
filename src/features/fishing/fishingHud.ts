import { FISHING_V21 } from '../../shared/fishing/progression/career';
import { RODS, type FishingMode } from '../../shared/fishing/progression/catalog';
import { clamp, type FishingEncounter } from '../../shared/fishing/progression/encounter';
import type { FishingState } from '../../shared/fishing/progression/engine';
import { castMeter } from '../../shared/fishing/progression/precision';
import { FISHING_V9 } from '../../shared/fishing/progression/balanceV9';
import { FISH_MANEUVER_RESPONSE, FISH_MANEUVER_WARNING, fishManeuverHold } from '../../shared/fishing/progression/fishManeuver';
import type { GameSfxName } from '../../game/audio/gameAudioManager';

export const modeName: Record<FishingMode, string> = {
  relaxed: 'Thư giãn', precision: 'Chuẩn nhịp', tracking: 'Bám theo cá', tension: 'Ghìm dây', underwater: 'Dẫn lưỡi',
};
const fightLabels = {
  calm: 'Cá bơi chậm', warning: 'Cá sắp giật mạnh', struggle: 'Cá đang vùng', resistance: 'Cá ghì dây',
  dive: 'Cá lặn sâu', exhaustion: 'Cá thấm mệt', recovery: 'Cá hồi sức', final: 'Cá vùng lần cuối',
};
const failures = {
  gear_overload: 'Bộ câu quá tải.', depth_limit: 'Lưỡi câu không tới độ sâu của cá.',
  slack: 'Dây chùng, cá đã tuột.', line_snap: 'Dây câu đã đứt.', hook_failure: 'Lưỡi câu bị hỏng.',
  rod_break: 'Cần câu đã gãy.', early_hook: 'Cá mới rỉa mồi.', missed_bite: 'Bạn lỡ nhịp cá cắn.',
  maneuver_escape: 'Cá vùng thoát sau hai lần hụt nhịp.', spooked: 'Cá hoảng và bơi đi.', lost_tracking: 'Cá giũ được lưỡi câu.', missed_timing: 'Bạn lỡ nhịp kéo.', timeout: 'Lượt câu đã hết giờ.',
};

export interface FishingHud {
  cue: string;
  action: string;
  disabled: boolean;
  meter: { label: string; value: number; low?: number; high?: number } | null;
  progress?: number;
  stamina?: number;
  overload?: number;
  overloadLabel?: string;
}

const maneuverLabels = {
  jump: 'Cá nhảy khỏi mặt nước',
  cover: 'Cá lao vào chỗ nấp',
  dash: 'Cá lao ngang',
  shake: 'Cá lắc đầu giũ lưỡi',
};

export function fishingHud(encounter: FishingEncounter, state: FishingState): FishingHud {
  const move = state.maneuver;
  if (state.phase === 'fight' && move) {
    if (move.elapsed < FISH_MANEUVER_WARNING) {
      const cue = move.kind === 'shake' ? 'Thả rồi giữ theo nhịp' : fishManeuverHold(move) ? 'Chuẩn bị giữ' : 'Chuẩn bị thả';
      return { cue: maneuverLabels[move.kind] + ' · ' + cue, action: 'Sẵn sàng', disabled: false, meter: null };
    }
    const hold = fishManeuverHold(move);
    return { cue: maneuverLabels[move.kind] + (hold ? ' · Giữ ngay' : ' · Thả ngay'),
      action: hold ? 'Giữ nút' : 'Thả tay', disabled: false, meter: null,
      overload: 1 - (move.elapsed - FISH_MANEUVER_WARNING) / FISH_MANEUVER_RESPONSE, overloadLabel: 'Thời gian phản ứng' };
  }
  const counterCue = state.counterCue && state.tick < state.counterCue.until
    ? (state.counterCue.success ? 'Giữ được cá · Kéo tiếp' : 'Cá giật lùi · Lấy lại nhịp') : null;
  switch (state.phase) {
    case 'prepare': return { cue: 'Sẵn sàng', action: 'Quăng câu', disabled: false, meter: null };
    case 'cast': {
      if (encounter.mode !== 'precision') return { cue: 'Đang quăng', action: 'Giật cần', disabled: false, meter: null };
      const target = encounter.depth / RODS[encounter.equipment.rod].range;
      return { cue: 'Canh tầm ném', action: 'Chốt tầm ném', disabled: false,
        meter: { label: 'Tầm ném', value: castMeter(state.phaseTicks), low: clamp(target - .09), high: clamp(target + .09) } };
    }
    case 'waiting': return { cue: state.missedBites ? 'Cá vẫn quanh mồi · Chờ thêm một nhịp' : 'Chờ cá cắn', action: 'Giật cần', disabled: false, meter: null };
    case 'nibble': return { cue: 'Cá rỉa mồi', action: 'Giật cần', disabled: false, meter: null };
    case 'bite': return {
      cue: (state.relaxedReadyAt ?? 0) > state.tick ? 'Cá cắn · Thả tay một nhịp' : 'Cá cắn câu!',
      action: 'Giật cần', disabled: false,
      meter: { label: 'Thời gian giật cần', value: clamp(1 - state.phaseTicks / encounter.biteTicks) } };
    case 'hook': return { cue: state.stageIndex ? 'Đổi nhịp kéo' : 'Cá mắc câu', action: 'Kéo cá', disabled: false, meter: null };
    case 'landed': return { cue: 'Đã đưa cá lên bờ', action: 'Xong', disabled: false, meter: null };
    case 'escaped':
    case 'equipment_failure': return { cue: failures[state.failure ?? 'timeout'], action: 'Xong', disabled: false, meter: null };
    case 'fight': {
      const activity = state.activity;
      if (!activity) return { cue: 'Đang kéo', action: 'Kéo cá', disabled: true, meter: null };
      switch (activity.mode) {
        case 'relaxed': return { cue: 'Đang kéo cá lên', action: 'Đang kéo', disabled: true, meter: null, progress: activity.progress };
        case 'precision': {
          const { bar, result, cooldown } = activity.state;
          return { cue: result === 'perfect' ? 'Chuẩn nhịp!' : result === 'miss' ? 'Lỡ nhịp' : 'Canh nhịp kéo',
            action: 'Kéo đúng nhịp', disabled: cooldown > 0,
            meter: { label: 'Nhịp kéo', value: bar.pointerNorm, low: bar.targetCenter - bar.targetWidth / 2, high: bar.targetCenter + bar.targetWidth / 2 },
            progress: bar.progress };
        }
        case 'tracking': {
          const { fish, center, width, fight, progress, escapeRisk } = activity.state;
          const warning = escapeRisk !== undefined && escapeRisk >= FISHING_V9.warningRisk;
          return { cue: counterCue ?? (warning ? 'Cá sắp tuột · Bám sát cá' : fightLabels[fight.phase]), action: 'Giữ để dịch vùng bắt', disabled: false,
            meter: { label: 'Vị trí cá', value: fish, low: center - width / 2, high: center + width / 2 }, progress,
            ...(warning ? { overload: escapeRisk, overloadLabel: 'Nguy cơ tuột cá' } : {}) };
        }
        case 'side': {
          const q = activity.state;
          const risk = Math.max(q.risk, q.load, q.gripLoss);
          const cue = encounter.version >= FISHING_V21 && q.stamina <= 0 ? 'Cá đã mệt · Thu dây'
            : q.load > .45 ? 'Cần quá yếu · Quá tải!' : q.gripLoss > .65 ? 'Lưỡi câu sắp tuột · Ghìm đúng hướng!'
            : q.risk > .78 ? 'Cá sắp thoát!' : q.stale ? 'Đổi hướng ghìm theo cá!' : q.near ? 'Tránh rong đá!'
            : q.warning ? 'Cá sắp đổi hướng…' : q.dir < 0 ? 'Cá lao trái · Ghìm phải' : 'Cá lao phải · Ghìm trái';
          return { cue, action: 'Ghìm trái / phải', disabled: true, meter: null, progress: q.progress, stamina: q.stamina,
            overload: risk, overloadLabel: q.load > Math.max(q.risk, q.gripLoss) ? 'Quá tải cần' : 'Nguy cơ tuột cá' };
        }
        case 'surge': {
          const q = activity.state;
          const value = clamp(q.tension / 100);
          const cue = q.overload > .65 ? 'Dụng cụ đang quá tải!' : q.shock > .65 ? 'Cá giũ lưỡi · Nhả dây khi vùng!'
            : q.slack > .60 ? 'Dây quá chùng · Thu dây!' : value > .75 ? 'Quá căng! Thả dây'
            : q.surge === 'active' ? 'Cá vùng! Thả dây' : q.surge === 'telegraph' ? 'Cá sắp giật…'
            : q.fatigue >= 1 ? 'Cá đã mệt · Cuốn dây' : 'Cuốn dây';
          return { cue, action: state.controls.action ? 'Đang cuốn · Thả để nhả dây' : 'Giữ để cuốn dây', disabled: false,
            meter: { label: 'Độ căng dây', value }, stamina: 1 - q.fatigue,
            progress: clamp(q.progress / 100), overload: Math.max(q.overload, q.slack, q.shock),
            overloadLabel: q.shock > Math.max(q.overload, q.slack) ? 'Nguy cơ tuột lưỡi'
              : q.overload > q.slack ? 'Quá tải dụng cụ' : 'Dây chùng' };
        }
        case 'tension': {
          const { tension, low, high, fight, zone, progress, stamina, lineLoad, slackRisk } = activity.state;
          const hookWarning = encounter.version >= 9 && slackRisk >= FISHING_V9.warningRisk && zone === 'slack';
          return { cue: counterCue ?? (zone === 'overload' ? 'Quá căng · Thả dây' : zone === 'slack' ? (hookWarning ? 'Cá sắp tuột · Cuốn dây' : 'Dây chùng · Cuốn dây') : fightLabels[fight.phase]),
            action: 'Giữ để cuốn dây', disabled: false, meter: { label: 'Độ căng dây', value: tension, low, high },
            progress, stamina, overload: hookWarning ? slackRisk : lineLoad, ...(hookWarning ? { overloadLabel: 'Nguy cơ tuột cá' } : {}) };
        }
        case 'underwater': {
          const dive = activity.state;
          if (dive.liftWork !== undefined && dive.latched) return {
            cue: dive.hardPull ? 'Kéo từng nhịp ngắn · Dây đang căng' : (dive.strain ?? 0) > .55 ? 'Dừng nâng · Để cá dịu'
              : (dive.liftWork ?? 0) >= 1 ? 'Đưa cá lên mặt nước' : 'Nâng cá từ từ',
            action: 'Rê để nâng cá', disabled: true, meter: null, progress: dive.liftWork,
            overload: Math.max(dive.strain ?? 0, dive.tackleLoad ?? 0), overloadLabel: 'Sức căng khi nâng',
          };
          return { cue: activity.state.latched ? 'Đưa cá lên mặt nước'
          : (activity.state.wariness ?? 0) >= FISHING_V9.warningRisk ? 'Cá cảnh giác · Lia lưỡi chậm lại' : 'Dẫn lưỡi đến cá',
          action: 'Kéo trên mặt nước hoặc dùng phím mũi tên', disabled: true, meter: null, progress: activity.state.capture };
        }
      }
    }
  }
}

export function fishingSound(previous: FishingState, current: FishingState): GameSfxName | 'catch' | null {
  if (current.maneuver && !previous.maneuver) return 'water';
  if (previous.phase === current.phase) {
    if (current.activity?.mode === 'surge' && previous.activity?.mode === 'surge' && current.activity.state.surge === 'active' && previous.activity.state.surge !== 'active') return 'water';
    if (current.activity?.mode === 'tension' && previous.activity?.mode === 'tension') {
      if (current.activity.state.zone === 'overload' && previous.activity.state.zone !== 'overload') return 'fail';
      if (current.activity.state.fight.phase === 'struggle' && previous.activity.state.fight.phase !== 'struggle') return 'water';
    }
    return current.controls.action && !previous.controls.action && current.phase === 'fight' ? 'rod' : null;
  }
  switch (current.phase) {
    case 'cast': return 'rod';
    case 'waiting': return previous.phase === 'cast' ? 'water' : null;
    case 'nibble': return 'get_water';
    case 'bite': return 'ui_select';
    case 'hook': return current.stageIndex ? null : 'rod';
    case 'landed': return 'catch';
    case 'escaped': return 'water';
    case 'equipment_failure': return current.failure === 'rod_break' ? 'tool_swap' : 'fail';
    default: return null;
  }
}
