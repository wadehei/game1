import { circle, ellipse, rect, path, line, group, hl, eyes } from '../prims';

/**
 * 自然：花草/蝴蝶/海浪/四叶草/竹子等（打地鼠草地装饰、音乐记忆色块、消消乐植物主题）。
 * key = emoji（去掉变体选择符后的写法）。
 */

const GREEN = '#4cd964';
const GREEN_DARK = '#3aa84a';

const leaf = (d: string): string => path(d, GREEN);

/** 绕 (cx,cy) 等角铺 n 片花瓣 */
const petals = (
  cx: number,
  cy: number,
  dist: number,
  rx: number,
  ry: number,
  n: number,
  fill: string
): string => {
  let s = '';
  for (let i = 0; i < n; i += 1) {
    const a = (i * 360) / n;
    const rad = (a * Math.PI) / 180;
    const x = cx + Math.cos(rad) * dist;
    const y = cy + Math.sin(rad) * dist;
    s += ellipse(x, y, rx, ry, fill, {
      extra: `transform="rotate(${(a + 90).toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})"`,
    });
  }
  return s;
};

const stemAndLeaves = (): string =>
  line('M40 44 V73', 3.6, GREEN) +
  leaf('M40 62 C33 56 26 57 24 63 C30 66 37 65 40 62 Z') +
  leaf('M40 68 C47 62 54 63 56 69 C50 72 43 71 40 68 Z');

const daisy = (): string =>
  stemAndLeaves() +
  petals(40, 33, 11.5, 5.2, 10.5, 8, '#fff') +
  circle(40, 33, 8.5, '#ffb03d') +
  eyes(40, 32, 8, 2.2) +
  line('M37.5 36 Q40 38.5 42.5 36', 1.6);

const tulip = (): string =>
  line('M40 46 V73', 3.6, GREEN) +
  leaf('M40 68 C31 64 27 56 28 49 C35 53 39 59 40 68 Z') +
  leaf('M40 68 C49 64 53 56 52 49 C45 53 41 59 40 68 Z') +
  path('M40 47 C30 44 24 34 26 22 C27 17 32 16 36 20 L40 27 Z', '#ff6b9d') +
  path('M40 47 C50 44 56 34 54 22 C53 17 48 16 44 20 L40 27 Z', '#ff6b9d') +
  path(
    'M40 48 C34 42 32 30 34 20 C35 15 39 13 40 12 C41 13 45 15 46 20 C48 30 46 42 40 48 Z',
    '#ff8fb3'
  );

const sunflower = (): string =>
  stemAndLeaves() +
  petals(40, 32, 15.5, 5, 9.5, 12, '#ffd23d') +
  circle(40, 32, 10.5, '#8a5a2b') +
  circle(36.5, 29, 1.3, '#5c3a1a', { stroke: null }) +
  circle(43.5, 29, 1.3, '#5c3a1a', { stroke: null }) +
  circle(40, 35.5, 1.3, '#5c3a1a', { stroke: null });

const butterfly = (): string =>
  ellipse(26, 30, 15, 13.5, '#ff8fab', { extra: 'transform="rotate(-25 26 30)"' }) +
  ellipse(54, 30, 15, 13.5, '#ff8fab', { extra: 'transform="rotate(25 54 30)"' }) +
  ellipse(27, 52, 12, 10.5, '#b388ff', { extra: 'transform="rotate(20 27 52)"' }) +
  ellipse(53, 52, 12, 10.5, '#b388ff', { extra: 'transform="rotate(-20 53 52)"' }) +
  circle(23, 29, 4.2, '#ffe066', { stroke: null }) +
  circle(57, 29, 4.2, '#ffe066', { stroke: null }) +
  circle(26, 53, 2.6, '#fff', { stroke: null }) +
  circle(54, 53, 2.6, '#fff', { stroke: null }) +
  line('M38 21 C35 15 32 12 30 10 M42 21 C45 15 48 12 50 10', 1.8) +
  circle(30, 10, 2, '#333') +
  circle(50, 10, 2, '#333') +
  rect(37.3, 25, 5.4, 36, '#5b4a3b', { rx: 2.7 });

/** 海浪：三道浪头托着白色浪花，下面一道深色底浪 */
const wave = (): string =>
  path(
    'M6 68 V50 C12 38 22 38 27 48 C31 34 47 34 51 46 C57 36 68 40 68 50 C71 46 74 47 74 52 V68 Z',
    '#4aa3ff'
  ) +
  path('M6 68 V60 C18 55 30 62 42 58 C54 54 64 62 74 58 V68 Z', '#3a8fd9', { stroke: null }) +
  circle(14.5, 44, 4.2, '#fff', { width: 1.8 }) +
  circle(23, 41, 5, '#fff', { width: 1.8 }) +
  circle(39, 36, 5.6, '#fff', { width: 1.8 }) +
  circle(48.5, 39, 4.4, '#fff', { width: 1.8 }) +
  circle(61, 41, 4.8, '#fff', { width: 1.8 }) +
  circle(69.5, 47, 3.2, '#fff', { width: 1.8 }) +
  line('M18 64.5 H30 M44 66 H56', 2.4, '#bfe3ff');

const cloverLeaf = (): string =>
  path(
    'M0 13 C-3 9 -12.5 3.5 -12.5 -3 C-12.5 -9.5 -6 -12.5 0 -6 C6 -12.5 12.5 -9.5 12.5 -3 C12.5 3.5 3 9 0 13 Z',
    GREEN
  );

const clover = (): string =>
  [90, 180, 270, 0]
    .map((a) => group(cloverLeaf(), `rotate(${a} 40 42) translate(40 28.5)`))
    .join('') +
  line('M40 43 C43 56 39 64 34 73', 3.2, GREEN_DARK) +
  hl(34.5, 21, 4, 2.6, -30, 0.5);

const bamboo = (): string => {
  const stalk = (x: number, y: number, h: number): string => {
    const nodes = Math.floor((h - 8) / 15);
    let s = rect(x, y, 9, h, '#6cc24a', { rx: 4.5 });
    for (let i = 0; i < nodes; i += 1)
      s += line(`M${x} ${y + 11 + i * 15} H${x + 9}`, 2, GREEN_DARK);
    return s;
  };
  return (
    stalk(17, 14, 58) +
    stalk(35.5, 6, 66) +
    stalk(54, 16, 56) +
    ellipse(52, 23, 9, 3.6, GREEN, { extra: 'transform="rotate(-28 52 23)"' }) +
    ellipse(63, 39, 9, 3.6, GREEN, { extra: 'transform="rotate(24 63 39)"' }) +
    ellipse(27, 31, 8.5, 3.4, GREEN, { extra: 'transform="rotate(26 27 31)"' })
  );
};

const tree = (): string =>
  rect(35.5, 46, 9, 26, '#8a5a2b', { rx: 3 }) +
  circle(25, 39, 14.5, '#4cd964') +
  circle(55, 39, 14.5, '#4cd964') +
  circle(40, 25, 17, '#5ee075') +
  hl(33, 18, 5, 3.2, -30, 0.5);

const blossom = (): string =>
  petals(40, 40, 12.5, 8.5, 9, 5, '#ffb7cf') +
  circle(40, 40, 6.5, '#ffe066') +
  circle(37.5, 38.5, 1.2, '#e0a800', { stroke: null }) +
  circle(42.5, 41.5, 1.2, '#e0a800', { stroke: null });

const cactus = (): string =>
  path('M25 70 L22.5 57 H57.5 L55 70 Z', '#e07b5a') +
  rect(21.5, 55, 37, 6, '#f0936b', { rx: 2 }) +
  path('M32 57 V27 C32 15 48 15 48 27 V57 Z', '#6cc24a') +
  path('M32 50 H25.5 Q17 50 17 42 V35.5 Q17 29 22.5 29 Q28 29 28 35.5 V40 H32 Z', '#6cc24a') +
  path('M48 43 H54.5 Q63 43 63 35 V28.5 Q63 22 57.5 22 Q52 22 52 28.5 V33 H48 Z', '#6cc24a') +
  line(
    'M40 20 V54 M35 30 L33.5 33 M35 42 L33.5 45 M45 26 L46.5 29 M45 38 L46.5 41',
    1.6,
    GREEN_DARK
  ) +
  circle(40, 15, 5, '#ff7bac') +
  circle(40, 15, 1.8, '#ffe066', { stroke: null });

const maple = (): string =>
  path(
    'M40 9 C58 17 66 36 60 52 C54 64 44 69 40 69 C36 69 26 64 20 52 C14 36 22 17 40 9 Z',
    '#ff7a3d'
  ) +
  line('M40 12 V76 M40 30 L29 24 M40 30 L51 24 M40 48 L27 41 M40 48 L53 41', 2, '#d9551f') +
  hl(31, 26, 4.5, 8, 30, 0.45);

export const natureArt: Record<string, string> = {
  '🌼': daisy(),
  '🌷': tulip(),
  '🌻': sunflower(),
  '🦋': butterfly(),
  '🌊': wave(),
  '🍀': clover(),
  '🎋': bamboo(),
  '🌳': tree(),
  '🌸': blossom(),
  '🌵': cactus(),
  '🍁': maple(),
};
