/**
 * 插画画笔 —— 统一「贴纸风」的基本图元，所有内联插画都由它们拼出来。
 * 画布固定 80×80；深灰描边、圆角圆接头；高光是半透明白色色块；
 * 脸 = 点眼睛 + 腮红 + 小嘴。集中在这里是为了几十张插画长得像一家人。
 */
export const INK = '#333';
export const VIEWBOX = '0 0 80 80';

/**
 * 一条插画：字符串 = 80×80 画布内的 SVG；
 * 对象形式用于换画布（如复用接水果 60×60 的果子）或带表情变体。
 */
export type ArtDef = string | { svg: string; viewBox?: string; variant?: Record<string, string> };

const f = (n: number): number => Math.round(n * 100) / 100;

interface ShapeOpts {
  /** 描边色；传 null 表示不描边 */
  stroke?: string | null;
  /** 描边宽度 */
  width?: number;
  /** 圆角（rect 专用） */
  rx?: number;
  /** 透传的其他属性，如 transform / opacity */
  extra?: string;
}

const attrs = (o: ShapeOpts = {}): string => {
  const stroke =
    o.stroke === null
      ? ''
      : `stroke="${o.stroke ?? INK}" stroke-width="${o.width ?? 2.2}" stroke-linejoin="round" stroke-linecap="round"`;
  return `${stroke}${o.extra ? ` ${o.extra}` : ''}`;
};

// 基本形默认带描边（贴纸风的统一轮廓）；不描边要显式传 { stroke: null }
export const circle = (cx: number, cy: number, r: number, fill: string, o?: ShapeOpts): string =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill}" ${attrs(o)}/>`;

export const ellipse = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  o?: ShapeOpts
): string =>
  `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${attrs(o)}/>`;

export const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  o?: ShapeOpts
): string =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${o?.rx ? ` rx="${f(o.rx)}"` : ''} ${attrs(o)}/>`;

export const path = (d: string, fill: string, o?: ShapeOpts): string =>
  `<path d="${d}" fill="${fill}" ${attrs(o)}/>`;

/** 只描边的折线/曲线 */
export const line = (d: string, width = 2.2, color = INK): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;

/** 带深色描边的粗彩线（画两遍：先粗的深色，再细的彩色） */
export const cord = (d: string, color: string, width = 6): string =>
  line(d, width + 3.6) + line(d, width, color);

export const group = (content: string, transform = ''): string =>
  `<g${transform ? ` transform="${transform}"` : ''}>${content}</g>`;

/** 高光：左上角一块半透明白 */
export const hl = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot = 0,
  opacity = 0.5
): string =>
  `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}"${rot ? ` transform="rotate(${rot} ${f(cx)} ${f(cy)})"` : ''} fill="#fff" opacity="${opacity}"/>`;

// ─── 脸 ──────────────────────────────────────────────
const EYE = '#3a2626';

/** 点眼睛（带白色高光点） */
export const eye = (x: number, y: number, r = 3.4): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${EYE}"/>` +
  `<circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.4)}" r="${f(Math.max(1, r * 0.36))}" fill="#fff"/>`;

/** 一对点眼睛：cx 为脸中线，gap 为两眼间距 */
export const eyes = (cx: number, y: number, gap: number, r = 3.4): string =>
  eye(cx - gap / 2, y, r) + eye(cx + gap / 2, y, r);

/** 笑弯眼（^ ^） */
export const happyEyes = (cx: number, y: number, gap = 16): string =>
  line(
    `M${f(cx - gap / 2 - 3.2)} ${f(y + 1.2)} Q${f(cx - gap / 2)} ${f(y - 3.4)} ${f(cx - gap / 2 + 3.2)} ${f(y + 1.2)}`,
    2
  ) +
  line(
    `M${f(cx + gap / 2 - 3.2)} ${f(y + 1.2)} Q${f(cx + gap / 2)} ${f(y - 3.4)} ${f(cx + gap / 2 + 3.2)} ${f(y + 1.2)}`,
    2
  );

/** 晕眩叉叉眼（被打中） */
export const xEyes = (cx: number, y: number, gap = 16, s = 3): string =>
  [-1, 1]
    .map(
      (side) =>
        line(
          `M${f(cx + (side * gap) / 2 - s)} ${f(y - s)} L${f(cx + (side * gap) / 2 + s)} ${f(y + s)}`,
          2
        ) +
        line(
          `M${f(cx + (side * gap) / 2 + s)} ${f(y - s)} L${f(cx + (side * gap) / 2 - s)} ${f(y + s)}`,
          2
        )
    )
    .join('');

/** 一对腮红 */
export const blushes = (cx: number, y: number, gap = 26, r = 4): string =>
  ellipse(cx - gap / 2, y, r, r * 0.62, '#ff7b9c', { stroke: null, extra: 'opacity="0.5"' }) +
  ellipse(cx + gap / 2, y, r, r * 0.62, '#ff7b9c', { stroke: null, extra: 'opacity="0.5"' });

/** 微笑 */
export const smile = (x: number, y: number, w = 8): string =>
  line(`M${f(x - w / 2)} ${f(y)} Q${f(x)} ${f(y + w * 0.9)} ${f(x + w / 2)} ${f(y)}`, 2);

/** 张嘴笑 */
export const laugh = (x: number, y: number, w = 10): string =>
  path(`M${f(x - w / 2)} ${f(y)} Q${f(x)} ${f(y + w)} ${f(x + w / 2)} ${f(y)} Z`, '#8a3b3b', {
    width: 1.8,
  }) +
  path(
    `M${f(x - w / 4)} ${f(y + w * 0.72)} Q${f(x)} ${f(y + w * 1.5)} ${f(x + w / 4)} ${f(y + w * 0.72)} Z`,
    '#ff8fa3'
  );

/** 标准笑脸：点眼睛 + 腮红 + 微笑 */
export const face = (
  cx: number,
  y: number,
  o?: { gap?: number; blushGap?: number; mouth?: number; w?: number }
): string =>
  eyes(cx, y, o?.gap ?? 16) +
  blushes(cx, y + 7, o?.blushGap ?? 26) +
  smile(cx, o?.mouth ?? y + 5, o?.w ?? 8);

// ─── 星形 ──────────────────────────────────────────────
/** 星形路径（点数 n，外径 R，内径 r） */
export const starD = (
  cx: number,
  cy: number,
  R: number,
  r = R * 0.48,
  n = 5,
  rot = -Math.PI / 2
): string => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i += 1) {
    const rad = i % 2 === 0 ? R : r;
    const a = rot + (i * Math.PI) / n;
    pts.push(`${i === 0 ? 'M' : 'L'}${f(cx + Math.cos(a) * rad)} ${f(cy + Math.sin(a) * rad)}`);
  }
  return `${pts.join(' ')} Z`;
};

export const star = (
  cx: number,
  cy: number,
  R: number,
  fill: string,
  o?: ShapeOpts & { r?: number; n?: number; rot?: number }
): string => path(starD(cx, cy, R, o?.r, o?.n, o?.rot), fill, o);

/** 四角闪光 */
export const sparkleD = (cx: number, cy: number, R: number): string =>
  `M${f(cx)} ${f(cy - R)} Q${f(cx)} ${f(cy)} ${f(cx + R)} ${f(cy)} Q${f(cx)} ${f(cy)} ${f(cx)} ${f(cy + R)} Q${f(cx)} ${f(cy)} ${f(cx - R)} ${f(cy)} Q${f(cx)} ${f(cy)} ${f(cx)} ${f(cy - R)} Z`;

export const sparkle = (cx: number, cy: number, R: number, fill: string, o?: ShapeOpts): string =>
  path(sparkleD(cx, cy, R), fill, o);
