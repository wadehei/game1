import { api } from '../utils/request';
import { useGameStore } from '../store/game';
import type { AchievementMeta } from '@/utils/achievementBus';

export interface GameProgress {
  gameId: string;
  currentLevel: number;
  highScore: number;
  stars: number;
  achievements: string[];
  /** 每关星级映射，如 { "3": 2, "4": 3 } */
  levelStars?: Record<string, number>;
}

export interface DailyTaskInfo {
  completedGames: number;
  playedGames?: string[];
  taskGoal: number;
  rewardStars: number;
  claimed: boolean;
}

// 获取所有游戏进度
export const getAllProgress = async (): Promise<GameProgress[]> => {
  const gameStore = useGameStore();
  const result = await api.get<GameProgress[]>('/game/progress');
  gameStore.setProgress(result);
  return result;
};

// 获取单个游戏进度
export const getGameProgress = async (gameId: string): Promise<GameProgress> => {
  // 弱网下 2.5s 拿不到就交给 useGameProgress 的本地缓存兜底；
  // 只覆盖本请求，不改全局 10s 超时，其它接口不受影响
  const result = await api.get<GameProgress>(`/game/progress/${gameId}`, undefined, {
    timeout: 2500,
  });
  return result;
};

// 更新游戏进度
export const updateGameProgress = async (
  gameId: string,
  data: { level: number; score?: number; stars?: number; achievements?: string[] }
): Promise<
  GameProgress & { totalStars: number; level: number; newAchievements?: AchievementMeta[] }
> => {
  const gameStore = useGameStore();
  const result = await api.post<
    GameProgress & { totalStars: number; level: number; newAchievements?: AchievementMeta[] }
  >(`/game/progress/${gameId}`, data);
  gameStore.updateProgress(gameId, result);
  return result;
};

// 获取排行榜
export const getLeaderboard = async (gameId: string, limit = 50) => {
  return api.get<
    Array<{
      rank: number;
      userId: number;
      nickname: string;
      avatar: string;
      highScore: number;
      level: number;
    }>
  >(`/game/leaderboard/${gameId}`, { limit });
};

export interface StarsLeaderboardRow {
  rank: number;
  userId: number;
  nickname: string;
  avatar: string;
  totalStars: number;
  level: number;
}

/** 家庭总星榜：家庭成员按累计星星排序 */
export const getStarsLeaderboard = async (limit = 20): Promise<StarsLeaderboardRow[]> => {
  return api.get<StarsLeaderboardRow[]>('/game/leaderboard/stars', { limit });
};

export interface ChipsLeaderboardRow {
  rank: number;
  userId: number;
  nickname: string;
  avatar: string;
  battleChips: number;
  level: number;
}

/** 家庭积分榜：家庭成员按对战永久积分排序（21点/三张牌/斗地主） */
export const getChipsLeaderboard = async (limit = 20): Promise<ChipsLeaderboardRow[]> => {
  return api.get<ChipsLeaderboardRow[]>('/game/leaderboard/chips', { limit });
};

// 获取今日任务进度
// timeoutMs 可选：首页弱网下每日任务不应拖住首屏（2.5s 内没到就按默认任务显示）；
// 其它调用方不传，保持默认 10s。与 api/user.ts 的 getUserInfo(timeoutMs?) 写法一致。
export const getDailyTask = async (timeoutMs?: number): Promise<DailyTaskInfo> => {
  return timeoutMs
    ? api.get<DailyTaskInfo>('/game/daily-task', undefined, { timeout: timeoutMs })
    : api.get<DailyTaskInfo>('/game/daily-task');
};

// 记一局游玩（失败结算时上报，胜局随保存进度自动计入）
export const recordPlay = (gameId: string): void => {
  api.post(`/user/play/${gameId}`).catch(() => {
    // 离线时丢弃（生涯统计以服务器为准）
  });
};

// ─── 关卡难度覆盖（后台可调） ────────────────────────────────

type LevelOverride = Record<string, number | boolean>;

/** 读取某关卡的云端难度覆盖；失败/无覆盖返回 null（前端回退内置公式）。
 *  每次进关卡实时拉取（请求极小），保证后台改动重进即生效 */
export const getLevelOverride = async (
  gameId: string,
  level: number
): Promise<LevelOverride | null> => {
  try {
    // 与 getGameProgress 一致：弱网下 2.5s 拿不到就回退内置公式，别让开局干等
    const result = await api.get<{ override: LevelOverride | null }>(
      `/level/${gameId}/${level}`,
      undefined,
      { timeout: 2500 }
    );
    return result?.override || null;
  } catch {
    return null;
  }
};

// 获取成就列表
export interface AchievementInfo extends AchievementMeta {
  desc: string;
  unlocked: boolean;
}

export const getAchievements = async (): Promise<AchievementInfo[]> => {
  return api.get<AchievementInfo[]>('/game/achievements');
};

// ─── 离线进度回传（业务口径 B） ────────────────────────────────────

/** 服务端 /sync 只返回 5 个进度字段：无 achievements/totalStars/level/newAchievements */
export interface SyncedProgress {
  gameId: string;
  currentLevel: number;
  highScore: number;
  stars: number;
  levelStars?: Record<string, number>;
}

/**
 * 离线进度回传：只合并一份整组 {level, score, stars} 快照。
 *
 * 独立端点，刻意**不复用** updateGameProgress（后者会写 gameStore 且带
 * 成就/生涯统计字段）。5s 短超时：弱网下别让 flush 长期占着 single-flight 锁，
 * 只覆盖本请求，不改全局 10s。
 * store 更新由 offlineProgressSync.ts 的 flush 统一用 updateProgress 增量处理。
 */
export const syncOfflineProgress = async (
  gameId: string,
  data: { level: number; score?: number; stars?: number }
): Promise<SyncedProgress> =>
  api.post<SyncedProgress>(`/game/progress/${gameId}/sync`, data, { timeout: 5000 });
