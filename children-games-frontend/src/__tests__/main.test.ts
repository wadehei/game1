import { describe, it, expect, vi, afterEach } from 'vitest';

// main.ts 是应用入口：把渲染 / 主题 / 错误上报 / 路由 / 监控等重依赖 mock 掉，
// 只保留 createApp 本身、window.addEventListener 与 requestIdleCallback 的调度行为，
// 便于 spy 断言。刻意不 mock 也不复用 useLoading.ts 的 useNetwork()。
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
vi.mock('../utils/offlineFlushTelemetry', () => ({
  reportOfflineFlush: vi.fn(),
}));

type IdleEntry = { fn: () => void; options?: IdleRequestOptions };

/** 每次 loadMain 重新 import main.ts 会得到一份新的模块级守卫，但 window 是跨用例共享的 */
let onlineListeners: EventListenerOrEventListenerObject[] = [];

/** jsdom 没有 requestIdleCallback：由每个用例显式决定「有 / 无」两条路径 */
function defineRequestIdleCallback(value: unknown): void {
  Object.defineProperty(window, 'requestIdleCallback', {
    configurable: true,
    writable: true,
    value,
  });
}

/**
 * 重新加载 main.ts（模块级 offlineFlushBound 守卫需要全新实例），
 * 并捕获 requestIdleCallback / setTimeout 的调度参数。
 */
async function loadMain(options: { idle: 'ric' | 'timeout' }) {
  const idleCalls: IdleEntry[] = [];
  onlineListeners = [];

  if (options.idle === 'ric') {
    defineRequestIdleCallback((fn: () => void, opts?: IdleRequestOptions) => {
      idleCalls.push({ fn, options: opts });
      return idleCalls.length;
    });
  } else {
    defineRequestIdleCallback(undefined);
  }

  // 只 spy 不替换：真实调度交给用例里的 fake timers 推进，这里仅读取调用参数
  const timeoutSpy = vi.spyOn(window, 'setTimeout');
  // 透传注册并记下 online 监听器，afterEach 统一摘除，避免跨用例串扰
  const originalAddEventListener = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'online') onlineListeners.push(listener as EventListenerOrEventListenerObject);
    originalAddEventListener(type, listener, options);
  });

  vi.resetModules();
  const { createApp } = await import('../main');
  const { flushOfflineProgress } = await import('../utils/offlineProgressSync');
  const { reportOfflineFlush } = await import('../utils/offlineFlushTelemetry');

  return {
    createApp,
    flush: vi.mocked(flushOfflineProgress),
    report: vi.mocked(reportOfflineFlush),
    idleCalls,
    timeoutSpy,
    onlineListeners,
  };
}

/** 让 .then 链上的微任务跑完（不做真实等待） */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
};

describe('main.ts：离线回传（online 监听 + T3 冷启动 flush）', () => {
  afterEach(() => {
    // window 是跨用例共享的：摘掉本用例注册的 online 监听，避免下一次 dispatchEvent 串扰
    for (const listener of onlineListeners) window.removeEventListener('online', listener);
    onlineListeners = [];
    // 顺序有讲究：jsdom 下 window === globalThis，fake timers 用例里 spy 包住的是假计时器，
    // 必须先还原 spy 再卸载 fake timers，否则会把已失效的假 setTimeout 还原回全局
    vi.restoreAllMocks();
    vi.useRealTimers();
    defineRequestIdleCallback(undefined);
  });

  it('重复调用 createApp() 时 window.addEventListener("online") 只注册 1 次，且回调只触发一次 flush', async () => {
    const h = await loadMain({ idle: 'ric' });

    // main.ts 顶层在 document 存在时已 createApp() 一次；这里再显式重复两次
    h.createApp();
    h.createApp();

    // 模块级幂等守卫：无论 createApp 被调用几次，online 监听只注册一次
    expect(h.onlineListeners).toHaveLength(1);

    // typeof window !== 'undefined' 守卫命中：唯一回调确实触发 flushOfflineProgress
    const handler = h.onlineListeners[0] as EventListener;
    handler(new Event('online'));
    await settle();
    expect(h.flush).toHaveBeenCalledTimes(1);
  });

  it('启动时经 requestIdleCallback 空闲延后触发一次 flush（空闲前不触发，timeout 上限 3000ms）', async () => {
    const h = await loadMain({ idle: 'ric' });

    // main.ts 顶层 createApp() 已调度一次启动 flush
    expect(h.idleCalls).toHaveLength(1);
    expect(h.idleCalls[0].options).toEqual({ timeout: 3000 });
    // 空闲回调执行前不得抢跑，避免与首屏请求抢弱网带宽
    expect(h.flush).not.toHaveBeenCalled();

    h.idleCalls[0].fn();
    await settle();
    expect(h.flush).toHaveBeenCalledTimes(1);
  });

  it('createApp() 重复调用时启动 flush 仍只调度并触发一次（与 online 监听共用同一幂等守卫）', async () => {
    const h = await loadMain({ idle: 'ric' });

    h.createApp();
    h.createApp();

    expect(h.idleCalls).toHaveLength(1);
    h.idleCalls[0].fn();
    await settle();
    expect(h.flush).toHaveBeenCalledTimes(1);
  });

  it('启动 flush 与 online 回调各上报一次，trigger 分别为 startup / online，且透传 flush 结果', async () => {
    const h = await loadMain({ idle: 'ric' });
    const flushed = { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    h.flush.mockResolvedValue(flushed);

    h.idleCalls[0].fn();
    await settle();

    window.dispatchEvent(new Event('online'));
    await settle();

    expect(h.report.mock.calls).toEqual([
      [flushed, 'startup'],
      [flushed, 'online'],
    ]);
  });

  it('无 requestIdleCallback 时走 setTimeout 兜底，延后到同一 3000ms 上限再触发', async () => {
    vi.useFakeTimers();
    const h = await loadMain({ idle: 'timeout' });

    // 启动兜底只排一个 3000ms 计时器；其它延时（无关代码）不计入
    const startupTimers = h.timeoutSpy.mock.calls.filter(([, ms]) => ms === 3000);
    expect(startupTimers).toHaveLength(1);
    expect(h.flush).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2999);
    expect(h.flush).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(h.flush).toHaveBeenCalledTimes(1);
  });

  it('flushOfflineProgress reject 时启动与 online 两处都不产生 unhandled rejection，也不上报', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const h = await loadMain({ idle: 'ric' });
      h.flush.mockRejectedValue(new Error('boom'));

      h.idleCalls[0].fn();
      window.dispatchEvent(new Event('online'));
      await settle();
      // 留一个宏任务，让 Node 有机会派发 unhandledRejection
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).toEqual([]);
      expect(h.flush).toHaveBeenCalledTimes(2);
      expect(h.report).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
