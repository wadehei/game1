import { describe, it, expect } from 'vitest';
import { ART, artKeys, getArt, hasArt, tokenize } from '@/utils/gameArt';
import { COUNT_ICONS } from '@/composables/useMathEngine';
import { THEMES } from '@/composables/useMatch3Engine';
import { MEMORY_EMOJIS } from '@/pages/memory/useMemoryGame';
import { PADS } from '@/pages/simon/useSimonGame';
import { SYMBOLS_4, SYMBOLS_6 } from '@/pages/sudoku/symbols';
import { TOYS } from '@/pages/claw/useClawGame';

/**
 * 美术统一层回归：
 * 逻辑层只产 emoji，渲染层按 utils/gameArt 的表换成插画。
 * 这里守住三件事——表本身干净、查表/切词的行为稳定、各游戏内容池都有插画。
 */

/**
 * 插画内联进页面后，宿主元素的 textContent 必须与原文逐字节相同——
 * 数独 e2e 就是拿 .cell 的 textContent 原样去比对符号盘的（不 trim）。
 * 所以 SVG 片段的标签之间、首尾都不能有空白（innerHTML 里的空白会成为文本节点）。
 */
const expectCompact = (svg: string, label: string): void => {
  expect(svg, label).not.toMatch(/>\s+</);
  expect(svg, label).toBe(svg.trim());
};

describe('gameArt 插画表', () => {
  it('每条插画都是可直接内联的图形片段：无 <svg> 外壳、无 NaN/undefined 坐标', () => {
    const keys = artKeys();
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) {
      const entry = ART[key];
      expect(entry.svg, key).not.toMatch(/<svg/i);
      expect(entry.svg, key).not.toMatch(/NaN|undefined/);
      expect(entry.svg.length, key).toBeGreaterThan(20);
      expect(entry.viewBox, key).toMatch(/^0 0 \d+ \d+$/);
      expectCompact(entry.svg, key);
      for (const [name, svg] of Object.entries(entry.variant || {})) {
        expect(svg, `${key}/${name}`).not.toMatch(/NaN|undefined/);
        expectCompact(svg, `${key}/${name}`);
      }
    }
  });

  it('描出来的图不含文字节点', () => {
    for (const key of artKeys()) expect(ART[key].svg, key).not.toMatch(/<text|<title/i);
  });

  it('key 不带变体选择符（查表前统一去掉 FE0F）', () => {
    for (const key of artKeys()) expect(key).not.toContain('\uFE0F');
  });

  it('带不带变体选择符查到同一张图', () => {
    expect(getArt('⭐️')?.svg).toBe(getArt('⭐')?.svg);
    expect(hasArt('❤️')).toBe(true);
    expect(hasArt('❤')).toBe(true);
    expect(getArt('1️⃣')?.svg).toBe(getArt('1⃣')?.svg);
  });

  it('变体：指定表情取对应图，未知变体退回默认图', () => {
    const idle = getArt('👾');
    const happy = getArt('👾', 'happy');
    expect(idle).not.toBeNull();
    expect(happy?.svg).not.toBe(idle?.svg);
    expect(getArt('👾', ' angry ')?.svg).toBe(idle?.svg);
    // 地鼠被敲中切到晕眩脸
    expect(getArt('🐹', 'dizzy')?.svg).not.toBe(getArt('🐹')?.svg);
    // 没有变体的插画，传了变体也不受影响
    expect(getArt('⭐', 'dizzy')?.svg).toBe(getArt('⭐')?.svg);
  });

  it('没有插画的 emoji 返回 null / false', () => {
    expect(getArt('🕵️')).toBeNull();
    expect(hasArt('🕵️')).toBe(false);
    expect(getArt('abc')).toBeNull();
  });
});

describe('tokenize：把文字切成「插画 / 普通文字」片段', () => {
  const shape = (text: string, variant?: string): Array<[boolean, string]> =>
    tokenize(text, variant).map((t) => [t.art !== null, t.text]);

  it('纯插画串逐个切开，原文原样保留', () => {
    const tokens = tokenize('❤️❤️❤️');
    expect(tokens.map((t) => t.text)).toEqual(['❤️', '❤️', '❤️']);
    expect(tokens.every((t) => t.art !== null)).toBe(true);
    expect(shape('⭐')).toEqual([[true, '⭐']]);
  });

  it('插画与文字混排：文字片段（含空格）逐字保留', () => {
    expect(shape('⏱️ 2 秒')).toEqual([
      [true, '⏱️'],
      [false, ' 2 秒'],
    ]);
    expect(shape('奖励: +10 ⭐')).toEqual([
      [false, '奖励: +10 '],
      [true, '⭐'],
    ]);
    expect(shape('🔥连击 ×3')).toEqual([
      [true, '🔥'],
      [false, '连击 ×3'],
    ]);
  });

  it('辅助平面 emoji（占两个码元）后面还有文字和插画时，切片位置不串位', () => {
    expect(shape('🎉 太棒了 ⭐')).toEqual([
      [true, '🎉'],
      [false, ' 太棒了 '],
      [true, '⭐'],
    ]);
    expect(shape('👾🔥🧒')).toEqual([
      [true, '👾'],
      [true, '🔥'],
      [true, '🧒'],
    ]);
  });

  it('没有插画的 emoji 留在文字里，不打断前后的普通文字', () => {
    expect(shape('🕵️ 平民')).toEqual([[false, '🕵️ 平民']]);
    expect(shape('🦄x🕵️y')).toEqual([
      [true, '🦄'],
      [false, 'x🕵️y'],
    ]);
  });

  it('纯文字 / 数字 / 空串不受影响', () => {
    expect(shape('12/30')).toEqual([[false, '12/30']]);
    expect(shape('58s')).toEqual([[false, '58s']]);
    expect(shape('')).toEqual([]);
  });

  it('键帽数字（数字 + FE0F + 20E3）能命中', () => {
    expect(shape('2️⃣')).toEqual([[true, '2️⃣']]);
  });

  it('ZWJ 组合序列 / 带肤色修饰的 emoji：成员都不替换，整段留作文字', () => {
    // ❤️‍🔥 的两个成员都有插画，但拆开画就不是「着火的心」了
    expect(shape('❤️‍🔥')).toEqual([[false, '❤️‍🔥']]);
    expect(shape('🧒🏽')).toEqual([[false, '🧒🏽']]);
    // 前后紧挨着的独立 emoji 照常替换
    expect(shape('⭐❤️‍🔥⭐')).toEqual([
      [true, '⭐'],
      [false, '❤️‍🔥'],
      [true, '⭐'],
    ]);
  });

  it('variant 透传给每个插画 token', () => {
    const tokens = tokenize('👾', 'shake');
    expect(tokens[0].art?.svg).toBe(getArt('👾', 'shake')?.svg);
  });

  it('反复调用结果一致（全局正则的 lastIndex 已复位）', () => {
    expect(shape('⭐-⭐')).toEqual(shape('⭐-⭐'));
    expect(shape('⭐')).toEqual([[true, '⭐']]);
  });
});

describe('游戏内容池都有插画', () => {
  // 新增 emoji 没配插画时页面不会报错，只是悄悄退回系统 emoji——所以在这里亮红
  const pools: Array<[string, string[]]> = [
    ['数学数数物件', COUNT_ICONS],
    ['抓娃娃机奖品', TOYS],
    ['数独 4×4', SYMBOLS_4],
    ['数独 6×6', SYMBOLS_6],
    ['记忆翻牌', MEMORY_EMOJIS],
    ['音乐记忆色块', PADS.map((p) => p.emoji)],
    ...THEMES.map((theme, i): [string, string[]] => [`消消乐主题 ${i}`, theme]),
  ];

  it.each(pools)('%s', (_name, pool) => {
    for (const emoji of pool) expect(hasArt(emoji), emoji).toBe(true);
  });
});
