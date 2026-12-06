import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type VibrateMock = ReturnType<typeof vi.fn>;

// 每个用例重新加载模块，拿到干净的节流状态
let haptic: typeof import('@/utils/haptics').haptic;
let isHapticsEnabled: typeof import('@/utils/haptics').isHapticsEnabled;
let setHapticsEnabled: typeof import('@/utils/haptics').setHapticsEnabled;

beforeEach(async () => {
  vi.resetModules();
  ({ haptic, isHapticsEnabled, setHapticsEnabled } = await import('@/utils/haptics'));
});

function mockVibrate(): VibrateMock {
  const fn = vi.fn();
  Object.defineProperty(navigator, 'vibrate', { value: fn, configurable: true });
  return fn;
}

describe('utils/haptics', () => {
  let vibrate: VibrateMock;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vibrate = mockVibrate();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
  });

  it('默认开启', () => {
    expect(isHapticsEnabled()).toBe(true);
  });

  it('light = 短震，error = 三段式长震', () => {
    haptic('light');
    haptic('error');
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(vibrate).toHaveBeenNthCalledWith(1, 12);
    expect(vibrate).toHaveBeenNthCalledWith(2, [40, 60, 40, 60, 40]);
  });

  it('同一档位 60ms 内只触发一次（连点不嗡嗡响）', () => {
    haptic('light');
    haptic('light');
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61);
    haptic('light');
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('不同档位互不节流', () => {
    haptic('light');
    haptic('medium');
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('关闭后不再震动，重新打开恢复', () => {
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    haptic('heavy');
    expect(vibrate).not.toHaveBeenCalled();

    setHapticsEnabled(true);
    haptic('heavy');
    expect(vibrate).toHaveBeenCalledWith(48);
  });

  it('浏览器不支持 vibrate 时静默跳过', () => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(() => haptic('success')).not.toThrow();
  });

  it('vibrate 抛异常时不向上冒泡', () => {
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        throw new Error('blocked');
      },
      configurable: true,
    });
    expect(() => haptic('success')).not.toThrow();
  });
});
