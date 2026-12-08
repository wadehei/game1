import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Router } from 'vue-router';
import { installChunkErrorHandler, isChunkLoadError } from '../../router/chunkError';
import { pendingConfirm, settleConfirm } from '../../utils/confirmBus';

type Hook = (...args: unknown[]) => unknown;

const createFakeRouter = (): { hooks: { onError?: Hook }; router: Router } => {
  const hooks: { onError?: Hook } = {};
  const router = {
    onError: (fn: Hook) => {
      hooks.onError = fn;
    },
  } as unknown as Router;
  return { hooks, router };
};

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('isChunkLoadError', () => {
  it('识别各家浏览器的动态导入失败文案', () => {
    expect(
      isChunkLoadError('Failed to fetch dynamically imported module: /assets/js/index.js')
    ).toBe(true);
    expect(isChunkLoadError('Importing a module script failed.')).toBe(true);
    expect(isChunkLoadError('Loading chunk 12 failed.')).toBe(true);
    expect(isChunkLoadError('Failed to load module script: Expected a JavaScript module')).toBe(
      true
    );
  });

  it('普通业务错误不误判', () => {
    expect(isChunkLoadError('Cannot read properties of undefined')).toBe(false);
    expect(isChunkLoadError('Request failed with status code 500')).toBe(false);
  });
});

describe('chunk 加载失败兜底', () => {
  beforeEach(() => {
    settleConfirm(false);
  });

  afterEach(() => {
    settleConfirm(false);
    vi.restoreAllMocks();
  });

  it('chunk 失败时弹「再试一次」，确认后整页重载', async () => {
    const reload = vi.fn();
    const { hooks, router } = createFakeRouter();
    installChunkErrorHandler(router, reload);

    hooks.onError?.(new Error('Failed to fetch dynamically imported module: /assets/js/x.js'));
    expect(pendingConfirm.value?.title).toBe('加载失败了');

    settleConfirm(true);
    await flush();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('用户选择「先不玩」时不重载', async () => {
    const reload = vi.fn();
    const { hooks, router } = createFakeRouter();
    installChunkErrorHandler(router, reload);

    hooks.onError?.(new Error('Importing a module script failed.'));
    settleConfirm(false);
    await flush();

    expect(reload).not.toHaveBeenCalled();
  });

  it('非 chunk 错误不打扰用户', () => {
    const { hooks, router } = createFakeRouter();
    installChunkErrorHandler(router, vi.fn());

    hooks.onError?.(new Error('some random runtime error'));
    expect(pendingConfirm.value).toBeNull();
  });

  it('弹框未处理时重复报错不会叠出多个框', () => {
    const { hooks, router } = createFakeRouter();
    installChunkErrorHandler(router, vi.fn());

    const error = new Error('Failed to fetch dynamically imported module');
    hooks.onError?.(error);
    const first = pendingConfirm.value;
    hooks.onError?.(error);

    expect(pendingConfirm.value).toBe(first);
  });
});
