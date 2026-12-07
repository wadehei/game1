import {
  INK,
  circle,
  ellipse,
  rect,
  path,
  line,
  cord,
  group,
  hl,
  eyes,
  blushes,
  smile,
  face,
  star,
  starD,
  sparkle,
} from '../prims';

/**
 * 界面符号：红心/星星/奖杯/庆祝/提示等。
 * key = emoji（去掉变体选择符 U+FE0F 后的写法），值 = 80×80 画布内的 SVG。
 */

const heart = (): string =>
  path(
    'M40 67 C29 59 11 47 10 32 C9.2 22 16 14 25 14 C32 14 37.5 18 40 24 C42.5 18 48 14 55 14 C64 14 70.8 22 70 32 C69 47 51 59 40 67 Z',
    '#ff5a7a'
  ) + hl(23.5, 27, 4.6, 7, -22, 0.55);

const starFace = (): string =>
  star(40, 42, 34, '#ffd93d', { r: 16.5 }) +
  hl(30, 26, 4.2, 2.6, -32, 0.6) +
  face(40, 39, { gap: 15, blushGap: 23, mouth: 44, w: 8 });

const starGlow = (): string =>
  star(42, 45, 24, '#ffd93d', { r: 11.7 }) +
  hl(34, 34, 3.4, 2.2, -35, 0.6) +
  face(42, 43, { gap: 11, blushGap: 16, mouth: 47, w: 6 }) +
  sparkle(17, 19, 8.5, '#ffe98a') +
  sparkle(64, 15, 6, '#ffe98a') +
  sparkle(67, 51, 5, '#ffe98a') +
  sparkle(14, 52, 4.5, '#ffe98a');

const trophy = (): string =>
  cord('M24 20 H15 C7 20 7 33 15 35 L25 37', '#ffcc33', 2.4) +
  cord('M56 20 H65 C73 20 73 33 65 35 L55 37', '#ffcc33', 2.4) +
  path('M23 13 H57 V30 C57 41 50 49 40 49 C30 49 23 41 23 30 Z', '#ffcc33') +
  rect(36.5, 49, 7, 10, '#f0b429', { rx: 1.5 }) +
  rect(27, 59, 26, 8, '#f0b429', { rx: 2.5 }) +
  hl(30, 21, 3.2, 7, 0, 0.6) +
  star(42, 31, 7.5, '#fff6cf', { stroke: null, r: 3.6 });

const party = (): string =>
  rect(39, 25, 7.5, 7.5, '#4cd964', { rx: 1.2, extra: 'transform="rotate(20 42.7 28.7)"' }) +
  circle(57, 14, 4, '#ff5a7a') +
  rect(62, 29, 7.5, 7.5, '#5aa9ff', { rx: 1.2, extra: 'transform="rotate(-18 65.7 32.7)"' }) +
  circle(48, 8, 3.2, '#ffe066') +
  path(starD(71, 47, 6.5, 3), '#ff9f2e', { width: 1.6 }) +
  circle(30, 10, 2.8, '#b388ff') +
  line('M56 40 C59 37 61 40 64 37', 2.4, '#b388ff') +
  // 炮筒
  path('M12 68 L31 40 L54 61 Z', '#ff6b9d') +
  path('M12 68 L20.5 55 L29 63.5 Z', '#5aa9ff', { stroke: null }) +
  line('M31 40 L54 61', 3.2);

const SKIN = '#ffbf8f';

/** 加油：握拳屈臂（上臂在后、小臂在前、拳头最上） */
const muscle = (): string =>
  cord('M55 54 L53 27', SKIN, 26) +
  circle(54, 34, 16.5, SKIN) +
  hl(52, 28, 5, 7, 0, 0.45) +
  cord('M25 45 L57 57', SKIN, 20) +
  circle(23, 44, 14.5, SKIN) +
  ellipse(32, 37, 5.5, 4, SKIN) +
  line('M16.5 42 V54 M23 41.5 V56 M29.5 43 V54', 1.6);

const target = (): string =>
  circle(40, 40, 29, '#ff6b6b') +
  circle(40, 40, 20, '#fff') +
  circle(40, 40, 11.5, '#ff6b6b') +
  circle(40, 40, 4.5, '#fff') +
  cord('M69 11 L49 31', '#f5f7fa', 3.4) +
  path('M39.5 40.5 L42.5 29 L51 37.5 Z', '#5aa9ff') +
  path('M62 6 L70 9 L73 17 L66 14 Z', '#ff5a7a') +
  path('M74 18 L67 15 L70 8 Z', '#ff5a7a');

const flame = (): string =>
  path(
    'M40 7 C44 21 60 28 60 46 C60 60 51 70 40 70 C29 70 20 60 20 46 C20 38 24 33 27 28 C28 34 31 36 33 35 C30 26 34 15 40 7 Z',
    '#ff7a3d'
  ) +
  path(
    'M40 34 C43 42 50 45 50 54 C50 61 45 66 40 66 C35 66 30 61 30 54 C30 49 33 47 34 43 C35 46 37 47 38 46 C37 42 38 38 40 34 Z',
    '#ffd23d',
    { stroke: null }
  );

const sparkles = (): string =>
  sparkle(46, 34, 21, '#ffe066') +
  sparkle(20, 55, 9.5, '#ffe066') +
  sparkle(61, 61, 7, '#ffe066') +
  circle(64, 17, 3, '#ffe066', { stroke: null });

const warn = (): string =>
  path(
    'M36.5 11 C38 8.5 42 8.5 43.5 11 L73 62 C74.6 64.8 72.6 68 69.5 68 H10.5 C7.4 68 5.4 64.8 7 62 Z',
    '#ffd93d'
  ) +
  hl(24, 50, 8, 5, -32, 0.45) +
  rect(37.3, 29, 5.4, 21, INK, { rx: 2.7, stroke: null }) +
  circle(40, 58.5, 3, INK, { stroke: null });

const bulb = (): string =>
  path(
    'M40 9 C27 9 18 18 18 30 C18 38 22 43 27 47 C29 49 30 51 30 54 H50 C50 51 51 49 53 47 C58 43 62 38 62 30 C62 18 53 9 40 9 Z',
    '#ffe066'
  ) +
  rect(30, 54, 20, 6, '#9aa3b2', { rx: 2 }) +
  rect(31.5, 61, 17, 6, '#b8c0cc', { rx: 2.5 }) +
  line('M35 70.5 H45', 2.2) +
  face(40, 29, { gap: 13, blushGap: 21, mouth: 34, w: 6 }) +
  line('M14 9 L18 13 M66 9 L62 13 M6 29 H11 M69 29 H74', 3, '#ffe066');

const medal = (rim: string, face_: string): string =>
  path('M27 6 H53 L47.5 33 H32.5 Z', '#ff5a7a') +
  path('M37.6 6 H42.4 L43.4 33 H36.6 Z', '#e0405f', { stroke: null }) +
  circle(40, 51, 17.5, rim) +
  circle(40, 51, 12, face_, { stroke: null }) +
  star(40, 51, 8, '#fff', { stroke: null }) +
  hl(32, 42, 3.5, 2.4, -35, 0.7);

const money = (): string =>
  path(
    'M31 22 L26 13 C25.4 11.8 26.3 10.5 27.7 10.5 H52.3 C53.7 10.5 54.6 11.8 54 13 L49 22 C62 30 69 42 69 54 C69 64 58 70 40 70 C22 70 11 64 11 54 C11 42 18 30 31 22 Z',
    '#e0a15a'
  ) +
  line('M31 22 H49', 2.2) +
  circle(40, 48, 13, '#ffe066') +
  star(40, 48, 7.5, '#e0a15a', { stroke: null }) +
  hl(21.5, 44, 3.2, 6, -20, 0.4);

const speakerBody = (): string => path('M12 31 H23 L38 18 V62 L23 49 H12 Z', '#6b7fd7');

const phone = (): string =>
  cord('M14 28 C10 34 10 46 14 52', '#ffb03d', 2.4) +
  cord('M66 28 C70 34 70 46 66 52', '#ffb03d', 2.4) +
  rect(25, 10, 30, 60, '#6b7fd7', { rx: 6 }) +
  rect(29.5, 17, 21, 40, '#eaf2ff', { stroke: null, rx: 1.5 }) +
  circle(40, 63, 2.4, '#eaf2ff', { stroke: null });

const palette = (): string =>
  path(
    'M40 10 C22 10 9 24 9 40 C9 57 23 70 38 70 C46 70 46.5 62.5 43.5 57.5 C40.5 52.5 44.5 47.5 50 47.5 H57 C67 47.5 71 41 71 34 C71 20.5 57 10 40 10 Z',
    '#f3e2c0'
  ) +
  circle(22, 27, 4.6, '#ff5a7a', { stroke: null }) +
  circle(36, 20, 4.6, '#ffe066', { stroke: null }) +
  circle(51, 23, 4.6, '#4cd964', { stroke: null }) +
  circle(59, 34, 4.6, '#5aa9ff', { stroke: null }) +
  circle(25, 42, 4.6, '#b388ff', { stroke: null });

const clipboard = (): string =>
  rect(15, 13, 50, 58, '#e8a765', { rx: 6 }) +
  rect(20.5, 22, 39, 43, '#fff', { rx: 2.5 }) +
  rect(31, 8.5, 18, 10, '#8a94a6', { rx: 3 }) +
  line('M26 33 L28.6 35.6 L33.4 30', 2.4, '#4cd964') +
  line('M38 33.5 H54', 2.8, '#c5ccd6') +
  line('M26 44.5 L28.6 47 L33.4 41.5', 2.4, '#4cd964') +
  line('M38 44.5 H54', 2.8, '#c5ccd6') +
  line('M26 56 H48', 2.8, '#c5ccd6');

const check = (): string =>
  circle(40, 40, 30, '#4cd964') +
  hl(28, 23, 9, 5.5, -35, 0.4) +
  line('M25 41.5 L35.5 52 L56 29.5', 7, '#fff');

const kid = (): string =>
  path('M22 70 V60 C22 52 28 48 40 48 C52 48 58 52 58 60 V70 Z', '#5aa9ff') +
  circle(40, 30, 18.5, '#ffd9b3') +
  path('M21.8 31 C20 14 60 14 58.2 31 C52 24 48 23 41 25.5 C34 22 27 26 21.8 31 Z', '#6b4a2f') +
  eyes(40, 34, 14) +
  blushes(40, 39.5, 24, 3.4) +
  smile(40, 39.5, 8);

const sword = (rot: number): string =>
  group(
    path('M40 4 L45 13 V51 H35 V13 Z', '#e4eaf3') +
      line('M40 15 V49', 1.6, '#b8c4d6') +
      rect(27, 51, 26, 5.5, '#f0b429', { rx: 2.5 }) +
      rect(37, 56.5, 6, 12, '#8a5a2b', { rx: 2 }) +
      circle(40, 71, 3.8, '#f0b429'),
    `rotate(${rot} 40 42)`
  );

const sunRays = (cx: number, cy: number, r1: number, r2: number): string => {
  let d = '';
  for (let i = 0; i < 8; i += 1) {
    const a = ((22.5 + i * 45) * Math.PI) / 180;
    d += `M${(cx + Math.cos(a) * r1).toFixed(2)} ${(cy + Math.sin(a) * r1).toFixed(2)} L${(
      cx +
      Math.cos(a) * r2
    ).toFixed(2)} ${(cy + Math.sin(a) * r2).toFixed(2)} `;
  }
  return line(d, 4, '#ffd93d');
};

const sun = (cx: number, cy: number, r: number, withFace = true): string =>
  sunRays(cx, cy, r + 6, r + 14.5) +
  circle(cx, cy, r, '#ffd93d') +
  hl(cx - r * 0.45, cy - r * 0.5, r * 0.28, r * 0.18, -35, 0.6) +
  (withFace
    ? face(cx, cy - 1, { gap: r * 0.68, blushGap: r * 1.1, mouth: cy + 4, w: r * 0.32 })
    : '');

const cloud = (): string =>
  path(
    'M20 62.5 C11 62.5 8 54 13.5 49.5 C8 41 17 33.5 25 38 C28 27 47 26.5 51.5 38 C61 34 70.5 44 64.5 52.5 C70 60 61 66.5 54.5 62.5 Z',
    '#fff'
  );

const moon = (): string =>
  path('M48.5 8.1 A33 33 0 1 0 58.9 67 A30.9 30.9 0 0 1 48.5 8.1 Z', '#ffe066') +
  sparkle(57, 21, 8, '#ffe066') +
  sparkle(62, 40, 4.5, '#ffe066');

const bento = (): string =>
  rect(9, 19, 62, 43, '#c94f4f', { rx: 6 }) +
  rect(14, 24, 52, 33, '#fbe9cf', { rx: 3 }) +
  line('M41 24 V57', 2.2) +
  rect(18, 30, 20, 23, '#fff', { rx: 9 }) +
  rect(24, 32, 8, 20, '#2f3b4a', { rx: 1.5, width: 1.6 }) +
  circle(52, 34, 5.5, '#ff5a5a') +
  hl(50, 32, 1.8, 1.2, -30, 0.7) +
  circle(48.5, 50.5, 3.6, '#6cc24a') +
  circle(56.5, 48, 3.6, '#6cc24a') +
  circle(53.5, 54.5, 3.2, '#6cc24a');

const sunset = (): string =>
  circle(40, 40, 33, '#ffc08a') +
  circle(40, 55, 9.5, '#ff6b6b') +
  path('M17 60 V46 H25 V40 H33 V52 H40 V36 H50 V50 H57 V44 H63 V60 Z', '#5b6b9a', { width: 1.8 }) +
  sparkle(22, 25, 5, '#fff', { stroke: null }) +
  sparkle(58, 22, 4, '#fff', { stroke: null });

const bubble = (): string =>
  path(
    'M14 13 H66 A6 6 0 0 1 72 19 V49 A6 6 0 0 1 66 55 H35 L21 67 V55 H14 A6 6 0 0 1 8 49 V19 A6 6 0 0 1 14 13 Z',
    '#5aa9ff'
  ) +
  circle(27, 34, 4, '#fff', { stroke: null }) +
  circle(40, 34, 4, '#fff', { stroke: null }) +
  circle(53, 34, 4, '#fff', { stroke: null });

const paw = (): string =>
  ellipse(40, 54, 18, 14, '#c98a4b') +
  circle(19, 33, 7.5, '#c98a4b') +
  circle(32, 22, 7.5, '#c98a4b') +
  circle(48, 22, 7.5, '#c98a4b') +
  circle(61, 33, 7.5, '#c98a4b') +
  hl(33, 49, 5, 3, -25, 0.35);

const playingCard = (rot: number, mark: string): string =>
  group(rect(0, 0, 36, 50, '#fff', { rx: 5 }) + mark, `rotate(${rot} 40 34) translate(22 9)`);

const cards = (): string =>
  playingCard(
    -14,
    path(
      'M18 13 L21.5 20.5 L29.5 21.5 L23.5 27 L25 35 L18 31 L11 35 L12.5 27 L6.5 21.5 L14.5 20.5 Z',
      '#ff5a7a'
    )
  ) +
  playingCard(
    12,
    path(
      'M18 31 C10 24 8 17 13 13.5 C16 11.5 18 13.5 18 16 C18 13.5 20 11.5 23 13.5 C28 17 26 24 18 31 Z',
      INK
    ) + line('M12 39 H24', 2.4)
  );

const note = (): string =>
  path('M27 59 V19 L59 13 V53', 'none', { width: 7 }) +
  ellipse(21.5, 61, 7.5, 5.5, INK, { extra: 'transform="rotate(-18 21.5 61)"' }) +
  ellipse(53.5, 55, 7.5, 5.5, INK, { extra: 'transform="rotate(-18 53.5 55)"' });

const bricks = (): string => {
  let s = '';
  [14, 29, 44, 59].forEach((y, i) => {
    const xs = i % 2 === 0 ? [6, 30, 54] : [6, 18, 42, 66];
    const ws = i % 2 === 0 ? [22, 22, 20] : [10, 22, 22, 8];
    xs.forEach((x, j) => {
      s += rect(x, y, ws[j], 12, '#ff8a65', { rx: 2.5 });
    });
  });
  return (
    s + hl(12, 18, 4, 1.8, -20, 0.5) + hl(36, 48, 4, 1.8, -20, 0.5) + hl(48, 33, 4, 1.8, -20, 0.5)
  );
};

const puzzle = (): string =>
  path(
    'M14 20 H32 A7 7 0 1 1 46 20 H60 V38 A7 7 0 1 1 60 52 V60 H46 A7 7 0 1 0 32 60 H14 V44 A7 7 0 1 1 14 30 Z',
    '#5aa9ff'
  ) + hl(24, 30, 7, 4.5, -25, 0.45);

const rocket = (): string =>
  path('M35 55 Q40 73 45 55 Z', '#ffb03d') +
  path('M25 47 L11 66 L25 61 Z', '#ff5a7a') +
  path('M55 47 L69 66 L55 61 Z', '#ff5a7a') +
  path('M40 7 C52 17 56 33 56 57 H24 C24 33 28 17 40 7 Z', '#f5f7fa') +
  path('M40 7 C46 12 50 19 52.5 27 H27.5 C30 19 34 12 40 7 Z', '#ff5a7a') +
  circle(40, 39, 7.5, '#8fd3ff');

const link = (): string =>
  // 右环在下、左环在上，表现交扣
  line('M44 30 H60 A10 10 0 0 1 60 50 H44 A10 10 0 0 1 44 30 Z', 9.6) +
  line('M44 30 H60 A10 10 0 0 1 60 50 H44 A10 10 0 0 1 44 30 Z', 6, '#3a8fd9') +
  line('M20 30 H36 A10 10 0 0 1 36 50 H20 A10 10 0 0 1 20 30 Z', 9.6) +
  line('M20 30 H36 A10 10 0 0 1 36 50 H20 A10 10 0 0 1 20 30 Z', 6, '#5aa9ff');

const teddy = (): string =>
  circle(24, 20, 8, '#c98a4b') +
  circle(56, 20, 8, '#c98a4b') +
  path('M24 70 V62 C24 54 30 50 40 50 C50 50 56 54 56 62 V70 Z', '#c98a4b') +
  ellipse(16, 61, 6, 8.5, '#c98a4b', { extra: 'transform="rotate(24 16 61)"' }) +
  ellipse(64, 61, 6, 8.5, '#c98a4b', { extra: 'transform="rotate(-24 64 61)"' }) +
  ellipse(40, 64, 9, 7.5, '#f0d0a8') +
  circle(40, 35, 18.5, '#c98a4b') +
  ellipse(40, 42, 9.5, 7, '#f0d0a8') +
  ellipse(40, 38.5, 3.6, 2.8, INK, { stroke: null }) +
  eyes(40, 30.5, 14, 3) +
  line('M40 41 V44.5 M36.5 45.5 Q40 47.5 43.5 45.5', 1.8);

const stopwatch = (): string =>
  rect(35, 6, 10, 7, '#8a94a6', { rx: 2 }) +
  rect(60.5, 19, 7, 8, '#8a94a6', { rx: 2, extra: 'transform="rotate(45 64 23)"' }) +
  circle(40, 46, 26, '#f5f7fa') +
  line('M40 26 V30 M60 46 H56 M40 66 V62 M20 46 H24', 2.4) +
  line('M40 46 L51 35', 3.2, '#ff5a7a') +
  circle(40, 46, 3.2, '#ff5a7a', { stroke: null });

const foot = (x: number, y: number, rot: number): string =>
  group(
    ellipse(0, 6, 8.5, 12.5, '#5aa9ff') +
      circle(-5.5, -9, 3, '#5aa9ff') +
      circle(-1.5, -12, 3.2, '#5aa9ff') +
      circle(3, -12, 3, '#5aa9ff') +
      circle(7, -10, 2.7, '#5aa9ff') +
      circle(9.8, -6, 2.3, '#5aa9ff'),
    `translate(${x} ${y}) rotate(${rot})`
  );

const refresh = (): string =>
  cord('M61 31 A21 21 0 0 0 21 36', '#5aa9ff', 5) +
  path('M14 25 L22 39 L29 24 Z', '#5aa9ff') +
  cord('M19 51 A21 21 0 0 0 59 46', '#5aa9ff', 5) +
  path('M66 62 L58 48 L51 63 Z', '#5aa9ff');

const look = (): string =>
  [-1, 1]
    .map((side) => {
      const cx = 40 + side * 19;
      return (
        path(`M${cx - 17} 40 Q${cx} 17 ${cx + 17} 40 Q${cx} 61 ${cx - 17} 40 Z`, '#fff') +
        circle(cx, 40, 8, '#5aa9ff', { stroke: null }) +
        circle(cx + side * 2, 40, 3.8, INK, { stroke: null }) +
        circle(cx + side * 2 - 1.3, 38.6, 1.3, '#fff', { stroke: null })
      );
    })
    .join('');

const hammer = (): string =>
  group(
    rect(36, 30, 8, 44, '#d99a5b', { rx: 3 }) +
      rect(21, 9, 38, 23, '#9aa3b2', { rx: 5 }) +
      rect(21, 9, 10, 23, '#b8c4d6', { stroke: null }) +
      hl(29, 15.5, 3, 4),
    'rotate(45 40 40)'
  );

const pow = (): string =>
  star(40, 40, 33, '#ffd23d', { r: 22, n: 12 }) +
  star(40, 40, 22, '#ff7a3d', { r: 15, n: 12, stroke: null }) +
  star(40, 40, 12, '#fff6cf', { r: 8, n: 12, stroke: null });

/** 齿轮：8 个齿 + 轮盘 + 中孔 */
const gear = (): string => {
  const pt = (deg: number, r: number): string =>
    `${(40 + Math.cos((deg * Math.PI) / 180) * r).toFixed(2)} ${(40 + Math.sin((deg * Math.PI) / 180) * r).toFixed(2)}`;
  let d = '';
  for (let i = 0; i < 8; i += 1) {
    const a = i * 45;
    d += `M${pt(a - 18, 23)} L${pt(a - 9, 33)} L${pt(a + 9, 33)} L${pt(a + 18, 23)} Z `;
  }
  return (
    path(d, '#8a94a6', { width: 2 }) +
    circle(40, 40, 23.5, '#aab3c2') +
    circle(40, 40, 10, '#f5f7fa')
  );
};

const dot = (color: string): string => circle(40, 40, 27, color) + hl(30, 29, 7.5, 5, -35, 0.5);

/** 圆角三角箭头（右） */
const playArrow = (): string =>
  path('M29 14 Q25 12 25 17 V63 Q25 68 29 66 L63.5 43 Q67 40 63.5 37 Z', '#fff');

/** 闪电：能量/速射道具 */
const bolt = (): string =>
  path('M45 5 L23 43 L37 43 L31 75 L58 33 L43 33 Z', '#ffd93d', { width: 2.4 }) +
  line('M41 14 L31 35', 2.6, 'rgba(255,255,255,0.75)');

/** 盾牌：护盾道具 */
const shield = (): string =>
  path('M40 6 L65 15 V37 C65 55 55 66 40 74 C25 66 15 55 15 37 V15 Z', '#7cc6fe') +
  path('M40 12 L59 19.5 V37 C59 51 51 60.5 40 67 C29 60.5 21 51 21 37 V19.5 Z', '#a8ddff', {
    stroke: null,
  }) +
  star(40, 38, 11, '#fff', { r: 5.2, width: 1.8 });

/** 炸弹：接水果的危险物（带引信与火花） */
const bomb = (): string =>
  sparkle(53, 10, 5.5, '#ffb347', { stroke: null }) +
  sparkle(46, 16, 3.2, '#ffd93d', { stroke: null }) +
  line('M40 18 C40 11 46 10 51 8', 2.5) +
  rect(33, 15, 14, 9, '#8a93a6', { rx: 2 }) +
  circle(40, 48, 25, '#3d3d49') +
  hl(31, 37, 7, 5, -30, 0.5) +
  eyes(40, 44, 14) +
  blushes(40, 52, 21, 3.4) +
  smile(40, 55, 7);

/** 耳朵 */
const ear = (): string =>
  path(
    'M33 71 C46 73 64 64 67 46 C70 27 58 11 40 11 C26 11 15 21 15 34 C15 44 23 48 28 43 C31.5 39.5 29 34 33 30 C37 26 45 29 46 38 C47 47 40 52 32 55 C28 60 28 68 33 71 Z',
    SKIN
  ) +
  path('M37 64.5 C48 62 57.5 54 59 43', 'none', { width: 1.8 }) +
  hl(25, 25, 5, 3.4, -35, 0.5);

/** 「轮到你」：食指朝上的手 */
const pointHand = (): string =>
  rect(22, 37, 37, 28, SKIN, { rx: 11 }) +
  cord('M38 14 V43', SKIN, 13) +
  line('M45.5 49 H56 M45.5 57 H56', 1.6) +
  ellipse(20.5, 51, 5, 7.5, SKIN, { extra: 'transform="rotate(-18 20.5 51)"' });

export const uiArt: Record<string, string> = {
  '❤': heart(),
  '⭐': starFace(),
  '🌟': starGlow(),
  '🏆': trophy(),
  '🎉': party(),
  '💪': muscle(),
  '🎯': target(),
  '🔥': flame(),
  '✨': sparkles(),
  '⚠': warn(),
  '💡': bulb(),
  '🥇': medal('#ffd23d', '#ffe98a'),
  '🥈': medal('#c9d1de', '#eef2f7'),
  '🥉': medal('#e0955c', '#f5c9a3'),
  '💰': money(),
  '🔊':
    speakerBody() +
    cord('M47 30 C52 35 52 45 47 50', '#6b7fd7', 2.8) +
    cord('M54 24 C63 32 63 48 54 56', '#6b7fd7', 2.8),
  '🔇': speakerBody() + line('M47 32 L62 48 M62 32 L47 48', 3.4),
  '📳': phone(),
  '🎨': palette(),
  '📋': clipboard(),
  '✅': check(),
  '🧒': kid(),
  '⚔': sword(45) + sword(-45),
  '🌙': moon(),
  '🌞': sun(40, 40, 19),
  '🌤': sun(26, 29, 12.5, false) + cloud(),
  '🍱': bento(),
  '🌆': sunset(),
  '💬': bubble(),
  '🐾': paw(),
  '🃏': cards(),
  '🎵': note(),
  '🧱': bricks(),
  '🧩': puzzle(),
  '🚀': rocket(),
  '🔗': link(),
  '🧸': teddy(),
  '⏱': stopwatch(),
  '👣': foot(26, 45, -12) + foot(53, 36, 10),
  '🔄': refresh(),
  '👀': look(),
  '🔨': hammer(),
  '💥': pow(),
  '⚙': gear(),
  '⚡': bolt(),
  '🛡': shield(),
  '💣': bomb(),
  '▶': playArrow(),
  '◀': group(playArrow(), 'translate(80 0) scale(-1 1)'),
  '👂': ear(),
  '👆': pointHand(),
  '🔴': dot('#ff5a5a'),
  '🟡': dot('#ffd93d'),
  '🟢': dot('#4cd964'),
  '🔵': dot('#5aa9ff'),
  '🟣': dot('#b388ff'),
  '🟠': dot('#ff9f2e'),
};
