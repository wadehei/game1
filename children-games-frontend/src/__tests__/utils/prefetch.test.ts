import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Router } from 'vue-router';

/**
 * 预取必须满足两条硬约束：
 * 1. 同一路由不重复请求（省流 + 不加重服务端/浏览器负担）
 * 2. 预取失败绝不影响正常导航（失败后还要允许下次重试）
 */

type Loader = () => Promise<unknown>;

const makeRouter = (loaders: Record<string, Loader | undefined>): Router =>
  ({
    resolve: ({ name }: { name: string }) => ({
      matched: [{ components: loaders[name] ? { default: loaders[name] } : {} }],
    }),
  }) as unknown as Router;

/** 让已 resolve 的 Promise 链跑完 */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const setConnection = (value: unknown): void => {
  Object.defineProperty(navigator, 'connection', { value, configurable: true });
};

describe('prefetchRoute', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // 清掉 navigator.connection，避免污染后续用例
    Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true });
  });

  it('同一路由只请求一次', async () => {
    const { setPrefetchRouter, prefetchRoute } = await import('../../utils/prefetch');
    const loader = vi.fn(async () => ({}));
    setPrefetchRouter(makeRouter({ Memory: loader }));

    prefetchRoute('Memory', { force: true });
    prefetchRoute('Memory', { force: true });
    await flush();
    prefetchRoute('Memory', { force: true });
    await flush();

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('并发触发会被合并（loader 尚未返回时第二次不重复调用）', async () => {
    const { setPrefetchRouter, prefetchRoute } = await import('../../utils/prefetch');
    let release: (() => void) | undefined;
    const loader = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          release = () => resolve({});
        })
    );
    setPrefetchRouter(makeRouter({ Fruit: loader }));

    prefetchRoute('Fruit', { force: true });
    prefetchRoute('Fruit', { force: true });
    expect(loader).toHaveBeenCalledTimes(1);

    release?.();
    await flush();
    prefetchRoute('Fruit', { force: true });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('省流模式不主动预取，force 时照常预取', async () => {
    setConnection({ saveData: true, effectiveType: '4g' });
    const { setPrefetchRouter, prefetchRoute, shouldPrefetch } =
      await import('../../utils/prefetch');
    const loader = vi.fn(async () => ({}));
    setPrefetchRouter(makeRouter({ Math: loader }));

    expect(shouldPrefetch()).toBe(false);
    prefetchRoute('Math');
    await flush();
    expect(loader).not.toHaveBeenCalled();

    prefetchRoute('Math', { force: true });
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('2G 网络不预取，4G 正常预取', async () => {
    const { shouldPrefetch } = await import('../../utils/prefetch');

    setConnection({ effectiveType: '2g' });
    expect(shouldPrefetch()).toBe(false);

    setConnection({ effectiveType: '4g' });
    expect(shouldPrefetch()).toBe(true);
  });

  it('loader 失败后不缓存失败状态，下次仍会重试', async () => {
    const { setPrefetchRouter, prefetchRoute } = await import('../../utils/prefetch');
    const loader = vi
      .fn<[], Promise<unknown>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({});
    setPrefetchRouter(makeRouter({ Puzzle: loader }));

    prefetchRoute('Puzzle', { force: true });
    await flush();
    prefetchRoute('Puzzle', { force: true });
    await flush();

    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('未知路由名 / 静态组件不会抛错', async () => {
    const { setPrefetchRouter, prefetchRoute } = await import('../../utils/prefetch');
    const router = {
      resolve: () => {
        throw new Error('No match');
      },
    } as unknown as Router;
    setPrefetchRouter(router);

    expect(() => prefetchRoute('NotExist', { force: true })).not.toThrow();
  });

  it('游戏 id 到路由名的映射（含数字后缀）', async () => {
    const { gameRouteName } = await import('../../utils/prefetch');
    expect(gameRouteName('memory')).toBe('Memory');
    expect(gameRouteName('match3')).toBe('Match3');
    expect(gameRouteName('doudizhu')).toBe('Doudizhu');
  });
});

describe('prefetch3d', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('按游戏 id 预取对应 3D 路由（match3 → Match33D）', async () => {
    const { setPrefetchRouter, prefetch3d } = await import('../../utils/prefetch');
    const loader = vi.fn(async () => ({}));
    setPrefetchRouter(makeRouter({ Match33D: loader }));

    prefetch3d('match3');
    await flush();

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('没有 3D 版的游戏 id 静默跳过', async () => {
    const { setPrefetchRouter, prefetch3d } = await import('../../utils/prefetch');
    const loader = vi.fn(async () => ({}));
    setPrefetchRouter(makeRouter({ Fruit: loader }));

    expect(() => prefetch3d('fruit')).not.toThrow();
    await flush();
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('prefetchOnIdle', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'requestIdleCallback', { value: undefined, configurable: true });
  });

  it('空闲时最多预取 3 个且自动去重', async () => {
    const { setPrefetchRouter, prefetchOnIdle } = await import('../../utils/prefetch');
    const loaders = {
      Memory: vi.fn(async () => ({})),
      Fruit: vi.fn(async () => ({})),
      Math: vi.fn(async () => ({})),
      Brick: vi.fn(async () => ({})),
    };
    setPrefetchRouter(makeRouter(loaders));

    const idle = vi.fn((cb: () => void) => {
      cb();
      return 1;
    });
    Object.defineProperty(window, 'requestIdleCallback', { value: idle, configurable: true });

    prefetchOnIdle(['Memory', 'Memory', 'Fruit', 'Math', 'Brick']);
    await flush();

    expect(loaders.Memory).toHaveBeenCalledTimes(1);
    expect(loaders.Fruit).toHaveBeenCalledTimes(1);
    expect(loaders.Math).toHaveBeenCalledTimes(1);
    expect(loaders.Brick).not.toHaveBeenCalled();
  });
});
