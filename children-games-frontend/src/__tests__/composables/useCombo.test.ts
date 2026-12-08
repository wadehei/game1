import { describe, it, expect } from 'vitest';
import { useCombo } from '../../composables/useCombo';

describe('useCombo', () => {
  it('窗口内连续命中递增', () => {
    const combo = useCombo({ windowMs: 2000 });
    expect(combo.hit(1000)).toBe(1);
    expect(combo.hit(2000)).toBe(2);
    expect(combo.hit(3000)).toBe(3);
    expect(combo.count.value).toBe(3);
  });

  it('超出窗口后从 1 重新计数', () => {
    const combo = useCombo({ windowMs: 2000 });
    combo.hit(1000);
    combo.hit(2000);
    expect(combo.hit(5000)).toBe(1);
  });

  it('窗口边界（正好等于 windowMs）算连击', () => {
    const combo = useCombo({ windowMs: 2500 });
    combo.hit(1000);
    expect(combo.hit(3500)).toBe(2);
  });

  it('reset 后归零，下一次命中从 1 开始', () => {
    const combo = useCombo();
    combo.hit(1000);
    combo.hit(1100);
    combo.reset();
    expect(combo.count.value).toBe(0);
    expect(combo.hit(1200)).toBe(1);
  });
});
