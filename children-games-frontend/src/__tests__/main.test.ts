import { describe, it, expect, vi } from 'vitest';

// main.ts 是应用入口：本批只保留「createApp 调用一次 installOfflineFlushTriggers」这一条
// 应用级契约；online / 空闲调度 / 上报口径都由 utils/offlineFlushScheduler 的单测覆盖。
vi.mock('vue', async () => {
  const actual = await vi.importActual<typeof import('vue')>('vue');
  return {
    ...actual,
    createSSRApp: vi.fn(() => ({
      use: vi.fn(),
      mount: vi.fn(),
      config: { errorHandler: undefined, globalProperties: {} },
      directive: vi.fn(),
      component: vi.fn(),
      provide: vi.fn(),
    })),
  };
});
vi.mock('pinia', async () => {
  const actual = await vi.importActual<typeof import('pinia')>('pinia');
  return {
    ...actual,
    createPinia: vi.fn(() => ({ install: vi.fn() })),
  };
});
vi.mock('../router', () => ({ default: { install: vi.fn() } }));
vi.mock('../App.vue', () => ({ default: { render: () => null } }));
vi.mock('../utils/errorReport', () => ({ installErrorReport: vi.fn() }));
vi.mock('../utils/theme', () => ({ initTheme: vi.fn() }));
vi.mock('../utils/sentry', () => ({ initSentry: vi.fn() }));
vi.mock('../utils/offlineFlushScheduler', () => ({
  installOfflineFlushTriggers: vi.fn(),
}));

describe('main.ts：应用入口只负责安装离线回传触发点', () => {
  it('每次 createApp() 调用 installOfflineFlushTriggers 一次（顶层挂载已算一次）', async () => {
    vi.resetModules();
    const { installOfflineFlushTriggers } = await import('../utils/offlineFlushScheduler');
    const { createApp } = await import('../main');

    // import main.ts 时顶层 document 存在，已自动 createApp() 一次
    expect(installOfflineFlushTriggers).toHaveBeenCalledTimes(1);
    createApp();
    expect(installOfflineFlushTriggers).toHaveBeenCalledTimes(2);
  });
});
