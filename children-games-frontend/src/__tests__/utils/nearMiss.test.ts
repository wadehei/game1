/**
 * 结算「差一点」提示单测
 * 覆盖：接近目标才说 / 差太多保持沉默 / 已达标不提示 / 小数向上取整
 */
import { describe, it, expect } from 'vitest';
import { nearMissGap } from '@/utils/nearMiss';

describe('nearMissGap', () => {
  it('差距在目标 25% 以内时说清差多少', () => {
    expect(nearMissGap(97, 100, '分')).toBe('就差 3 分，再来一次一定行！');
  });

  it('差距超过目标 25% 时保持沉默（避免像打击）', () => {
    expect(nearMissGap(70, 100, '分')).toBe('');
  });

  it('小目标也至少有 3 个单位的宽容度', () => {
    expect(nearMissGap(5, 8, '只')).toBe('就差 3 只，再来一次一定行！');
    expect(nearMissGap(4, 8, '只')).toBe('');
  });

  it('已达标或反超不提示', () => {
    expect(nearMissGap(100, 100, '分')).toBe('');
    expect(nearMissGap(120, 100, '分')).toBe('');
  });

  it('小数差距向上取整（不出现「就差 2.8 分」）', () => {
    expect(nearMissGap(97.2, 100, '分')).toBe('就差 3 分，再来一次一定行！');
  });

  it('非法目标值不抛错', () => {
    expect(nearMissGap(1, Number.NaN, '分')).toBe('');
  });
});
