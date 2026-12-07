import appleSvg from '@/static/images/games/fruit/apple.svg?raw';
import bananaSvg from '@/static/images/games/fruit/banana.svg?raw';
import grapeSvg from '@/static/images/games/fruit/grape.svg?raw';
import orangeSvg from '@/static/images/games/fruit/orange.svg?raw';
import type { ArtDef } from '../prims';
import { INK, circle, ellipse, path, line, group, hl, eyes, face } from '../prims';

/**
 * 食物与计数物件：数学小怪兽的数数物件、快乐连线的动物食物、消消乐水果主题。
 * 接水果游戏已有的 4 个果子直接复用（画布 60×60）。
 */

const file = (svg: string, viewBox = '0 0 60 60'): ArtDef => ({ svg, viewBox });

const strawberry = (): string =>
  path(
    'M40 70 C25 61 13 49 13 35 C13 25 21 19 29.5 21 C34.5 22 38 25.5 40 30 C42 25.5 45.5 22 50.5 21 C59 19 67 25 67 35 C67 49 55 61 40 70 Z',
    '#ff4f6d'
  ) +
  [
    [22, 39],
    [58, 39],
    [20, 49],
    [60, 49],
    [27, 59],
    [53, 59],
    [36, 67],
    [44, 67],
  ]
    .map(([x, y]) => ellipse(x, y, 1.5, 2.3, '#ffe066', { stroke: null }))
    .join('') +
  eyes(40, 40, 14) +
  ellipse(33, 46.5, 3.4, 2.1, '#ff7b9c', { stroke: null, extra: 'opacity="0.55"' }) +
  ellipse(47, 46.5, 3.4, 2.1, '#ff7b9c', { stroke: null, extra: 'opacity="0.55"' }) +
  path('M36.5 45 Q40 49 43.5 45', 'none', { stroke: INK, width: 2 }) +
  path(
    'M40 29 L34 22 L25 24 L29 19 L20 15 L29 14 L28 6 L35 11 L40 4 L45 11 L52 6 L51 14 L60 15 L51 19 L55 24 L46 22 Z',
    '#4cd964',
    { width: 1.8 }
  ) +
  hl(26, 33, 3.4, 5, 24, 0.5);

/** 西瓜切片：三段同底半圆叠出 皮 / 白瓤 / 红瓤 */
const watermelon = (): string =>
  path('M9 57 A31 31 0 0 1 71 57 Z', '#4cd964') +
  path('M13.5 57 A26.5 26.5 0 0 1 66.5 57 Z', '#fff') +
  path('M17 57 A23 23 0 0 1 63 57 Z', '#ff4f6d') +
  [
    [31, 45],
    [40, 36],
    [49, 45],
    [24.5, 51],
    [55.5, 51],
  ]
    .map(([x, y]) => ellipse(x, y, 1.8, 2.6, INK, { stroke: null }))
    .join('');

const peach = (): string =>
  path(
    'M40 21 C49 13 67 21 67 40 C67 56 55 69 40 69 C25 69 13 56 13 40 C13 21 31 13 40 21 Z',
    '#ffb3a7'
  ) +
  path(
    'M40 21 C49 13 67 21 67 40 C67 56 55 69 40 69 C46 60 50 50 48 38 C46.5 30 44 24 40 21 Z',
    '#ff9e8a',
    { stroke: null }
  ) +
  hl(26, 33, 6.5, 9.5, 24, 0.5) +
  path('M40 20 C44 10 54 9 60 12 C56 19 47 22.5 40 20 Z', '#4cd964') +
  face(40, 40, { gap: 15, blushGap: 24, mouth: 46 });

const pineapple = (): string =>
  path('M40 28 L32.5 5 L39 13.5 L42.5 3 L46 13.5 L56 6 L47 28 Z', '#4cd964') +
  ellipse(40, 50, 18, 23, '#ffb03d') +
  [
    [34, 38],
    [46, 38],
    [28, 46],
    [40, 46],
    [52, 46],
    [32, 55],
    [44, 55],
    [37, 63],
    [48, 62],
  ]
    .map(([x, y]) =>
      line(
        `M${x - 2.6} ${y - 2.6} L${x + 2.6} ${y + 2.6} M${x + 2.6} ${y - 2.6} L${x - 2.6} ${y + 2.6}`,
        1.5,
        '#e08a1f'
      )
    )
    .join('') +
  hl(30, 40, 3.6, 6, 22, 0.45);

const carrot = (): string =>
  ellipse(33, 17.5, 5, 11, '#4cd964', { extra: 'transform="rotate(-26 33 17.5)"' }) +
  ellipse(40, 13.5, 5, 12, '#5ee075') +
  ellipse(47, 17.5, 5, 11, '#4cd964', { extra: 'transform="rotate(26 47 17.5)"' }) +
  path('M40 73 C31 60 26.5 42 28.5 31 C34 24.5 46 24.5 51.5 31 C53.5 42 49 60 40 73 Z', '#ff8a3d') +
  line('M31 50 L37.5 51.5 M42.5 58 L48 56.5 M33.5 61 L38 62.5', 1.6) +
  face(40, 35, { gap: 12, blushGap: 20, mouth: 40, w: 6 }) +
  hl(32, 30, 3, 4.5, 20, 0.5);

const cheese = (): string =>
  path('M9 45 L38 20 L71 37 V60 H9 Z', '#ffe066') +
  path('M9 45 L38 20 L71 37 L65.5 40.5 L38 27.5 L14.5 48 Z', '#fff3a8', { stroke: null }) +
  line('M9 45 L38 27.5 L71 37', 1.8) +
  circle(27, 50, 5.5, '#f5c93d', { width: 1.8 }) +
  circle(45, 50, 4, '#f5c93d', { width: 1.8 }) +
  circle(59, 52, 3, '#f5c93d', { width: 1.8 }) +
  circle(37, 39, 2.6, '#f5c93d', { width: 1.8 });

/** 骨头：两端各两个圆头，单一路径描出整体轮廓 */
const bone = (): string =>
  group(
    path(
      'M22 25 A7.5 7.5 0 0 1 28.35 36.5 L51.65 36.5 A7.5 7.5 0 1 1 58 40 A7.5 7.5 0 1 1 51.65 43.5 L28.35 43.5 A7.5 7.5 0 0 1 22 55 A7.5 7.5 0 0 1 22 40 A7.5 7.5 0 0 1 22 25 Z',
      '#fff'
    ) + hl(52, 29, 3.2, 2, -20, 0.8),
    'rotate(-30 40 40)'
  );

const fish = (): string =>
  circle(15, 20, 2.6, '#bfe3ff', { width: 1.6 }) +
  circle(20.5, 13, 1.8, '#bfe3ff', { width: 1.6 }) +
  path('M56 40 C56 40 66 27 74 25 C71 32 71 48 74 55 C66 53 56 40 56 40 Z', '#3a8fd9') +
  path('M33 24.5 C36 15 46 14 50 23.5 Z', '#3a8fd9') +
  path('M36 57 C40 63 48 62 50 56.5 Z', '#3a8fd9') +
  ellipse(38, 40, 24, 18, '#5aa9ff') +
  line('M41 29.5 C45 34 45 46 41 50.5 M49.5 30.5 C53 35 53 45 49.5 49.5', 1.6) +
  eyes(38, 37, 0, 3.6) +
  path('M15.5 44.5 Q18.5 47 21.5 44.5', 'none', { stroke: INK, width: 1.8 }) +
  hl(28, 31.5, 6, 3.2, -24, 0.5);

const chick = (): string =>
  line('M33 66 V73 M28.5 73 H37.5 M47 66 V73 M42.5 73 H51.5', 2.6, '#ff9f2e') +
  line('M37 21 C36 15 38 12 40 9 M42.5 20.5 C43.5 15 46 13 49.5 11.5', 2) +
  circle(40, 44, 24, '#ffe066') +
  path('M19.5 43.5 C13 50 15 58.5 22.5 59.5 C21.5 54 21.5 49 23.5 44.5 Z', '#ffd23d') +
  path('M60.5 43.5 C67 50 65 58.5 57.5 59.5 C58.5 54 58.5 49 56.5 44.5 Z', '#ffd23d') +
  path('M34.5 45.5 L40 41 L45.5 45.5 L40 51 Z', '#ff9f2e', { width: 1.8 }) +
  eyes(40, 37, 15) +
  ellipse(31.5, 44, 3.6, 2.2, '#ff7b9c', { stroke: null, extra: 'opacity="0.55"' }) +
  ellipse(48.5, 44, 3.6, 2.2, '#ff7b9c', { stroke: null, extra: 'opacity="0.55"' }) +
  hl(29.5, 29.5, 5.5, 3.4, -35, 0.6);

const balloon = (): string =>
  line('M40 62 C33 67 47 71 40 77', 2) +
  path('M35.5 56.5 L40 63.5 L44.5 56.5 Z', '#e0405f') +
  ellipse(40, 34, 20, 24, '#ff5a7a') +
  hl(32, 23.5, 5.5, 8, 26, 0.55) +
  face(40, 35, { gap: 14, blushGap: 23, mouth: 41 });

const cupcake = (): string =>
  path('M21 45 H59 L55.5 70 H24.5 Z', '#ff8fab') +
  line('M28.5 45 L27 70 M35.5 45 L35 70 M44.5 45 L45 70 M51.5 45 L53 70', 1.6) +
  path('M18 46 C13 35 24 26 33 33 C34 20 50 20 50 32 C60 25 69 36 62 46 Z', '#fff3d6') +
  circle(41, 20.5, 5.5, '#ff4f6d') +
  face(40, 38.5, { gap: 13, blushGap: 21, mouth: 43, w: 6 }) +
  hl(27, 35, 3.4, 2.2, -25, 0.7);

const chestnut = (): string =>
  path(
    'M40 72 C27 64 19 52 21 40 C22 28 30 21 40 21 C50 21 58 28 59 40 C61 52 53 64 40 72 Z',
    '#a86b3c'
  ) +
  path('M20.5 40 C21 26 59 26 59.5 40 C50 33.5 30 33.5 20.5 40 Z', '#d9a066') +
  hl(30.5, 50, 4.2, 6.5, 22, 0.4) +
  face(40, 50, { gap: 13, blushGap: 21, mouth: 55.5, w: 6 });

/**
 * 消消乐数字方块：粗体数字（白字深描边），代替系统键帽 emoji。
 * 数字用笔画描出来而不用 <text>：字体各平台长相不一，而且 <text> 里的字符
 * 会混进宿主元素的 textContent（'2⃣' 读出来变成 '22⃣'）。
 */
const DIGITS: Record<string, string> = {
  '0': 'M40 20 Q29 20 29 40 Q29 60 40 60 Q51 60 51 40 Q51 20 40 20 Z',
  '1': 'M31 30 L42 20 L42 60',
  '2': 'M29 30 Q29 20 40 20 Q51 20 51 30 Q51 39 31 60 L52 60',
  '3': 'M30 28 Q30 20 40 20 Q50 20 50 29 Q50 38 40 38 Q51 38 51 48 Q51 60 40 60 Q30 60 29 51',
  '4': 'M46 60 L46 20 L28 47 L54 47',
  '5': 'M51 21 L31 21 L30 37 Q36 34 41 34 Q51 34 51 46 Q51 60 40 60 Q30 60 29 52',
};

const keycap = (d: string): ArtDef => ({
  svg: line(DIGITS[d], 15) + line(DIGITS[d], 9.5, '#fff'),
});

export const foodArt: Record<string, ArtDef> = {
  '🍎': file(appleSvg),
  '🍌': file(bananaSvg),
  '🍇': file(grapeSvg),
  '🍊': file(orangeSvg),
  '🍓': strawberry(),
  '🍉': watermelon(),
  '🍑': peach(),
  '🍍': pineapple(),
  '🥕': carrot(),
  '🧀': cheese(),
  '🦴': bone(),
  '🐟': fish(),
  '🐥': chick(),
  '🎈': balloon(),
  '🧁': cupcake(),
  '🌰': chestnut(),
  '0⃣': keycap('0'),
  '1⃣': keycap('1'),
  '2⃣': keycap('2'),
  '3⃣': keycap('3'),
  '4⃣': keycap('4'),
  '5⃣': keycap('5'),
};
