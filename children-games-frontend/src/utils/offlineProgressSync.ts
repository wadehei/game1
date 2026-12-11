import { getActivePinia } from 'pinia';
import { storage } from '@/utils/storage';
import { useGameStore } from '@/store/game';
import { syncOfflineProgress } from '@/api/game';
import type { SyncedProgress } from '@/api/game';

/**
 * P2 离线进度回传：前端显式待同步索引 + 幂等 flush 状态机。
 *
 * 约束：StorageAdapter（utils/storage.ts:6-11）没有 keys() 枚举接口，
 * 因此不能遍历 localStorage 找 `game_progress_*` 前缀，必须维护显式索引
 * game_progress_pending。该索引与大厅快照 hall_progress_snapshot 严格隔离
 * （语义不同：大厅快照只在 getAllProgress 成功时刷新）。
 *
 * 本模块只提供能力，**不接任何线上触发点**（批次 3 才接线到
 * useGameProgress.ts 的 saveProgress 与 main.ts 的 online 监听）。
 */

/** 显式待同步索引：存 {ownerId, gameIds}，绝不枚举 localStorage */
export const PENDING_INDEX_KEY = 'game_progress_pending';

/** 单游戏离线缓存 key，与 useGameProgress.ts:8 的 localKey 完全一致 */
export const cacheKey = (gameId: string): string => `game_progress_${gameId}`;

export interface PendingIndex {
  ownerId: number | null;
  gameIds: string[];
}

/** 缓存对象：整份 {level,score,stars} 快照 + D3 的 ownerId */
export interface OfflineCacheSnapshot {
  level: number;
  score?: number;
  stars?: number;
  ownerId?: number | null;
}

/**
 * 幂等状态机：
 * - IDLE / PENDING / IN_FLIGHT：flush 前后的描述性状态
 * - DONE：POST 成功且 raw 未变 → 删除缓存与索引
 * - SUPERSEDED：POST 期间缓存被新快照覆盖 → 保留，留待下次 flush
 * - CONSUMED：缓存已被其它路径消费（raw 为 null）→ 清索引
 * - RETRY：POST 失败 / 未登录 → 保留缓存与索引
 * - ORPHAN：D3 归属不一致或脏数据 → 不发 POST、清缓存与索引
 */
export type OfflineFlushStatus =
  'IDLE' | 'PENDING' | 'IN_FLIGHT' | 'DONE' | 'SUPERSEDED' | 'CONSUMED' | 'RETRY' | 'ORPHAN';

export interface FlushItemResult {
  gameId: string;
  status: OfflineFlushStatus;
}

export interface FlushResult {
  items: FlushItemResult[];
}

/** ownerId 来源：store/user.ts:53-56 setUserInfo 持久化的 UserInfo.id */
export function getCurrentOwnerId(): number | null {
  try {
    const raw = storage.getItem('userInfo');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: unknown } | null;
    const id = Number(parsed?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function readPending(): PendingIndex {
  const raw = storage.getItem(PENDING_INDEX_KEY);
  if (!raw) return { ownerId: null, gameIds: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    // 兼容纯数组旧格式（无归属信息）
    if (Array.isArray(parsed)) {
      return {
        ownerId: null,
        gameIds: parsed.filter((x): x is string => typeof x === 'string'),
      };
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as { ownerId?: unknown; gameIds?: unknown };
      const ownerId =
        typeof obj.ownerId === 'number' && Number.isFinite(obj.ownerId) ? obj.ownerId : null;
      const gameIds = Array.isArray(obj.gameIds)
        ? obj.gameIds.filter((x): x is string => typeof x === 'string')
        : [];
      return { ownerId, gameIds };
    }
  } catch {
    // 脏索引当空索引处理，绝不因解析失败把 flush 打挂
  }
  return { ownerId: null, gameIds: [] };
}

function writePending(index: PendingIndex): void {
  storage.setItem(PENDING_INDEX_KEY, JSON.stringify(index));
}

/** 登记一个待同步 gameId；索引归属不一致时重建，不继承旧账号残留 */
export function markPending(gameId: string): void {
  const ownerId = getCurrentOwnerId();
  const current = readPending();
  const inherited =
    current.ownerId !== null && ownerId !== null && current.ownerId !== ownerId
      ? []
      : current.gameIds;
  const gameIds = inherited.includes(gameId) ? inherited : [...inherited, gameId];
  writePending({ ownerId, gameIds });
}

/** 从索引移除一个 gameId；空索引直接删 key */
export function clearPending(gameId: string): void {
  const current = readPending();
  const gameIds = current.gameIds.filter((id) => id !== gameId);
  if (gameIds.length === 0) {
    storage.removeItem(PENDING_INDEX_KEY);
    return;
  }
  writePending({ ownerId: current.ownerId, gameIds });
}

/** 与 useGameProgress.ts:17-20 的 sanitizeLevel 相同的防御：脏数据不能把关卡带飞 */
function normalizeLevel(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

/**
 * flush 成功后只用增量 updateProgress：
 * 禁用 setProgress（全量覆盖会抹掉其它游戏）与 saveHallProgressSnapshot
 * （大厅快照语义是「仅 getAllProgress 成功时刷新」，flush 早期刷新会缩水）。
 */
function applySyncedProgress(gameId: string, resp: SyncedProgress): void {
  // 无 active pinia（纯工具调用 / SSR）时跳过：服务端已合并，
  // UI 由后续 getAllProgress 收敛，绝不因此影响缓存清理判定
  if (!getActivePinia()) return;
  useGameStore().updateProgress(gameId, resp);
}

async function flushOne(gameId: string, ownerId: number | null): Promise<FlushItemResult> {
  const key = cacheKey(gameId);
  // raw 字符串是幂等判定的基准：成功前绝不删，成功后只有它未变才删
  const raw = storage.getItem(key);

  if (raw === null) {
    clearPending(gameId);
    return { gameId, status: 'CONSUMED' };
  }

  let cache: OfflineCacheSnapshot;
  try {
    const parsed = JSON.parse(raw) as OfflineCacheSnapshot | null;
    if (!parsed || typeof parsed !== 'object') throw new Error('bad cache');
    cache = parsed;
  } catch {
    storage.removeItem(key);
    clearPending(gameId);
    return { gameId, status: 'ORPHAN' };
  }

  // D3：未登录时无法完成归属校验 → 保留重试，不丢数据、不发 POST
  if (ownerId === null) return { gameId, status: 'RETRY' };

  // D3：归属不一致（含 ownerId 缺失的旧缓存）→ 丢弃该条，不发 POST、清缓存与索引
  if (cache.ownerId !== ownerId) {
    storage.removeItem(key);
    clearPending(gameId);
    return { gameId, status: 'ORPHAN' };
  }

  // 业务口径 B / D6：整份快照一次 POST，禁止逐字段 max 缝合
  const snapshot = {
    level: normalizeLevel(cache.level),
    score: Number(cache.score) || 0,
    stars: Math.max(0, Math.min(Number(cache.stars) || 0, 3)),
  };

  let resp: SyncedProgress;
  try {
    resp = await syncOfflineProgress(gameId, snapshot);
  } catch {
    return { gameId, status: 'RETRY' };
  }

  applySyncedProgress(gameId, resp);

  const currentRaw = storage.getItem(key);
  if (currentRaw === null) {
    clearPending(gameId);
    return { gameId, status: 'CONSUMED' };
  }
  if (currentRaw !== raw) {
    // 期间有新缓存写入：这份旧快照已被取代，保留缓存与索引留给下次 flush
    return { gameId, status: 'SUPERSEDED' };
  }

  storage.removeItem(key);
  clearPending(gameId);
  return { gameId, status: 'DONE' };
}

async function runFlush(): Promise<FlushResult> {
  const ownerId = getCurrentOwnerId();
  const index = readPending();

  // D3：索引整体归属不一致（切换账号）→ 整组丢弃，不发 POST、清缓存与索引
  if (index.ownerId !== null && ownerId !== null && index.ownerId !== ownerId) {
    for (const gameId of index.gameIds) storage.removeItem(cacheKey(gameId));
    storage.removeItem(PENDING_INDEX_KEY);
    return {
      items: index.gameIds.map((gameId) => ({ gameId, status: 'ORPHAN' as const })),
    };
  }

  if (index.gameIds.length === 0) return { items: [] };

  // 多游戏并发：一个失败不影响其它；single-flight 由 flushOfflineProgress 保证
  const settled = await Promise.allSettled(
    index.gameIds.map((gameId) => flushOne(gameId, ownerId))
  );

  return {
    items: settled.map((s, i) =>
      s.status === 'fulfilled' ? s.value : { gameId: index.gameIds[i], status: 'RETRY' as const }
    ),
  };
}

/** single-flight：online 事件连发 / 多处触发时共享同一次 flush */
let inFlight: Promise<FlushResult> | null = null;

/** 只读探针：供调度器判断本次触发是「发起者」还是「加入者」（P4 上报口径） */
export function isOfflineFlushInFlight(): boolean {
  return inFlight !== null;
}

export function flushOfflineProgress(): Promise<FlushResult> {
  if (inFlight) return inFlight;
  const run = runFlush().finally(() => {
    inFlight = null;
  });
  inFlight = run;
  return run;
}
