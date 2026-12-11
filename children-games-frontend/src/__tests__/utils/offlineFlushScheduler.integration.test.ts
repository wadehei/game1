import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * P4-STRUCT-01 口径的集成锚点：这里不 mock offlineProgressSync，
 * 用真实 single-flight 直接断言「三次触发只有 1 次 POST / 1 条上报」。
 */
vi.mock('../../api/game', () => ({ syncOfflineProgress: vi.fn() }));
vi.mock('../../utils/offlineFlushTelemetry', () => ({ reportOfflineFlush: vi.fn() }));

import { syncOfflineProgress, type SyncedProgress } from '@/api/game';
import { reportOfflineFlush } from '../../utils/offlineFlushTelemetry';
import { storage } from '@/utils/storage';
import { cacheKey, markPending } from '../../utils/offlineProgressSync';

describe('offlineFlushScheduler × 真实 single-flight：一次回传只有 1 次 POST 与 1 条上报', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.clearAllMocks();
    storage.setItem('userInfo', JSON.stringify({ id: 7 }));
    storage.setItem(
      cacheKey('puzzle'),
      JSON.stringify({ level: 6, score: 1200, stars: 2, ownerId: 7 })
    );
    markPending('puzzle');
  });

  it('首页发起、启动与 online 随后加入：POST 1 次，上报 1 条 trigger=home', async () => {
    vi.resetModules();
    let release: ((r: SyncedProgress) => void) | undefined;
    vi.mocked(syncOfflineProgress).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const { triggerOfflineFlush } = await import('../../utils/offlineFlushScheduler');

    const home = triggerOfflineFlush('home');
    const startup = triggerOfflineFlush('startup');
    const online = triggerOfflineFlush('online');
    release?.({ gameId: 'puzzle', currentLevel: 6, highScore: 1200, stars: 2 });
    await Promise.all([home, startup, online]);
    for (let i = 0; i < 6; i += 1) await Promise.resolve();

    const reportCalls = vi.mocked(reportOfflineFlush).mock.calls;
    expect(syncOfflineProgress).toHaveBeenCalledTimes(1);
    expect(reportOfflineFlush).toHaveBeenCalledTimes(1);
    expect(reportCalls[0][1]).toBe('home');
    expect(reportCalls[0][0].items[0].status).toBe('DONE');
  });
});
