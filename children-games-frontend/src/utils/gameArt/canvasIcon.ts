/**
 * 把插画渲染成 <img>，供 canvas drawImage 使用（按 emoji+尺寸缓存）。
 *
 * 与 iconTexture.ts（Three.js 用）同款「每帧来问」的用法：
 * 第一次调用触发加载并返回 null，就绪之后的调用才拿得到图；
 * 没有插画或环境里没有 Image（单测）时恒返回 null，调用方走原 fallback 即可。
 */
import { getArt } from './index';

const images = new Map<string, HTMLImageElement>();
const loading = new Set<string>();

export function getCanvasIcon(emoji: string, px = 64): HTMLImageElement | null {
  const art = getArt(emoji);
  if (!art || typeof Image === 'undefined') return null;
  const key = `${emoji}@${px}`;
  const ready = images.get(key);
  if (ready) return ready;
  if (loading.has(key)) return null;
  loading.add(key);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${art.viewBox}" width="${px}" height="${px}">${art.svg}</svg>`;
  const img = new Image();
  img.onload = () => {
    loading.delete(key);
    images.set(key, img);
  };
  img.onerror = () => loading.delete(key);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return null;
}
