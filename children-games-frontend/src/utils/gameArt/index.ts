import { VIEWBOX, type ArtDef } from './prims';
import { uiArt } from './arts/ui';
import { natureArt } from './arts/nature';
import { foodArt } from './arts/food';
import { animalArt } from './arts/animals';
import { toyArt } from './arts/toys';

/**
 * 美术统一层：emoji → 统一画风的内联 SVG 插画。
 *
 * 用法：逻辑层照旧产出 emoji（关卡配置、题目、奖品池都不用动），
 * 渲染处用 <EmojiText :text="…"/> 输出——有插画的 emoji 显示插画，
 * 没有的原样显示，所以可以按页逐步替换、随时上线。
 *
 * 新增插画：在 arts/ 下对应分组里加一条，key 用去掉变体选择符（U+FE0F）
 * 的 emoji 写法；'⭐️' 与 '⭐' 查表时视为同一个。
 * 画完务必放大校图：node tests/tools/art-preview/shot.mjs <输出目录> --zoom=🐹,⭐
 *
 * 两条硬约定（单测守着）：
 * - 图形里只放矢量，不用 <text>；标签之间不留空白——内联后宿主元素的 textContent
 *   必须与原文字逐字节相同，e2e 与读屏都靠它。
 * - 只按单个 emoji 匹配；ZWJ 组合序列、带肤色修饰的 emoji 不替换，原样显示。
 */

export interface ArtEntry {
  svg: string;
  viewBox: string;
  /** 表情/状态变体（如小怪兽的 happy / shake） */
  variant?: Record<string, string>;
}

/**
 * 去掉 <svg> 外壳、注释和标签之间的缩进空白，只留内部图形（供内联渲染）。
 * 空白必须压干净：innerHTML 里的换行缩进会成为文本节点，混进宿主元素的 textContent，
 * 「视觉换成插画、文字逐字节不变」的契约就破了（数独 e2e 靠 textContent 原样比对符号）。
 */
const unwrap = (svg: string): string => {
  const body = svg.includes('<svg')
    ? svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
    : svg;
  return body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .trim();
};

const resolveDef = (def: ArtDef, key: string): ArtEntry => {
  const variant = typeof def === 'object' ? def.variant : undefined;
  const svg = typeof def === 'string' ? def : def.svg || variant?.default || '';
  const viewBox = (typeof def === 'object' && def.viewBox) || VIEWBOX;
  if (!svg) throw new Error(`[gameArt] 插画缺少图形: ${key}`);
  return {
    svg: unwrap(svg),
    viewBox,
    // 变体图同样要压（默认图并进 variant，取图时统一走一个入口）
    variant:
      variant &&
      Object.fromEntries(
        Object.entries({ ...variant, default: svg }).map(([name, s]) => [name, unwrap(s)])
      ),
  };
};

const source: Record<string, ArtDef> = {
  ...uiArt,
  ...natureArt,
  ...foodArt,
  ...animalArt,
  ...toyArt,
};

export const ART: Record<string, ArtEntry> = Object.fromEntries(
  Object.entries(source).map(([key, def]) => [key, resolveDef(def, key)])
);

/** 已有插画的 emoji 列表（走查/单测用） */
export const artKeys = (): string[] => Object.keys(ART);

const FE0F = '\uFE0F';
/** 肤色修饰符在辅助平面（占两个码元），所以待判断的字符要按两个码元切出来再比对 */
const SKIN_TONE = /^[\u{1F3FB}-\u{1F3FF}]/u;

export const hasArt = (emoji: string): boolean => !!ART[emoji.split(FE0F).join('')];

/** 按 emoji 取插画；variant 取对应的表情变体，没有变体就退回默认图 */
export const getArt = (emoji: string, variant?: string): ArtEntry | null => {
  const entry = ART[emoji.split(FE0F).join('')];
  if (!entry) return null;
  const svg = variant ? entry.variant?.[variant] : undefined;
  return svg ? { ...entry, svg } : entry;
};

export interface ArtToken {
  art: ArtEntry | null;
  /** 原文片段（emoji 保留变体选择符，屏幕阅读器文字与断言都用它） */
  text: string;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let pattern: RegExp | null = null;
const getPattern = (): RegExp => {
  pattern ??= new RegExp(
    `(${Object.keys(ART)
      .sort((a, b) => b.length - a.length)
      .map(escapeRe)
      .join('|')})`,
    'gu'
  );
  return pattern;
};

/** 把一段文字切成「插画 / 普通文字」交替的片段 */
export function tokenize(text: string, variant?: string): ArtToken[] {
  if (!text) return [];
  // 去掉变体选择符后再查表；记下每个字符在原串的位置，输出时原样还原
  const chars: string[] = [];
  const origin: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === FE0F) continue;
    chars.push(text[i]);
    origin.push(i);
  }
  const src = chars.join('');
  const re = getPattern();
  re.lastIndex = 0;
  const out: ArtToken[] = [];
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const start = origin[m.index];
    const end = m.index + m[0].length;
    // 组合序列（❤️‍🔥、👨‍👩‍👧、🧒🏽）按单个 emoji 拼不出对应插画：成员不替换，整段留作文字
    if (src[m.index - 1] === '\u200D') continue;
    const after = end < origin.length ? text.slice(origin[end], origin[end] + 2) : '';
    if (after.startsWith('\u200D') || SKIN_TONE.test(after)) continue;
    if (m.index > last) out.push({ art: null, text: text.slice(origin[last], start) });
    out.push({
      art: getArt(m[1], variant),
      text: text.slice(start, end < origin.length ? origin[end] : text.length),
    });
    last = end;
  }
  if (last < src.length) out.push({ art: null, text: text.slice(origin[last]) });
  return out;
}
