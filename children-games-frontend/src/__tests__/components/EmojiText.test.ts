import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import EmojiText from '@/components/EmojiText.vue';
import { artKeys, getArt } from '@/utils/gameArt';

/**
 * EmojiText：emoji → 统一插画。
 * 关键契约是「视觉换成插画，文字不变」——原 emoji 以隐藏文字保留在 DOM 里，
 * 所以单测的 .text()、读屏、以及靠 textContent 读盘面的 e2e 都不受影响。
 */
describe('EmojiText', () => {
  it('有插画的 emoji：输出内联 SVG，文字内容仍是原 emoji', () => {
    const wrapper = mount(EmojiText, { props: { text: '🐹' } });
    const svg = wrapper.find('svg');
    expect(svg.exists()).toBe(true);
    expect(svg.attributes('viewBox')).toBe('0 0 80 80');
    expect(svg.attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('.game-art-alt').text()).toBe('🐹');
    expect(wrapper.text()).toBe('🐹');
  });

  it('整串就是一个插画时，根节点直接是插画（外面不再包一层），class 透传到根', () => {
    const wrapper = mount(EmojiText, { props: { text: '⭐' }, attrs: { class: 'gate-icon' } });
    expect(wrapper.element.className).toContain('game-art');
    expect(wrapper.element.className).toContain('gate-icon');
  });

  it('全部插画（含变体）：渲染后的 textContent 与原文字逐字节相同', () => {
    // e2e 会拿宿主元素的 textContent 原样比对，SVG 里的空白/文字节点都不能漏进来
    for (const key of artKeys()) {
      const entry = getArt(key);
      const variants = ['', ...Object.keys(entry?.variant || {})];
      for (const variant of variants) {
        const wrapper = mount(EmojiText, { props: { text: key, variant: variant || undefined } });
        expect(wrapper.element.textContent, `${key}/${variant}`).toBe(key);
      }
    }
  });

  it('混排串的 textContent 与原文字逐字节相同', () => {
    // 含辅助平面 emoji（🦄🎉 占两个码元）夹在文字中间、以及多个 emoji 相邻的组合
    for (const text of [
      '⏱️ 2 秒',
      '⭐ 3/5',
      '2️⃣ x3',
      ' 用时 12 秒 · 错 0 次 ',
      '🎉 太棒了 ⭐',
      '🦄x🕵️y⭐',
      '👾🔥🧒',
      '得分 🏆 第 1 名 🥇',
    ]) {
      const wrapper = mount(EmojiText, { props: { text } });
      expect(wrapper.element.textContent).toBe(text);
    }
  });

  it('没有插画的 emoji 原样显示为文字', () => {
    const wrapper = mount(EmojiText, { props: { text: '🕵️' } });
    expect(wrapper.find('svg').exists()).toBe(false);
    expect(wrapper.text()).toBe('🕵️');
  });

  it('插画与文字混排：文字逐字保留，空格不丢', () => {
    const wrapper = mount(EmojiText, { props: { text: '⏱️ 2 秒' } });
    expect(wrapper.findAll('svg')).toHaveLength(1);
    expect(wrapper.text()).toBe('⏱️ 2 秒');
  });

  it('纯文字 / 数字不产生 SVG', () => {
    const wrapper = mount(EmojiText, { props: { text: '12/30' } });
    expect(wrapper.find('svg').exists()).toBe(false);
    expect(wrapper.text()).toBe('12/30');
  });

  it('数字类型的 text 也能渲染', () => {
    const wrapper = mount(EmojiText, { props: { text: 3 } });
    expect(wrapper.text()).toBe('3');
  });

  it('空 text 渲染为空', () => {
    const wrapper = mount(EmojiText, { props: { text: '' } });
    expect(wrapper.find('svg').exists()).toBe(false);
    expect(wrapper.text()).toBe('');
  });

  it('variant 切换表情变体', () => {
    const idle = mount(EmojiText, { props: { text: '👾' } });
    const happy = mount(EmojiText, { props: { text: '👾', variant: 'happy' } });
    expect(idle.find('svg').html()).not.toBe(happy.find('svg').html());
    expect(happy.text()).toBe('👾');
  });

  it('text 变化后随之更新', async () => {
    const wrapper = mount(EmojiText, { props: { text: '❤️❤️❤️' } });
    expect(wrapper.findAll('svg')).toHaveLength(3);
    await wrapper.setProps({ text: '❤️' });
    expect(wrapper.findAll('svg')).toHaveLength(1);
  });
});
