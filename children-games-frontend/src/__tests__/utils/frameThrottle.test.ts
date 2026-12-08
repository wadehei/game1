import { describe, it, expect } from 'vitest';
import { createFrameThrottle } from '../../utils/frameThrottle';

/**
 * 节流器要同时满足三件事：
 * 1. 60Hz 屏一帧不丢（不能把正常设备反而压到 30fps）
 * 2. 120/144Hz 屏稳定压在 60fps 附近
 * 3. 后台切回不补偿性连刷
 */

/** 按给定刷新率生成时间序列 */
const framesAt = (hz: number, seconds: number): number[] => {
  const step = 1000 / hz;
  const out: number[] = [];
  for (let t = 1000; t <= 1000 + seconds * 1000; t += step) out.push(t);
  return out;
};

const countRenders = (throttle: (now: number) => boolean, times: number[]): number =>
  times.reduce((n, t) => n + (throttle(t) ? 1 : 0), 0);

describe('createFrameThrottle', () => {
  it('60Hz 输入几乎不丢帧', () => {
    const throttle = createFrameThrottle(60);
    const renders = countRenders(throttle, framesAt(60, 2));
    // 2 秒应有 ~120 帧，允许 ±2
    expect(renders).toBeGreaterThanOrEqual(118);
    expect(renders).toBeLessThanOrEqual(121);
  });

  it('120Hz 输入被压到约 60fps', () => {
    const throttle = createFrameThrottle(60);
    const renders = countRenders(throttle, framesAt(120, 2));
    // 2 秒目标 ~120 帧
    expect(renders).toBeGreaterThanOrEqual(118);
    expect(renders).toBeLessThanOrEqual(122);
  });

  it('144Hz 输入不会退化成 48fps', () => {
    const throttle = createFrameThrottle(60);
    const renders = countRenders(throttle, framesAt(144, 3));
    // 3 秒目标 180 帧，允许 ±4
    expect(renders).toBeGreaterThanOrEqual(176);
    expect(renders).toBeLessThanOrEqual(184);
  });

  it('长时间挂起后不补偿性连刷', () => {
    const throttle = createFrameThrottle(60);
    throttle(0);
    expect(throttle(5000)).toBe(true); // 恢复后的第一帧
    expect(throttle(5016)).toBe(false); // 不应因为攒了 5 秒就连续狂刷
    expect(throttle(5033)).toBe(true);
  });
});
