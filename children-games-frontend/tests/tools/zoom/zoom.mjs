// 截图局部放大（开发工具，不是测试）：把一张 PNG 的指定区域裁出来放大另存，用来核对细节。
// 走查截图缩略着看很容易漏掉一两个像素宽的接缝、被裁掉的阴影边，校图前先放大。
//   node tests/tools/zoom/zoom.mjs <输入.png> <输出.png> <x> <y> <宽> <高> [放大倍数=4]
// 坐标是输入图的像素坐标（走查截图的 DPR=2 时，1 CSS px = 2 图像像素）。
import { readFileSync, writeFileSync } from 'node:fs';
import { launchBrowser } from '../lib/browser.mjs';

const [inPath, outPath, x, y, w, h, scale = '4'] = process.argv.slice(2);
if (!inPath || !outPath || ![x, y, w, h].every((v) => Number.isFinite(Number(v)))) {
  console.error('usage: node zoom.mjs <in.png> <out.png> <x> <y> <w> <h> [scale=4]');
  process.exit(1);
}
const b64 = readFileSync(inPath).toString('base64');
const browser = await launchBrowser();
const page = await browser.newPage();
const url = await page.evaluate(
  async ({ b64, x, y, w, h, scale }) => {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = () => rej(new Error('图片解码失败'));
      img.src = `data:image/png;base64,${b64}`;
    });
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = scale < 3;
    ctx.drawImage(img, x, y, w, h, 0, 0, w * scale, h * scale);
    return { url: c.toDataURL('image/png'), size: `${img.naturalWidth}x${img.naturalHeight}` };
  },
  { b64, x: +x, y: +y, w: +w, h: +h, scale: +scale }
);
writeFileSync(outPath, Buffer.from(url.url.split(',')[1], 'base64'));
console.log(`${inPath} (${url.size}) -> ${outPath} 区域 ${x},${y} ${w}x${h} 放大 ${scale} 倍`);
await browser.close();
