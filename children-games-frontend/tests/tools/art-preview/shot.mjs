// 插画样张截图（开发工具）：把全部插画铺成样张页并分页截图，方便一眼核对画风
// 用法：先 `npm run dev`，再
//   全量样张：node tests/tools/art-preview/shot.mjs <输出目录> [bg=white|dark|tint]
//   放大看几张：node tests/tools/art-preview/shot.mjs <输出目录> --zoom=🐹,⭐ [--variant=happy] [--bg=tint]
// 校图务必用放大模式看到 200px——缩略样张会误判描边和细节。
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', '..', '..', 'package.json'));
const { chromium } = require('@playwright/test');

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const positional = args.filter((a) => !a.startsWith('--'));
const [outDir = 'test-results/art', posBg] = positional;
const bg = flag('bg') || posBg || 'white';
const zoom = flag('zoom');
const variant = flag('variant');
const base = process.env.BASE || 'http://localhost:8080';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: zoom ? 480 : 1240, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`);
});

const url = (query) =>
  `${base}/tests/tools/art-preview/index.html?${new URLSearchParams({ bg, ...query })}`;
let total = 0;
if (zoom) {
  await page.goto(url({ e: zoom, variant }), { waitUntil: 'networkidle' });
  // 一列约 250px：列数多时把视口撑开，免得样张被裁
  const cols = await page.locator('.col').count();
  await page.setViewportSize({ width: Math.max(480, cols * 252 + 24), height: 900 });
  await page.waitForTimeout(300);
  total = cols;
  await page.screenshot({ path: join(outDir, `art-zoom-${bg}.png`), fullPage: true });
} else {
  for (let i = 0; i < 20; i += 1) {
    await page.goto(url({ page: i }), { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    const count = await page.locator('figure').count();
    if (!count) break;
    total += count;
    await page.screenshot({ path: join(outDir, `art-${bg}-${i}.png`), fullPage: true });
  }
}
console.log(
  `ok ${total} 格 -> ${outDir}${errors.length ? `\n${errors.slice(0, 10).join('\n')}` : ''}`
);
await browser.close();
if (errors.length || !total) process.exit(1);
