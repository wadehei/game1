import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { floatText, shake, pop, confettiBurst } from '@/utils/fx';

describe('utils/fx', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('floatText', () => {
    it('在定位容器内按坐标生成飘字，并在结束后自动移除', () => {
      const box = document.createElement('div');
      box.style.position = 'relative';
      document.body.appendChild(box);

      floatText(box, 120, 80, '+1', { color: '#ffd166', size: 26, duration: 500, rise: 40 });

      const el = box.querySelector<HTMLElement>('.fx-float');
      expect(el).not.toBeNull();
      expect(el?.textContent).toBe('+1');
      expect(el?.style.left).toBe('120px');
      expect(el?.style.top).toBe('80px');
      expect(el?.style.color).toBe('rgb(255, 209, 102)');
      expect(el?.style.fontSize).toBe('26px');
      expect(el?.style.animationDuration).toBe('500ms');
      expect(el?.style.getPropertyValue('--fx-rise')).toBe('-40px');

      vi.advanceTimersByTime(600);
      expect(box.querySelector('.fx-float')).toBeNull();
    });

    it('容器未定位时退回视口坐标（fixed）', () => {
      const box = document.createElement('div'); // position: static
      document.body.appendChild(box);
      floatText(box, 10, 20, '好耶');
      const el = box.querySelector<HTMLElement>('.fx-float');
      expect(el?.style.position).toBe('fixed');
    });

    it('容器或文字为空时什么都不做', () => {
      expect(() => floatText(null, 0, 0, '+1')).not.toThrow();
      const box = document.createElement('div');
      floatText(box, 0, 0, '');
      expect(box.children.length).toBe(0);
    });

    it('关键帧样式只注入一次', () => {
      const box = document.createElement('div');
      document.body.appendChild(box);
      floatText(box, 0, 0, 'a');
      floatText(box, 0, 0, 'b');
      expect(document.querySelectorAll('#game-fx-keyframes').length).toBe(1);
    });
  });

  describe('shake / pop', () => {
    it('shake 加上抖动类，动画结束或超时后清掉', () => {
      const el = document.createElement('div');
      document.body.appendChild(el);
      shake(el);
      expect(el.classList.contains('fx-shake')).toBe(true);

      el.dispatchEvent(new Event('animationend'));
      expect(el.classList.contains('fx-shake')).toBe(false);
    });

    it('strong 档用重晃类', () => {
      const el = document.createElement('div');
      shake(el, 'strong');
      expect(el.classList.contains('fx-shake-strong')).toBe(true);
    });

    it('动画被跳过时 700ms 兜底清除，避免卡在位移状态', () => {
      const el = document.createElement('div');
      shake(el, 'strong');
      vi.advanceTimersByTime(710);
      expect(el.classList.contains('fx-shake-strong')).toBe(false);
    });

    it('pop 设置缩放变量并加上弹跳类', () => {
      const el = document.createElement('div');
      pop(el, 1.3);
      expect(el.style.getPropertyValue('--fx-pop-scale')).toBe('1.3');
      expect(el.classList.contains('fx-pop')).toBe(true);
    });

    it('元素为空时安全忽略', () => {
      expect(() => shake(null)).not.toThrow();
      expect(() => pop(undefined)).not.toThrow();
    });
  });

  describe('confettiBurst', () => {
    it('无 Canvas 实现的测试环境（jsdom）直接跳过，不产生覆盖层', () => {
      confettiBurst({ origin: 'center' });
      expect(document.querySelectorAll('canvas').length).toBe(0);
    });
  });
});
