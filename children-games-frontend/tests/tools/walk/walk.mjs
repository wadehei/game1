// 全站走查截图（开发工具，不是测试）：登录态下逐个路由截「开始门 / 开局 / 连拍 / 点击反馈」
// 先起前端（npm run dev）与本地后端，再：
//   node tests/tools/walk/walk.mjs <输出目录> home memory mole math ...
// 路由写成 /memory 或 memory 都行（首页写 home）。Git Bash 下带斜杠的参数会被 MSYS 转成
// Windows 路径（/mole → D:/software/Git/mole），要么不带斜杠，要么加前缀 MSYS_NO_PATHCONV=1。
// 环境变量：
//   BASE=http://localhost:8080   API=http://localhost:3002   UID=1（本地 testLogin 的角色 id）
//   WIDTH=390 HEIGHT=844 DPR=2   AFTER=2500（点开始后首张的等待 ms）
//   FRAMES=3 STEP=700            开局后再连拍 N 张
//   WHACK=.critter.up SNAP=110   等到该选择器出现就点一下，SNAP ms 后抓拍反馈动效
//   SNAPWHEN=.key3d.lit          等到该选择器出现就立刻截图（抓点亮/消除这类转瞬状态），SNAPWAIT=超时 ms
//   MOCK=1                       所有 /api/ 请求用替身（对生产走查必带：生产关闭了 testLogin）
// 注意：默认输出目录在 test-results/ 下，每次跑 playwright e2e 会被清空，要留存请换目录。
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', '..', '..', 'package.json'));
const { chromium } = require('@playwright/test');

const BASE = process.env.BASE || 'http://localhost:8080';
const API = process.env.API || 'http://localhost:3002';
const WIDTH = Number(process.env.WIDTH || 390);
const HEIGHT = Number(process.env.HEIGHT || 844);
const AFTER = Number(process.env.AFTER || 2500);
const DPR = Number(process.env.DPR || 2);
const UID = process.env.UID || '1';
const MOCK = process.env.MOCK === '1';

const [outDir = 'test-results/walk', ...routes] = process.argv.slice(2);
if (routes.length === 0) {
  console.error('usage: node walk.mjs <outDir> <route...>');
  process.exit(1);
}
// 被 Git Bash 转成 Windows 路径的路由会静默走错页面（实际打开的是首页），直接拦下
const mangled = routes.find((r) => /^[a-zA-Z]:[\\/]/.test(r));
if (mangled) {
  console.error(`!! 路由被 Git Bash 转成了 Windows 路径：${mangled}
   用 MSYS_NO_PATHCONV=1 前缀重跑，或路由不带开头的 /`);
  process.exit(1);
}
const paths = routes.map((r) => (r === 'home' ? '/' : r.startsWith('/') ? r : `/${r}`));
mkdirSync(outDir, { recursive: true });

// 本地开发环境用 testLogin 换真 token；MOCK 模式或换不到时用占位 token（接口由替身接住）
let token = '';
let userInfo = { id: Number(UID), nickname: '走查', avatar: '🦊', level: 1, totalStars: 3 };
if (!MOCK) {
  try {
    const res = await fetch(`${API}/api/user/login/family`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: Number(UID) }),
      signal: AbortSignal.timeout(4000),
    });
    const json = await res.json();
    token = json?.data?.accessToken || json?.data?.token || '';
    userInfo = json?.data?.userInfo || userInfo;
  } catch {
    /* 后端不在：走占位 token */
  }
}

const json = (data) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(data),
});
const mockRoute = async (route) => {
  const url = new URL(route.request().url());
  const p = url.pathname;
  if (p === '/api/user/info') return route.fulfill(json({ code: 200, data: userInfo }));
  if (p === '/api/game/progress') return route.fulfill(json({ code: 200, data: [] }));
  if (p.startsWith('/api/level/'))
    return route.fulfill(json({ code: 200, data: { override: null } }));
  if (p === '/api/voice') return route.fulfill(json({ code: 200, data: [] }));
  if (p === '/api/user/daily-task')
    return route.fulfill(
      json({
        code: 200,
        data: { completedGames: 0, playedGames: [], taskGoal: 3, rewardStars: 10, claimed: false },
      })
    );
  if (p === '/api/track') return route.fulfill(json({ code: 200 }));
  return route.fulfill(json({ code: 200, data: {} }));
};

const browser = await chromium.launch({ headless: true });
let failed = 0;
for (const route of paths) {
  const ctx = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DPR,
    hasTouch: true,
    isMobile: WIDTH < 700,
  });
  // 精确匹配「站点根下的 /api/」——通配 **/api/** 会拦下 vite 的 /src/api/*.ts 源码模块导致白屏
  if (MOCK) await ctx.route(/^https?:\/\/[^/]+\/api\//, mockRoute);
  await ctx.addInitScript(
    ({ tok, info, uid }) => {
      localStorage.setItem('token', tok);
      localStorage.setItem('refresh_token', 'walk_refresh_token');
      localStorage.setItem('last_profile_id', uid);
      localStorage.setItem('userInfo', JSON.stringify(info));
    },
    { tok: token || 'walk_token', info: userInfo, uid: UID }
  );
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`);
  });
  const safe = route.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'home';
  const shot = (name) => page.screenshot({ path: join(outDir, `${safe}-${name}.png`) });

  await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  await shot('1-gate');
  const gate = page.locator('.gate-btn').first();
  if (await gate.count()) {
    try {
      await gate.click({ timeout: 5000 });
      await page.waitForTimeout(AFTER);
      await shot('2-play');
      const frames = Number(process.env.FRAMES || 0);
      for (let i = 1; i <= frames; i += 1) {
        await page.waitForTimeout(Number(process.env.STEP || 700));
        await shot(`3-f${i}`);
      }
      if (process.env.WHACK) {
        const target = page.locator(process.env.WHACK).first();
        await target.waitFor({ state: 'visible', timeout: 12000 });
        await target.click({ timeout: 2000 });
        await page.waitForTimeout(Number(process.env.SNAP || 110));
        await shot('4-whack');
      }
      // 抓转瞬即逝的状态（如点亮、消除）：等选择器出现的那一刻直接截图
      if (process.env.SNAPWHEN) {
        await page
          .locator(process.env.SNAPWHEN)
          .first()
          .waitFor({ state: 'attached', timeout: Number(process.env.SNAPWAIT || 15000) });
        await shot('5-snap');
      }
    } catch (e) {
      failed += 1;
      console.error(`!! ${route} 交互失败: ${e.message.split('\n')[0]}`);
    }
  }
  const state = await page.evaluate(() => ({
    url: location.hash,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    iw: innerWidth,
    ih: innerHeight,
  }));
  const overflow = state.sw > state.iw ? ` !!横向溢出 ${state.sw}>${state.iw}` : '';
  console.log(
    `${route} -> ${state.url} scroll=${state.sw}x${state.sh}/${state.iw}x${state.ih}${overflow}${
      errors.length ? `\n   ERRORS:\n   ${errors.join('\n   ')}` : ''
    }`
  );
  if (errors.length) failed += 1;
  await ctx.close();
}
await browser.close();
console.log(failed ? `done, ${failed} 个路由有异常` : 'done, all clean');
process.exit(failed ? 1 : 0);
