import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

/**
 * P4-STRUCT-01：回传调度与上报从 main.ts 搬到独立模块后的行为契约。
 * 只 mock 底层 sync 与遥测，调度器本身用真实实现。
 */
vi.mock('../../utils/offlineProgressSync', () => ({
  flushOfflineProgress: vi.fn(() => Promise.resolve({ items: [] })),
  isOfflineFlushInFlight: vi.fn(() => false),
}));
vi.mock('../../utils/offlineFlushTelemetry', () => ({
  reportOfflineFlush: vi.fn(() => Promise.resolve()),
}));

type IdleEntry = { fn: () => void; options?: IdleRequestOptions };

/** 每次 load 重新 import 调度器，拿到全新的模块级幂等守卫 */
let onlineListeners: EventListenerOrEventListenerObject[] = [];

function defineRequestIdleCallback(value: unknown): void {
  Object.defineProperty(window, 'requestIdleCallback', {
    configurable: true,
    writable: true,
    value,
  });
}

async function loadScheduler(options: { idle: 'ric' | 'timeout' }) {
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

  const timeoutSpy = vi.spyOn(window, 'setTimeout');
  const originalAddEventListener = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
    if (type === 'online') onlineListeners.push(listener as EventListenerOrEventListenerObject);
    originalAddEventListener(type, listener, opts);
  });

  vi.resetModules();
  const scheduler = await import('../../utils/offlineFlushScheduler');
  const sync = await import('../../utils/offlineProgressSync');
  const telemetry = await import('../../utils/offlineFlushTelemetry');
  return {
    ...scheduler,
    flush: vi.mocked(sync.flushOfflineProgress),
    inFlight: vi.mocked(sync.isOfflineFlushInFlight),
    report: vi.mocked(telemetry.reportOfflineFlush),
    idleCalls,
    timeoutSpy,
    onlineListeners,
  };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  for (const listener of onlineListeners) window.removeEventListener('online', listener);
  onlineListeners = [];
  // jsdom 下 window === globalThis：先还原 spy，再卸载 fake timers
  vi.restoreAllMocks();
  vi.useRealTimers();
  defineRequestIdleCallback(undefined);
});

describe('offlineFlushScheduler：安装触发点（app 级幂等）', () => {
  it('重复 install 时 online 监听与启动调度都只注册一次；online 回调触发一次 flush', async () => {
    const h = await loadScheduler({ idle: 'ric' });

    h.installOfflineFlushTriggers();
    h.installOfflineFlushTriggers();
    h.installOfflineFlushTriggers();

    expect(h.onlineListeners).toHaveLength(1);
    expect(h.idleCalls).toHaveLength(1);

    (h.onlineListeners[0] as EventListener)(new Event('online'));
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(1);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report.mock.calls[0][1]).toBe('online');
  });

  it('启动经 requestIdleCallback 延后（timeout=3000），空闲前不 flush；触发后上报 startup', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    h.installOfflineFlushTriggers();

    expect(h.idleCalls).toHaveLength(1);
    expect(h.idleCalls[0].options).toEqual({ timeout: 3000 });
    expect(h.flush).not.toHaveBeenCalled();

    h.idleCalls[0].fn();
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(1);
    expect(h.report.mock.calls[0][1]).toBe('startup');
  });

  it('无 requestIdleCallback 时走 setTimeout 3000ms 兜底', async () => {
    vi.useFakeTimers();
    const h = await loadScheduler({ idle: 'timeout' });
    h.installOfflineFlushTriggers();

    const startupTimers = h.timeoutSpy.mock.calls.filter(([, ms]) => ms === 3000);
    expect(startupTimers).toHaveLength(1);
    expect(h.flush).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2999);
    expect(h.flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(h.flush).toHaveBeenCalledTimes(1);
  });

  it('flush reject 时启动与 online 都不产生 unhandled rejection，也不上报', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const h = await loadScheduler({ idle: 'ric' });
      h.flush.mockRejectedValue(new Error('boom'));
      h.installOfflineFlushTriggers();

      h.idleCalls[0].fn();
      window.dispatchEvent(new Event('online'));
      await settle();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).toEqual([]);
      expect(h.flush).toHaveBeenCalledTimes(2);
      expect(h.report).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('P4 上报口径：一次回传只有真正发起者上报一条', () => {
  it('① 首页先发起、启动随后加入：只 1 次 POST，只 1 条上报，trigger=home', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    const result = { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    let release: ((r: typeof result) => void) | undefined;
    const run = new Promise<typeof result>((resolve) => {
      release = resolve;
    });
    h.flush.mockReturnValueOnce(run).mockReturnValueOnce(run);
    h.inFlight.mockReturnValueOnce(false).mockReturnValueOnce(true);
    h.installOfflineFlushTriggers();

    const homeRun = h.triggerOfflineFlush('home'); // 发起者
    h.idleCalls[0].fn(); // 启动加入同一次
    release?.(result);
    await Promise.all([homeRun]);
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(2);
    // 加入者拿到的是同一次运行（真实 sync 里 single-flight → 只有 1 次 POST）
    expect(h.flush.mock.results.every((r) => r.value === result)).toBe(true);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report).toHaveBeenCalledWith(result, 'home');
  });

  it('② 启动先发起、首页随后加入：只 1 条上报，trigger=startup', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    const result = { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    let release: ((r: typeof result) => void) | undefined;
    const run = new Promise<typeof result>((resolve) => {
      release = resolve;
    });
    h.flush.mockReturnValueOnce(run).mockReturnValueOnce(run);
    h.inFlight.mockReturnValueOnce(false).mockReturnValueOnce(true);
    h.installOfflineFlushTriggers();

    h.idleCalls[0].fn(); // 启动发起
    const homeRun = h.triggerOfflineFlush('home'); // 首页加入
    release?.(result);
    await Promise.all([homeRun]);
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(2);
    expect(h.flush.mock.results.every((r) => r.value === result)).toBe(true);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report).toHaveBeenCalledWith(result, 'startup');
  });

  it('③ online 在回传进行中加入：不上报第二条', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    const result = { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    let release: ((r: typeof result) => void) | undefined;
    const run = new Promise<typeof result>((resolve) => {
      release = resolve;
    });
    h.flush.mockReturnValueOnce(run).mockReturnValueOnce(run);
    h.inFlight.mockReturnValueOnce(false).mockReturnValueOnce(true);
    h.installOfflineFlushTriggers();

    const homeRun = h.triggerOfflineFlush('home');
    window.dispatchEvent(new Event('online')); // 加入
    release?.(result);
    await Promise.all([homeRun]);
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(2);
    expect(h.flush.mock.results.every((r) => r.value === result)).toBe(true);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report.mock.calls[0][1]).toBe('home');
  });

  it('④ 三次触发只有一个发起者上报', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    const result = { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    let release: ((r: typeof result) => void) | undefined;
    const run = new Promise<typeof result>((resolve) => {
      release = resolve;
    });
    // 首页发起，启动与 online 加入；再加一次 home 直调也加入
    h.flush.mockReturnValue(run);
    h.inFlight.mockReturnValueOnce(false).mockReturnValue(true);
    h.installOfflineFlushTriggers();

    const homeRun = h.triggerOfflineFlush('home');
    h.idleCalls[0].fn();
    window.dispatchEvent(new Event('online'));
    const anotherHomeRun = h.triggerOfflineFlush('home');
    release?.(result);
    await Promise.all([homeRun, anotherHomeRun]);
    await settle();

    expect(h.flush).toHaveBeenCalledTimes(4);
    expect(h.flush.mock.results.every((r) => r.value === result)).toBe(true);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.report.mock.calls[0][1]).toBe('home');
  });

  it('triggerOfflineFlush 自身永不 reject（回传或上报失败都被吞掉）', async () => {
    const h = await loadScheduler({ idle: 'ric' });
    h.flush.mockRejectedValueOnce(new Error('network'));
    await expect(h.triggerOfflineFlush('home')).resolves.toBeUndefined();
    expect(h.report).not.toHaveBeenCalled();

    h.report.mockRejectedValueOnce(new Error('telemetry'));
    await expect(h.triggerOfflineFlush('online')).resolves.toBeUndefined();
  });
});
