import { storage } from '@/utils/storage';
import type { GameProgress } from '@/store/game';

/**
 * 大厅进度快照：仅用于 getAllProgress 失败（弱网/离线）时回填 store，
 * 避免大厅里所有卡片都显示 0 星 / 第 1 关。
 *
 * key 刻意不叫 game_progress_* —— 那个前缀是 useGameProgress 的「单游戏离线待同步缓存」，
 * 语义不同；混用会让以后枚举/清理离线缓存时误判。
 */
export const HALL_PROGRESS_SNAPSHOT_KEY = 'hall_progress_snapshot';

export function saveHallProgressSnapshot(list: GameProgress[]): void {
  try {
    storage.setItem(HALL_PROGRESS_SNAPSHOT_KEY, JSON.stringify(list));
  } catch {
    // localStorage 不可用 / 序列化失败时放弃，绝不影响首页
  }
}

/** 读回时做结构校验：脏数据宁可当作没有快照，也不要把大厅卡片搞崩 */
export function readHallProgressSnapshot(): GameProgress[] | null {
  try {
    const raw = storage.getItem(HALL_PROGRESS_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const valid = parsed.filter(
      (p): p is GameProgress =>
        !!p && typeof p === 'object' && typeof (p as GameProgress).gameId === 'string'
    );
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}
