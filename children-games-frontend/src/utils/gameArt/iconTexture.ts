/**
 * 把插画渲染成 Three.js 贴图（按 emoji 缓存，跨场景复用）。
 *
 * SVG 要先经 Image 异步解码，所以这个函数是「每帧来问」的用法：
 * 第一次调用触发加载并返回 null，就绪之后的调用才拿得到贴图。
 * 没有插画、或者环境里没有 Image（单测）时恒返回 null，调用方保持原样即可。
 */
import type { Texture } from 'three';
import { getArt } from './index';
import type { ThreeRuntime } from '@/utils/threeRuntime';

type THREE = ThreeRuntime;

const textures = new Map<string, Texture>();
const loading = new Set<string>();

export function getIconTexture(THREE: THREE, emoji: string, size = 128): Texture | null {
  const art = getArt(emoji);
  if (!art) return null;
  const key = `${emoji}@${size}`;
  const ready = textures.get(key);
  if (ready) return ready;
  if (loading.has(key) || typeof Image === 'undefined') return null;
  loading.add(key);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${art.viewBox}" width="${size}" height="${size}">${art.svg}</svg>`;
  const img = new Image();
  img.onload = () => {
    loading.delete(key);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, texture);
  };
  img.onerror = () => loading.delete(key);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return null;
}
