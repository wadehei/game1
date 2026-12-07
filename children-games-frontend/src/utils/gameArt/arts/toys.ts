import type { ArtDef } from '../prims';
import { INK, circle, ellipse, rect, path, line, cord, group, eyes, blushes, hl } from '../prims';

/**
 * 抓娃娃机的奖品与爪子（娃娃机 2D 渲染层使用）。
 */

/** 吊钩：顶部挂环 + 钩身 + 尖钩嘴 */
const hook = (): string =>
  circle(40, 8.5, 4.2, 'none', { width: 2.4 }) +
  cord('M40 12 V38 C40 56 33 65 24 64.5 C14.5 64 10 54 13.2 45', '#ffcc33', 7) +
  path('M9.5 48.5 L13.2 36 L17 48.5 Z', '#ffcc33');

const gift = (): string =>
  ellipse(29.5, 22, 8.5, 5.5, '#ffe066', { extra: 'transform="rotate(-24 29.5 22)"' }) +
  ellipse(50.5, 22, 8.5, 5.5, '#ffe066', { extra: 'transform="rotate(24 50.5 22)"' }) +
  rect(12, 36, 56, 32, '#ff5a7a', { rx: 5 }) +
  rect(9, 28, 62, 12, '#ff7a95', { rx: 4 }) +
  rect(35, 28, 10, 40, '#ffe066', { rx: 1.5 }) +
  circle(40, 23.5, 4.8, '#ffcd1f') +
  hl(18, 42, 4, 5, -20, 0.35);

/** 棒棒糖：白糖盘上一圈螺旋 */
const lollipop = (): string =>
  rect(38.1, 44, 3.8, 32, '#fff', { rx: 1.9 }) +
  circle(40, 27, 22, '#fff') +
  path(
    'M40 27 A2.5 2.5 0 0 1 35 27 A7.5 7.5 0 0 1 50 27 A12.5 12.5 0 0 1 25 27 A17.5 17.5 0 0 1 60 27',
    'none',
    { stroke: '#ff5a7a', width: 3.8 }
  ) +
  hl(31, 15.5, 4.5, 2.8, -35, 0.7);

const car = (): string =>
  path(
    'M8 56 V49 C8 43 12 40 18 39 L27 28.5 C29 25.5 33 24 38 24 H46 C52 24 56 26.5 59.5 31 L64.5 38.5 C70 39.5 73 43 73 48 V56 A3 3 0 0 1 70 59 H11 A3 3 0 0 1 8 56 Z',
    '#ff5a7a'
  ) +
  path('M30 30.5 C32 28 35 27 38.5 27 H42 V38 H24.5 Z', '#bfe3ff', { width: 1.8 }) +
  path('M46 27 C50 27 52.5 28.5 55 32 L59 38 H46 Z', '#bfe3ff', { width: 1.8 }) +
  circle(69.5, 51, 2.5, '#ffe066', { stroke: null }) +
  circle(24, 59, 8.5, '#3b3f4a') +
  circle(24, 59, 3.6, '#c9ced6', { stroke: null }) +
  circle(57, 59, 8.5, '#3b3f4a') +
  circle(57, 59, 3.6, '#c9ced6', { stroke: null });

const rainbow = (): string => {
  const bands: Array<[number, string]> = [
    [34, '#ff5a5a'],
    [28.5, '#ff9f2e'],
    [23, '#ffe066'],
    [17.5, '#4cd964'],
    [12, '#5aa9ff'],
    [7, '#b388ff'],
  ];
  return bands
    .map(([r, color], i) =>
      path(
        `M${40 - r} 58 A${r} ${r} 0 0 1 ${40 + r} 58 Z`,
        color,
        i === 0 ? { width: 2.2 } : { stroke: null }
      )
    )
    .join('')
    .concat(path('M6 58 A34 34 0 0 1 74 58', 'none'))
    .concat(
      circle(10, 57, 8.5, '#fff') +
        circle(20, 59.5, 6.5, '#fff') +
        circle(70, 57, 8.5, '#fff') +
        circle(60, 59.5, 6.5, '#fff')
    );
};

/** 圆内 x∈[x1,x2] 的竖条：沿圆弧采样拼多边形，不需要剪贴路径（内联 SVG 的 id 会重复） */
const circleStripe = (
  cx: number,
  cy: number,
  r: number,
  x1: number,
  x2: number,
  fill: string
): string => {
  const yAt = (x: number): number => Math.sqrt(Math.max(0, r * r - (x - cx) * (x - cx)));
  const n = 12;
  let d = '';
  for (let i = 0; i <= n; i += 1) {
    const x = x1 + ((x2 - x1) * i) / n;
    d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${(cy - yAt(x)).toFixed(2)} `;
  }
  for (let i = n; i >= 0; i -= 1) {
    const x = x1 + ((x2 - x1) * i) / n;
    d += `L${x.toFixed(2)} ${(cy + yAt(x)).toFixed(2)} `;
  }
  return path(`${d}Z`, fill, { stroke: null });
};

const candy = (): string =>
  path('M27 40 L8 26 L12.5 40 L8 54 Z', '#ff7bac') +
  path('M53 40 L72 26 L67.5 40 L72 54 Z', '#ff7bac') +
  circle(40, 40, 16.5, '#ff7bac') +
  group(
    circleStripe(40, 40, 16.5, 28.5, 32.5, '#fff') +
      circleStripe(40, 40, 16.5, 37.8, 42.2, '#fff') +
      circleStripe(40, 40, 16.5, 47.5, 51.5, '#fff'),
    'rotate(-30 40 40)'
  ) +
  hl(32, 32, 3.6, 2.4, -30, 0.6);

const unicorn = (): string =>
  circle(40, 45, 21, '#fff') +
  path(
    'M22 38 C20 24 30 15 40 17 C50 15 60 24 58 38 C56 30 50 27 45 28 C43 22 37 22 35 28 C30 27 24 30 22 38 Z',
    '#b388ff'
  ) +
  path('M40 4.5 L45.8 28 H34.2 Z', '#ffcc33') +
  line('M36.6 21 L44.4 17.5 M35.4 25 L45.2 21.5', 1.8) +
  ellipse(40, 53, 11, 8, '#ffd9e8', { stroke: null }) +
  eyes(40, 42, 16) +
  ellipse(40, 49.5, 3, 2.3, INK, { stroke: null }) +
  line('M40 51.5 V54 M37 55 Q40 57 43 55', 1.6) +
  blushes(40, 48.5, 31, 3.4) +
  hl(30.5, 36, 4.5, 3, -30, 0.6);

const penguin = (): string =>
  ellipse(31.5, 72, 6.5, 3, '#ff9f2e', { width: 1.8 }) +
  ellipse(48.5, 72, 6.5, 3, '#ff9f2e', { width: 1.8 }) +
  ellipse(15.5, 48, 5, 13, '#34405a', { extra: 'transform="rotate(18 15.5 48)"' }) +
  ellipse(64.5, 48, 5, 13, '#34405a', { extra: 'transform="rotate(-18 64.5 48)"' }) +
  ellipse(40, 44, 23, 28, '#34405a') +
  ellipse(40, 52.5, 15, 18.5, '#fff', { stroke: null }) +
  circle(32, 33, 6.5, '#fff', { width: 1.6 }) +
  circle(48, 33, 6.5, '#fff', { width: 1.6 }) +
  circle(33.5, 34, 3.2, INK, { stroke: null }) +
  circle(46.5, 34, 3.2, INK, { stroke: null }) +
  circle(32.6, 32.9, 1.1, '#fff', { stroke: null }) +
  circle(45.6, 32.9, 1.1, '#fff', { stroke: null }) +
  path('M34.8 40 L45.2 40 L40 46.5 Z', '#ff9f2e', { width: 1.8 }) +
  blushes(40, 41.5, 25, 3.2) +
  hl(30.5, 23.5, 5, 3.4, -30, 0.5);

export const toyArt: Record<string, ArtDef> = {
  '🪝': hook(),
  '🎁': gift(),
  '🍭': lollipop(),
  '🚗': car(),
  '🌈': rainbow(),
  '🍬': candy(),
  '🦄': unicorn(),
  '🐧': penguin(),
};
