import { useGameStore } from '@/store/game';
import { track, currentMode } from '@/utils/track';
import { getGameProgress, updateGameProgress, recordPlay } from '@/api/game';
import { notifyAchievements } from '@/utils/achievementBus';
import { storage } from '@/utils/storage';
import { getActiveDailyChallenge, endDailyChallenge, markDailyDone } from '@/utils/dailyChallenge';
import {
  markPending,
  clearPending,
  readPending,
  flushOfflineProgress,
  getCurrentOwnerId,
} from '@/utils/offlineProgressSync';

const localKey = (gameId: string) => `game_progress_${gameId}`;

interface LocalProgress {
  level: number;
  score?: number;
  stars?: number;
  /** 缓存归属（D3）。旧格式缓存缺失该字段，读回统一为 null */
  ownerId?: number | null;
}

/** 缓存来自用户可改的 localStorage，脏数据不能把关卡带飞 */
function sanitizeLevel(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

function readLocalProgress(gameId: string): LocalProgress | null {
  try {
    const raw = storage.getItem(localKey(gameId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalProgress> | null;
    return {
      level: sanitizeLevel(parsed?.level),
      score: Number(parsed?.score) || 0,
      stars: Number(parsed?.stars) || 0,
      // D3：必须保留归属信息，否则写入侧无法识别「这份缓存属于别的账号」。
      // 缺失 / 非数字 / NaN / Infinity 等脏数据一律当 null，旧格式缓存继续
      // 走「补当前归属」的既有行为（loadStartLevel 只读 .level，不受影响）。
      ownerId:
        typeof parsed?.ownerId === 'number' && Number.isFinite(parsed.ownerId)
          ? parsed.ownerId
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * 游戏进度读写
 * - 进入游戏时取起始关卡：store 快路径 → 云端 → 本地缓存，三者取最大，断网也能续关
 * - 通关保存时优先上云，失败时写本地缓存，下次开局以较高进度续关
 */
export function useGameProgress(gameId: string) {
  const gameStore = useGameStore();

  const loadStartLevel = async (): Promise<number> => {
    // 行为埋点：每局开局（漏斗口径=读到起始关卡的瞬间，含 mode 由当前路由推断）
    track({ type: 'game_start', gameId, mode: currentMode() });
    const localLevel = readLocalProgress(gameId)?.level || 1;
    const cached = gameStore.getProgress(gameId);
    // 快路径保持原样：store 已有进度时不打云端，只补上本地缓存里更高的那一档
    if (cached && cached.currentLevel > 1) {
      return Math.max(cached.currentLevel, localLevel);
    }
    // 明确离线时不干等 10s 超时，本地缓存直接兜底
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return localLevel;
    }
    try {
      const progress = await getGameProgress(gameId);
      gameStore.updateProgress(gameId, progress);
      // 云端可能因换设备/服务端落后而低于本地，取较大值避免关卡被打回
      return Math.max(sanitizeLevel(progress?.currentLevel), localLevel);
    } catch {
      return localLevel;
    }
  };

  const saveProgress = async (data: {
    level: number;
    score: number;
    stars: number;
  }): Promise<void> => {
    track({
      type: 'game_end',
      gameId,
      mode: currentMode(),
      level: data.level,
      meta: { stars: data.stars },
    });
    // 每日挑战打卡：所有游戏的「通关」都会走到这里，一处接入即可全量覆盖。
    // 挑战局用的是固定第 1 关 + 特殊规则，绝不能写进主线进度（否则会把关卡打回去），
    // 所以打完卡直接返回，连星星/最高分也不动。
    const daily = getActiveDailyChallenge();
    if (daily && daily.gameId === gameId) {
      markDailyDone(daily.dateKey, gameId, data.score);
      endDailyChallenge();
      return;
    }
    try {
      const result = await updateGameProgress(gameId, data);
      storage.removeItem(localKey(gameId));
      // 该游戏已在线结算成功，移出待同步索引
      clearPending(gameId);
      // T2：在线结算成功后顺带回传其它游戏的离线缓存；
      // 与 main.ts 的 online 监听共用 offlineProgressSync 的 single-flight 锁
      if (readPending().gameIds.length > 0) {
        void flushOfflineProgress();
      }
      // 新解锁的成就交给全局 toast 展示
      if (result?.newAchievements?.length) {
        notifyAchievements(result.newAchievements);
      }
    } catch {
      try {
        const prev = readLocalProgress(gameId);
        const ownerId = getCurrentOwnerId();
        const prevOwnerId = prev?.ownerId;
        // Major-1：readLocalProgress 曾丢弃 ownerId，better=false 时会把别的账号
        // 的整组快照打上当前账号 ownerId 写回，markPending 又重建索引，
        // 使 offlineProgressSync 的索引级/缓存级两道归属校验同时被绕过。
        // 必须在写入侧切断：跨账号时丢弃旧账号整组快照。
        // ownerId === null（未登录）或旧格式缓存（prevOwnerId === null）
        // 均不触发，保持既有 RETRY / 补归属语义不变。
        const crossAccount =
          typeof prevOwnerId === 'number' && ownerId !== null && prevOwnerId !== ownerId;

        if (crossAccount) {
          // 用本次离线成绩整组覆盖：禁止逐字段 max 缝合（业务口径 B / D6）；
          // 也不走 ORPHAN 清缓存，否则当前这局离线成绩会丢。
          storage.setItem(localKey(gameId), JSON.stringify({ ...data, ownerId }));
        } else {
          // D2：better 判断保持原样（不比较 stars），仅登记已知限制
          const better =
            !prev ||
            data.level > prev.level ||
            (data.level === prev.level && (data.score || 0) > (prev.score || 0));
          // D3：缓存对象附 ownerId，flush 前据此校验归属
          if (better) {
            storage.setItem(localKey(gameId), JSON.stringify({ ...data, ownerId }));
          } else if (prev) {
            // 保留既有整组快照，只补上归属信息（不逐字段 max 缝合）
            storage.setItem(localKey(gameId), JSON.stringify({ ...prev, ownerId }));
          }
        }
        // 无论本次是否覆盖缓存，只要存在待回传快照就登记显式索引
        markPending(gameId);
      } catch {
        // localStorage 不可用时放弃
      }
    }
  };

  return {
    loadStartLevel,
    saveProgress,
    recordPlay: () => {
      track({ type: 'game_end', gameId, mode: currentMode(), meta: { outcome: 'lose' } });
      recordPlay(gameId);
    },
  };
}
