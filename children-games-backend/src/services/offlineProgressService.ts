import type { Transaction } from 'sequelize';
import { GameProgress } from '../models';
import type { GameProgressCreationAttributes } from '../models/GameProgress';
import { parseLevelStars } from './progressService';

/**
 * 离线进度回传使用的历史时间戳。
 *
 * countTodayPlayedGames（services/dailyTaskService.ts:17-28）是按
 * `GameProgress.updatedAt >= 今日零点` 统计「今天玩过的不同游戏数」的，
 * 而不是按 playCount。口径 B 要求离线局不计入每日任务完成数，因此
 * **首次离线创建的记录**必须把 updatedAt 置为今日之前，否则这条新记录
 * 会立刻被算作「今日玩过」。
 */
export const OFFLINE_HISTORIC_UPDATED_AT = new Date('2000-01-01T00:00:00.000Z');

/** 一整组离线快照：level/score/stars 必须来自同一份缓存，禁止逐字段 max 缝合 */
export interface OfflineSnapshot {
  level: number;
  score: number;
  stars: number;
}

/**
 * 把一份离线快照整组合并进 GameProgress（业务口径 B）。
 *
 * 与在线结算 upsertGameProgress（controllers/gameController.ts:241-296）的区别：
 * - 不增 playCount / winCount（在线结算的 defaults 是 1/1，且每次 +=1）
 * - 不动 achievements
 * - 不刷新 updatedAt（save silent），避免污染每日任务统计
 * - 不触发 recalcUserStats / processNewAchievements / updateDailyTask
 *
 * 服务端取优天然幂等：levelStars[level] 取 max、stars 重算求和、
 * currentLevel 取 max、highScore 按 lowerScoreIsBetter 取优，
 * 同一份快照重复 POST 不会产生任何额外副作用。
 */
export async function mergeOfflineProgress(
  userId: number,
  gameId: string,
  snapshot: OfflineSnapshot,
  rule: { lowerScoreIsBetter: boolean },
  t: Transaction
): Promise<GameProgress> {
  const { level: levelNum, score: scoreNum, stars: starsNum } = snapshot;

  const [progress, created] = await GameProgress.findOrCreate({
    where: { userId, gameId },
    defaults: {
      userId,
      gameId,
      currentLevel: levelNum,
      highScore: scoreNum,
      stars: starsNum,
      levelStars: JSON.stringify({ [String(levelNum)]: starsNum }),
      achievements: JSON.stringify([]),
      // 离线局不计局数：在线结算的 defaults 是 playCount:1 / winCount:1
      playCount: 0,
      winCount: 0,
      // 首次创建也不落入「今日游玩」，见 OFFLINE_HISTORIC_UPDATED_AT 注释
      updatedAt: OFFLINE_HISTORIC_UPDATED_AT,
    } as GameProgressCreationAttributes,
    transaction: t,
    // silent 会透传给内部 create（Sequelize 6.37.8 model.js:1422 -> 1360-1368），
    // 使 defaults.updatedAt 的历史值不被 now 覆盖；已存在记录走 findOne 直接返回，
    // 不受 silent 影响。行为由 tests/unit/controllers/offlineProgressSync.test.ts 实测锁定。
    silent: true,
  });

  // 首次创建：findOrCreate 已在事务内 insert 完成（含历史 updatedAt），无需二次 save
  if (created) return progress;

  // 已存在：按关取优，只动 currentLevel / highScore / stars / levelStars
  const levelStars = parseLevelStars(progress.levelStars);
  if (Object.keys(levelStars).length === 0 && progress.stars > 0) {
    levelStars[String(progress.currentLevel)] = progress.stars;
  }
  if (starsNum > (levelStars[String(levelNum)] || 0)) {
    levelStars[String(levelNum)] = starsNum;
  }
  progress.levelStars = JSON.stringify(levelStars);
  progress.stars = Object.values(levelStars).reduce((sum, s) => sum + s, 0);

  if (levelNum > progress.currentLevel) progress.currentLevel = levelNum;
  if (rule.lowerScoreIsBetter) {
    if (scoreNum > 0 && (progress.highScore === 0 || scoreNum < progress.highScore)) {
      progress.highScore = scoreNum;
    }
  } else if (scoreNum > progress.highScore) {
    progress.highScore = scoreNum;
  }

  // silent: true → UPDATE 语句不含 updatedAt 字段，离线回传不刷新进度时间戳
  // （Sequelize 6.37.8 model.js:2399-2402 / 2416-2418，D5 实测）
  await progress.save({ transaction: t, silent: true });
  return progress;
}
