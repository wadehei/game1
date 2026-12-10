import { describe, it, expect, vi } from 'vitest';

// main.ts 是应用入口：把渲染 / 主题 / 错误上报 / 路由 / 监控等重依赖 mock 掉，
// 只保留 createApp 本身与 window.addEventListener 的真实行为，便于 spy 断言。
// 刻意不 mock 也不复用 useLoading.ts 的 useNetwork()——它每次调用都注册监听。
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
vi.mock('../utils/offlineProgressSync', () => ({
  flushOfflineProgress: vi.fn(() => Promise.resolve({ items: [] })),
}));

describe('main.ts：online 离线回传监听（只挂一次）', () => {
  it('重复调用 createApp() 时 window.addEventListener("online") 只注册 1 次，且回调只触发一次 flush', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const addSpy = vi.spyOn(window, 'addEventListener');
    try {
      const { createApp } = await import('../main');
      const { flushOfflineProgress } = await import('../utils/offlineProgressSync');

      // main.ts 顶层在 document 存在时已 createApp() 一次；这里再显式重复两次
      createApp();
      createApp();

      const onlineRegistrations = addSpy.mock.calls.filter((c) => c[0] === 'online');
      // 模块级幂等守卫：无论 createApp 被调用几次，online 监听只注册一次
      expect(onlineRegistrations).toHaveLength(1);

      // typeof window !== 'undefined' 守卫命中：唯一回调确实触发 flushOfflineProgress
      const handler = onlineRegistrations[0][1] as EventListener;
      handler(new Event('online'));
      expect(flushOfflineProgress).toHaveBeenCalledTimes(1);
    } finally {
      addSpy.mockRestore();
    }
  });
});
