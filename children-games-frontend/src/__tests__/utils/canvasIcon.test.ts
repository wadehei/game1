import { describe, it, expect } from 'vitest';
import { getCanvasIcon } from '@/utils/gameArt/canvasIcon';

/**
 * canvas 版插画工具：无插画返回 null；jsdom 里 Image 不会真正解码，
 * 所以「加载完成返回 img」这条由真实浏览器覆盖（对战坦克道具/接水果兜底在用）。
 */
describe('getCanvasIcon', () => {
  it('没有插画的 emoji 恒返回 null', () => {
    expect(getCanvasIcon('🕵️')).toBeNull();
  });

  it('jsdom 下触发加载也不抛错（首次拿不到图返回 null）', () => {
    expect(() => getCanvasIcon('⚡', 48)).not.toThrow();
    expect(getCanvasIcon('⚡', 48)).toBeNull();
  });
});
