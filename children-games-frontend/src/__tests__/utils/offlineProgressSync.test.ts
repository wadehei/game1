import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// 只 mock 最底层的 api.post，让 @/api/game 的 syncOfflineProgress 真实执行，
// 这样「野缓存 game_progress_ghost 绝不产生 api.post」的断言才有意义。
vi.mock('@/utils/request', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

// 仅为 Major-1 端到端用例引入 useGameProgress 时消除埋点定时器副作用
vi.mock('@/utils/track', () => ({
  track: vi.fn(),
  currentMode: vi.fn(() => '2d'),
}));

import { api } from '@/utils/request';
import { useGameStore } from '@/store/game';
import { useGameProgress } from '../../composables/useGameProgress';
import { __resetDailyCache } from '../../utils/dailyChallenge';
import {
  PENDING_INDEX_KEY,
  cacheKey,
  getCurrentOwnerId,
  readPending,
  markPending,
  clearPending,
  flushOfflineProgress,
} from '../../utils/offlineProgressSync';

const USER_A = 7;
const USER_B = 8;

const respFor = (gameId: string) => ({
  gameId,
  currentLevel: 6,
  highScore: 1200,
  stars: 2,
  levelStars: { '6': 2 },
});

const mockedPost = vi.mocked(api.post);

function login(id: number): void {
  localStorage.setItem(
    'userInfo',
    JSON.stringify({ id, nickname: 'player', avatar: '', level: 1, totalStars: 0 })
  );
}

function seedCache(
  gameId: string,
  snapshot: { level: number; score?: number; stars?: number; ownerId?: number | null }
): void {
  localStorage.setItem(cacheKey(gameId), JSON.stringify(snapshot));
}

function seedIndex(ownerId: number | null, gameIds: string[]): void {
  localStorage.setItem(PENDING_INDEX_KEY, JSON.stringify({ ownerId, gameIds }));
}

function readIndexRaw(): string | null {
  return localStorage.getItem(PENDING_INDEX_KEY);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('offlineProgressSync（批次 2：前端基础设施，生产零行为变化）', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    setActivePinia(createPinia());
    login(USER_A);
    mockedPost.mockResolvedValue(respFor('puzzle'));
  });

  // ─── 显式索引读写 ────────────────────────────────────────────────
  describe('显式待同步索引 game_progress_pending', () => {
    it('getCurrentOwnerId 读取 store/user.ts 持久化的 UserInfo.id', () => {
      expect(getCurrentOwnerId()).toBe(USER_A);
      localStorage.removeItem('userInfo');
      expect(getCurrentOwnerId()).toBeNull();
    });

    it('markPending 写入 {ownerId, gameIds} 且去重，clearPending 移除并在空时删 key', () => {
      expect(readPending()).toEqual({ ownerId: null, gameIds: [] });

      markPending('puzzle');
      markPending('puzzle');
      markPending('fruit');
      expect(readPending()).toEqual({ ownerId: USER_A, gameIds: ['puzzle', 'fruit'] });

      clearPending('puzzle');
      expect(readPending()).toEqual({ ownerId: USER_A, gameIds: ['fruit'] });

      clearPending('fruit');
      expect(readIndexRaw()).toBeNull();
    });

    it('markPending 遇到归属不一致的旧索引会重建，不继承旧账号 gameId', () => {
      seedIndex(USER_B, ['memory']);
      markPending('puzzle');
      expect(readPending()).toEqual({ ownerId: USER_A, gameIds: ['puzzle'] });
    });

    it('索引脏数据按空索引处理，不抛异常', () => {
      localStorage.setItem(PENDING_INDEX_KEY, '{not json');
      expect(readPending()).toEqual({ ownerId: null, gameIds: [] });
    });
  });

  // ─── 约束 3：只处理显式索引，绝不枚举 localStorage ──────────────────
  describe('flush 只处理显式 game_progress_pending 索引', () => {
    it('无索引的野缓存 game_progress_ghost 不产生任何 api.post（StorageAdapter 无 keys()）', async () => {
      seedCache('ghost', { level: 9, score: 999, stars: 3, ownerId: USER_A });
      seedIndex(USER_A, []);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items).toEqual([]);
      // 野缓存也不应被误清理：flush 完全不知道它存在
      expect(localStorage.getItem(cacheKey('ghost'))).not.toBeNull();
    });

    it('索引只列 puzzle 时，即使存在 fruit 野缓存也只 POST puzzle 一次', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedCache('fruit', { level: 8, score: 800, stars: 3, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).toHaveBeenCalledTimes(1);
      const urls = mockedPost.mock.calls.map((c) => String(c[0]));
      expect(urls.every((u) => !u.includes('fruit'))).toBe(true);
      expect(urls.every((u) => !u.includes('ghost'))).toBe(true);
      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      expect(localStorage.getItem(cacheKey('fruit'))).not.toBeNull();
    });
  });

  // ─── 整组快照、一次 POST、成功清理 ─────────────────────────────────
  describe('整组取优后一次 POST', () => {
    it('每个 pending gameId 只发一次 POST，请求体是整份 {level,score,stars}，5s 短超时', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).toHaveBeenCalledTimes(1);
      expect(mockedPost).toHaveBeenCalledWith(
        '/game/progress/puzzle/sync',
        { level: 6, score: 1200, stars: 2 },
        { timeout: 5000 }
      );
      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      // 成功后才删除缓存与索引
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
    });

    it('禁止逐字段 max 缝合：缓存里 level/stars 来自同一份快照，不会被拆开重组', async () => {
      seedCache('puzzle', { level: 4, score: 300, stars: 3, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      await flushOfflineProgress();

      expect(mockedPost.mock.calls[0][1]).toEqual({ level: 4, score: 300, stars: 3 });
    });
  });

  // ─── D3：ownerId 归属校验 ─────────────────────────────────────────
  describe('D3 ownerId 校验', () => {
    it('缓存 ownerId 与当前用户不一致 → ORPHAN：不发 POST、清缓存与索引', async () => {
      seedCache('memory', { level: 3, score: 90, stars: 1, ownerId: USER_B });
      seedIndex(USER_A, ['memory']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items).toEqual([{ gameId: 'memory', status: 'ORPHAN' }]);
      expect(localStorage.getItem(cacheKey('memory'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
    });

    it('索引 ownerId 与当前用户不一致 → 整组 ORPHAN 丢弃，不发 POST', async () => {
      seedCache('memory', { level: 3, ownerId: USER_B });
      seedCache('fruit', { level: 5, ownerId: USER_B });
      seedIndex(USER_B, ['memory', 'fruit']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items).toEqual([
        { gameId: 'memory', status: 'ORPHAN' },
        { gameId: 'fruit', status: 'ORPHAN' },
      ]);
      expect(localStorage.getItem(cacheKey('memory'))).toBeNull();
      expect(localStorage.getItem(cacheKey('fruit'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
    });

    it('ownerId 缺失的旧缓存 → ORPHAN 丢弃（防跨账号写脏）', async () => {
      seedCache('puzzle', { level: 6, score: 100, stars: 2 });
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items[0].status).toBe('ORPHAN');
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
    });

    it('未登录（无 userInfo）→ RETRY：不发 POST、保留缓存与索引', async () => {
      localStorage.removeItem('userInfo');
      seedCache('puzzle', { level: 6, score: 100, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'RETRY' }]);
      expect(localStorage.getItem(cacheKey('puzzle'))).not.toBeNull();
      expect(readPending().gameIds).toEqual(['puzzle']);
    });
  });

  // ─── raw 字符串比对状态机 ─────────────────────────────────────────
  describe('raw 字符串比对：SUPERSEDED / CONSUMED / RETRY', () => {
    it('POST 期间缓存被新快照覆盖 → SUPERSEDED：保留缓存与索引，留待下次 flush', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);
      const newer = JSON.stringify({ level: 7, score: 1500, stars: 3, ownerId: USER_A });
      mockedPost.mockImplementation(async () => {
        localStorage.setItem(cacheKey('puzzle'), newer);
        return respFor('puzzle');
      });

      const result = await flushOfflineProgress();

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'SUPERSEDED' }]);
      expect(localStorage.getItem(cacheKey('puzzle'))).toBe(newer);
      expect(readPending().gameIds).toEqual(['puzzle']);
    });

    it('POST 期间缓存被别处消费（变 null）→ CONSUMED：清索引，不发第二次 POST', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);
      mockedPost.mockImplementation(async () => {
        localStorage.removeItem(cacheKey('puzzle'));
        return respFor('puzzle');
      });

      const result = await flushOfflineProgress();

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'CONSUMED' }]);
      expect(mockedPost).toHaveBeenCalledTimes(1);
      expect(readIndexRaw()).toBeNull();
    });

    it('起始缓存就缺失（索引有 gameId）→ CONSUMED：不发 POST、清索引', async () => {
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'CONSUMED' }]);
      expect(readIndexRaw()).toBeNull();
    });

    it('POST 失败 → RETRY：success 前绝不删缓存/索引', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);
      mockedPost.mockRejectedValue(new Error('offline'));

      const result = await flushOfflineProgress();

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'RETRY' }]);
      expect(localStorage.getItem(cacheKey('puzzle'))).not.toBeNull();
      expect(readPending().gameIds).toEqual(['puzzle']);
    });

    it('缓存脏数据 → ORPHAN 丢弃，不发 POST', async () => {
      localStorage.setItem(cacheKey('puzzle'), '{not json');
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(mockedPost).not.toHaveBeenCalled();
      expect(result.items[0].status).toBe('ORPHAN');
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
    });
  });

  // ─── 并发：single-flight + Promise.allSettled ──────────────────────
  describe('并发控制', () => {
    it('single-flight：并发两次 flush 返回同一个 Promise，每个 gameId 只发一次 POST', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);
      const d = deferred<ReturnType<typeof respFor>>();
      mockedPost.mockReturnValue(d.promise as any);

      const p1 = flushOfflineProgress();
      const p2 = flushOfflineProgress();
      expect(p1).toBe(p2);

      await vi.waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      d.resolve(respFor('puzzle'));
      const result = await p1;

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      expect(mockedPost).toHaveBeenCalledTimes(1);
    });

    it('single-flight 锁在 flush 结束后释放，可再次触发（第二次 pending 已空）', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      const first = await flushOfflineProgress();
      const second = await flushOfflineProgress();

      expect(first.items[0].status).toBe('DONE');
      expect(second.items).toEqual([]);
      expect(mockedPost).toHaveBeenCalledTimes(1);
    });

    it('多游戏并发用 Promise.allSettled：一个失败不影响另一个', async () => {
      seedCache('puzzle', { level: 6, ownerId: USER_A });
      seedCache('fruit', { level: 4, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle', 'fruit']);
      mockedPost.mockImplementation(async (url: unknown) => {
        if (String(url).includes('fruit')) throw new Error('offline');
        return respFor('puzzle');
      });

      const result = await flushOfflineProgress();

      expect(result.items).toEqual([
        { gameId: 'puzzle', status: 'DONE' },
        { gameId: 'fruit', status: 'RETRY' },
      ]);
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
      expect(localStorage.getItem(cacheKey('fruit'))).not.toBeNull();
      expect(readPending().gameIds).toEqual(['fruit']);
    });
  });

  // ─── 大厅快照与 store 一致性 ──────────────────────────────────────
  describe('flush 成功后的 store / 大厅快照', () => {
    it('只用 gameStore.updateProgress 增量更新，不改写 hall_progress_snapshot、不清空其它游戏', async () => {
      const store = useGameStore();
      store.setProgress([
        { gameId: 'memory', currentLevel: 9, highScore: 1, stars: 9, achievements: [] },
      ]);
      const hallSnapshot = JSON.stringify([
        { gameId: 'memory', currentLevel: 9, highScore: 1, stars: 9, achievements: [] },
      ]);
      localStorage.setItem('hall_progress_snapshot', hallSnapshot);
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);

      const result = await flushOfflineProgress();

      expect(result.items[0].status).toBe('DONE');
      // setProgress 全量覆盖会把 memory 抹掉；这里必须仍在 → 证明用的是 updateProgress
      expect(store.getProgress('memory')).toMatchObject({ currentLevel: 9, stars: 9 });
      expect(store.getProgress('puzzle')).toMatchObject({
        currentLevel: 6,
        highScore: 1200,
        stars: 2,
        achievements: [],
      });
      // 大厅快照语义不变：仅 getAllProgress 成功时刷新，flush 绝不改写
      expect(localStorage.getItem('hall_progress_snapshot')).toBe(hallSnapshot);
    });
  });

  // ─── 批次 3 接线后端到端证据 ──────────────────────────────────────
  describe('端到端：离线缓存 → online flush → 一次 POST → 清缓存/索引 → store 增量更新', () => {
    it('POST 恰好 1 次，缓存与索引清空，updateProgress 被调用而 setProgress 未调用', async () => {
      const store = useGameStore();
      const updateSpy = vi.spyOn(store, 'updateProgress');
      const setSpy = vi.spyOn(store, 'setProgress');
      const hallSnapshot = '[]';
      localStorage.setItem('hall_progress_snapshot', hallSnapshot);

      // 模拟离线失败：写整组缓存 + 显式待同步索引（与 useGameProgress.ts 接线一致）
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      markPending('puzzle');
      expect(readPending().gameIds).toEqual(['puzzle']);

      // 模拟 online 事件触发的 flush（main.ts 监听调用的是同一个入口）
      const result = await flushOfflineProgress();

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      expect(mockedPost).toHaveBeenCalledTimes(1);
      expect(mockedPost).toHaveBeenCalledWith(
        '/game/progress/puzzle/sync',
        { level: 6, score: 1200, stars: 2 },
        { timeout: 5000 }
      );
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
      expect(updateSpy).toHaveBeenCalledWith(
        'puzzle',
        expect.objectContaining({ currentLevel: 6, highScore: 1200, stars: 2 })
      );
      expect(setSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('hall_progress_snapshot')).toBe(hallSnapshot);
    });

    it('T2 成功结算与 online 事件几乎同时触发 → 每个 pending gameId 只产生 1 次 POST', async () => {
      seedCache('puzzle', { level: 6, score: 1200, stars: 2, ownerId: USER_A });
      seedIndex(USER_A, ['puzzle']);
      const d = deferred<ReturnType<typeof respFor>>();
      mockedPost.mockReturnValue(d.promise as any);

      // 两个触发点（saveProgress 成功分支 T2 / window online）必须共用同一把
      // single-flight 锁，否则同一缓存会被 POST 两次。
      const fromSaveProgress = flushOfflineProgress();
      const fromOnlineEvent = flushOfflineProgress();
      expect(fromSaveProgress).toBe(fromOnlineEvent);

      await vi.waitFor(() => expect(mockedPost).toHaveBeenCalledTimes(1));
      d.resolve(respFor('puzzle'));
      const [r1, r2] = await Promise.all([fromSaveProgress, fromOnlineEvent]);

      expect(r1.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      expect(r2.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      expect(mockedPost).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(cacheKey('puzzle'))).toBeNull();
      expect(readIndexRaw()).toBeNull();
    });

    it('Major-1 回归：跨账号旧缓存经 saveProgress 结算后，flush 的 POST body 只含当前账号本次整组快照', async () => {
      __resetDailyCache();
      // 在线结算失败 → 走 useGameProgress 失败分支；/sync 回传成功 → 真实 flush 发出 POST
      mockedPost.mockImplementation(async (url: unknown) => {
        if (String(url).includes('/sync')) return respFor('puzzle');
        throw new Error('offline');
      });
      // 旧账号 B 的整组快照；当前登录用户是 USER_A（beforeEach 已 login）
      localStorage.setItem(
        cacheKey('puzzle'),
        JSON.stringify({ level: 8, score: 2000, stars: 3, ownerId: USER_B })
      );

      const { saveProgress } = useGameProgress('puzzle');
      await saveProgress({ level: 5, score: 1000, stars: 1 });

      const result = await flushOfflineProgress();

      expect(result.items).toEqual([{ gameId: 'puzzle', status: 'DONE' }]);
      const syncCalls = mockedPost.mock.calls.filter((c) => String(c[0]).includes('/sync'));
      expect(syncCalls).toHaveLength(1);
      expect(syncCalls[0][1]).toEqual({ level: 5, score: 1000, stars: 1 });
      const body = syncCalls[0][1] as Record<string, number>;
      expect(body.level).not.toBe(8);
      expect(body.score).not.toBe(2000);
      expect(body.stars).not.toBe(3);
    });
  });
});
