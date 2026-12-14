// 状态摆拍（开发工具，不是测试）：打开路由、点开始，然后直接给指定元素加类，拍下「稳定后」的状态。
// 点亮、翻开、配对这类状态一闪而过，walk 的 SNAPWHEN 只抓得到过渡开头；这里手动把类摆上去，
// 状态会一直保持，方便放大核对阴影、发光、层级。
// 先起前端（npm run dev），再：
//   GPU=1 node tests/tools/states/states.mjs <输出目录> simon-3d ".key3d.yellow=lit"
//   GPU=1 node tests/tools/states/states.mjs <输出目录> memory-3d ".card3d=flipped:all" ".card3d=matched:0-1"
// 状态写成 <选择器>=<类名>[:序号]，序号省略=第一个，all=全部，0-1=闭区间；可以写多组，依次加上。
// 环境变量：BASE=http://localhost:8080  WIDTH=390 HEIGHT=844 DPR=2  AFTER=6000（点开始后等动画收尾 ms）
//           SETTLE=900（加完类等过渡走完 ms）  GPU=1（验收阴影/发光/3D 效果必须带，见 lib/browser.mjs）
//           CSS=".a{color:red}"     注入一段试验样式再拍（不改源码就能对照「换个写法会怎样」）
// 选择器里带 = : 等符号时整体加引号。接口全部走替身，不需要后端。
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, newMockContext } from '../lib/browser.mjs';

const BASE = process.env.BASE || 'http://localhost:8080';
const WIDTH = Number(process.env.WIDTH || 390);
const HEIGHT = Number(process.env.HEIGHT || 844);
const DPR = Number(process.env.DPR || 2);
const AFTER = Number(process.env.AFTER || 6000);
const SETTLE = Number(process.env.SETTLE || 900);
const UID = process.env.UID || '1';

const [outDir, route, ...specs] = process.argv.slice(2);
if (!outDir || !route) {
  console.error('usage: node states.mjs <outDir> <route> ["<选择器>=<类名>[:序号|all|a-b]" ...]');
  process.exit(1);
}
const mangled = [route, ...specs].find((s) => /^[a-zA-Z]:[\\/]/.test(s));
if (mangled) {
  console.error(`!! 参数被 Git Bash 转成了 Windows 路径：${mangled}
   用 MSYS_NO_PATHCONV=1 前缀重跑，或路由不带开头的 /`);
  process.exit(1);
}
const states = specs.map((spec) => {
  const [selector, rest] = spec.split('=');
  const [cls, range = '0'] = (rest || '').split(':');
  // all 用一个足够大的上界代替 Infinity：传给页面的参数要能走 JSON
  const [from, to = from] = range === 'all' ? [0, 1e9] : range.split('-').map(Number);
  if (!selector || !cls || !Number.isFinite(from) || !Number.isFinite(to) || to < from) {
    console.error(`!! 状态写法不对：${spec}（应为 选择器=类名[:序号|all|a-b]）`);
    process.exit(1);
  }
  return { selector, cls, from, to };
});
mkdirSync(outDir, { recursive: true });

const browser = await launchBrowser();
const userInfo = { id: Number(UID), nickname: '摆拍', avatar: '🦊', level: 1, totalStars: 3 };
const ctx = await newMockContext(browser, {
  width: WIDTH,
  height: HEIGHT,
  dpr: DPR,
  uid: UID,
  userInfo,
  token: 'walk_token',
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`);
});

const path = route === 'home' ? '/' : route.startsWith('/') ? route : `/${route}`;
await page.goto(`${BASE}/#${path}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1800);
if (process.env.CSS) await page.addStyleTag({ content: process.env.CSS });
const gate = page.locator('.gate-btn').first();
if (await gate.count()) await gate.click({ timeout: 5000 });
await page.waitForTimeout(AFTER);

const applied = [];
for (const { selector, cls, from, to } of states) {
  const count = await page.evaluate(
    ({ selector, cls, from, to }) => {
      let n = 0;
      document.querySelectorAll(selector).forEach((el, i) => {
        if (i >= from && i <= to) {
          el.classList.add(cls);
          n += 1;
        }
      });
      return n;
    },
    { selector, cls, from, to }
  );
  applied.push(`${selector} += ${cls} ×${count}`);
}
await page.waitForTimeout(SETTLE);

const tag =
  states
    .map(({ selector, cls }) => `${selector.replace(/^\.|\s+/g, '').replace(/\./g, '_')}-${cls}`)
    .join('+')
    .replace(/[^a-zA-Z0-9_+-]/g, '') || 'rest';
const safe = path.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'home';
const file = join(
  outDir,
  `${safe}-${tag}${process.env.GPU === '1' ? '-gpu' : '-sw'}${process.env.CSS ? '-css' : ''}.png`
);
await page.screenshot({ path: file });
console.log(`${route} -> ${file}  ${applied.join('  ')}`);
if (errors.length) {
  console.log(`   ERRORS:\n   ${errors.join('\n   ')}`);
  process.exitCode = 1;
}
await browser.close();
