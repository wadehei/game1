import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Router } from 'vue-router';

/**
 * 进度条是纯视觉反馈，但状态机必须严谨：
 * - 快导航不闪（chunk 已缓存时导航 <100ms，闪现一次反而更吵）
 * - 慢导航能显示、能收尾
 * - 重定向 / 失败 / 异常都不能卡住进度条
 */

type Hook = (...args: unknown[]) => unknown;

interface FakeRouter {
  hooks: {
    beforeEach?: Hook;
    afterEach?: Hook;
    onError?: Hook;
  };
  router: Router;
}

const createFakeRouter = (): FakeRouter => {
  const hooks: FakeRouter['hooks'] = {};
  const router = {
    beforeEach: (fn: Hook) => {
      hooks.beforeEach = fn;
    },
    afterEach: (fn: Hook) => {
      hooks.afterEach = fn;
    },
    onError: (fn: Hook) => {
      hooks.onError = fn;
    },
  } as unknown as Router;
  return { hooks, router };
};

/** 首次导航（冷启动）会被跳过，测试里先消费掉这一次 */
const skipInitialNavigation = (hooks: FakeRouter['hooks']): void => {
  hooks.beforeEach?.();
};

describe('路由进度条', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('慢导航：延迟 220ms 才显示，导航结束后渐隐', async () => {
    const { installRouteProgress, routeProgressValue, routeProgressVisible } =
      await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);
    skipInitialNavigation(hooks);

    hooks.beforeEach?.();
    // 刚开始不显示，避免快导航闪烁
    expect(routeProgressVisible.value).toBe(false);

    await vi.advanceTimersByTimeAsync(220);
    expect(routeProgressVisible.value).toBe(true);
    expect(routeProgressValue.value).toBeGreaterThan(0);
    expect(routeProgressValue.value).toBeLessThan(1);

    // 等待期间缓慢爬升，但绝不假装完成
    await vi.advanceTimersByTimeAsync(600);
    expect(routeProgressValue.value).toBeLessThanOrEqual(0.9);

    hooks.afterEach?.();
    expect(routeProgressValue.value).toBe(1);

    await vi.advanceTimersByTimeAsync(240);
    expect(routeProgressVisible.value).toBe(false);
    expect(routeProgressValue.value).toBe(0);
  });

  it('快导航：进度条从不出现', async () => {
    const { installRouteProgress, routeProgressVisible } = await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);
    skipInitialNavigation(hooks);

    hooks.beforeEach?.();
    hooks.afterEach?.();
    await vi.advanceTimersByTimeAsync(1000);

    expect(routeProgressVisible.value).toBe(false);
  });

  it('重定向（连续 beforeEach、单次 afterEach）也能正常收尾', async () => {
    const { installRouteProgress, routeProgressVisible, routeProgressValue } =
      await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);
    skipInitialNavigation(hooks);

    hooks.beforeEach?.();
    await vi.advanceTimersByTimeAsync(220);
    expect(routeProgressVisible.value).toBe(true);

    // 守卫重定向：beforeEach 再来一次，不应重置或卡住
    hooks.beforeEach?.();
    hooks.afterEach?.();

    expect(routeProgressValue.value).toBe(1);
    await vi.advanceTimersByTimeAsync(240);
    expect(routeProgressVisible.value).toBe(false);
  });

  it('导航报错时收起，不会永久卡在顶部', async () => {
    const { installRouteProgress, routeProgressVisible } = await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);
    skipInitialNavigation(hooks);

    hooks.beforeEach?.();
    await vi.advanceTimersByTimeAsync(220);
    expect(routeProgressVisible.value).toBe(true);

    hooks.onError?.(new Error('chunk load failed'));
    await vi.advanceTimersByTimeAsync(240);
    expect(routeProgressVisible.value).toBe(false);
  });

  it('afterEach 一直不触发时有 15s 兜底', async () => {
    const { installRouteProgress, routeProgressVisible } = await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);
    skipInitialNavigation(hooks);

    hooks.beforeEach?.();
    await vi.advanceTimersByTimeAsync(220);
    expect(routeProgressVisible.value).toBe(true);

    // 没有任何收尾回调，靠安全超时
    await vi.advanceTimersByTimeAsync(15000);
    await vi.advanceTimersByTimeAsync(240);
    expect(routeProgressVisible.value).toBe(false);
  });

  it('冷启动首屏不显示进度条（Splash 已在遮挡）', async () => {
    const { installRouteProgress, routeProgressVisible } = await import('../../router/progress');
    const { hooks, router } = createFakeRouter();
    installRouteProgress(router);

    hooks.beforeEach?.();
    await vi.advanceTimersByTimeAsync(500);
    expect(routeProgressVisible.value).toBe(false);
  });
});
