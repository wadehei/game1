// 全站走查截图（开发工具，不是测试）：登录态下逐个路由截「开始门 / 开局 / 连拍 / 点击反馈」
// 先起前端（npm run dev）与本地后端，再：
//   node tests/tools/walk/walk.mjs <输出目录> home memory mole math ...
// 路由写成 /memory 或 memory 都行（首页写 home）。Git Bash 下带斜杠的参数会被 MSYS 转成
// Windows 路径（/mole → D:/software/Git/mole），要么不带斜杠，要么加前缀 MSYS_NO_PATHCONV=1。
// 环境变量：
//   BASE=http://localhost:8080   API=http://localhost:3002   UID=1（本地 testLogin 的角色 id）
//   WIDTH=390 HEIGHT=844 DPR=2   AFTER=2500（点开始后首张的等待 ms）
//   FRAMES=3 STEP=700            开局后再连拍 N 张
//   WHACK=".critter.up .critter-face" SNAP=110   等到该选择器出现就点一下，SNAP ms 后抓拍反馈动效
//                                （mole-3d 的点击目标是地鼠脸，.critter 盒子本身不接事件）
//   SNAPWHEN=.key3d.lit          等到该选择器出现就立刻截图（抓点亮/消除这类转瞬状态），SNAPWAIT=超时 ms
//                                SNAPSETTLE=260 表示出现后再等这么多 ms 才拍（抓过渡走完后的稳定态）
//   MOCK=1                       所有 /api/ 请求用替身（对生产走查必带：生产关闭了 testLogin）
//   GPU=1                        用真实 GPU 渲染路径截图。验收阴影、发光、3D 效果时必须带：
//                                默认的无头壳是软件光栅化，会造出真机上不存在的假瑕疵（见 lib/browser.mjs）
// 注意：默认输出目录在 test-results/ 下，每次跑 playwright e2e 会被清空，要留存请换目录。
// 每个路由还会报「被裁」：盒子伸到视口外的可见元素（按选择器归并）。换 WIDTH/HEIGHT 做桌面 / 平板 / 横屏体检：
//   WIDTH=1280 HEIGHT=800 DPR=1 ... / WIDTH=844 HEIGHT=390 ... / WIDTH=768 HEIGHT=1024 ...
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, mockApiRoute } from '../lib/browser.mjs';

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

const browser = await launchBrowser();
let failed = 0;
for (const route of paths) {
  const ctx = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DPR,
    hasTouch: true,
    isMobile: WIDTH < 700,
  });
  // 精确匹配「站点根下的 /api/」——通配 **/api/** 会拦下 vite 的 /src/api/*.ts 源码模块导致白屏
  if (MOCK) await ctx.route(/^https?:\/\/[^/]+\/api\//, mockApiRoute(userInfo));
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
        if (process.env.SNAPSETTLE) await page.waitForTimeout(Number(process.env.SNAPSETTLE));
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
  // 被裁元素：盒子伸到视口外的可见元素。游戏页多是 overflow:hidden，页面级 scroll 量不出来，
  // 所以逐个量盒子。只报最深层的那一批并按选择器归并；装饰元素（云朵、草地）探出屏外是正常的，要看截图判断
  const clipped = await page.evaluate(() => {
    const vw = innerWidth;
    const vh = innerHeight;
    const describe = (el) => {
      const cls = (el.getAttribute('class') || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .join('.');
      return el.tagName.toLowerCase() + (cls ? `.${cls}` : '');
    };
    const hits = [];
    for (const el of document.body.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      // 可见盒子 = 自身盒子 ∩ 所有会裁剪的祖先（overflow / clip-path）：
      // 拼图切片这类「故意溢出、再被父级裁掉」的元素不算被裁
      let left = r.left;
      let top = r.top;
      let right = r.right;
      let bottom = r.bottom;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (pcs.overflow === 'visible' && pcs.clipPath === 'none') continue;
        const pr = p.getBoundingClientRect();
        left = Math.max(left, pr.left);
        top = Math.max(top, pr.top);
        right = Math.min(right, pr.right);
        bottom = Math.min(bottom, pr.bottom);
      }
      if (right <= left || bottom <= top) continue;
      const over = Math.max(right - vw, bottom - vh, -left, -top);
      if (over > 2) hits.push({ el, over, left, top, right, bottom, area: r.width * r.height });
    }
    const out = new Map();
    for (const hit of hits) {
      if (hits.some((h) => h.el !== hit.el && hit.el.contains(h.el))) continue;
      const { el, over, left, top, right, bottom, area } = hit;
      const visible =
        ((Math.min(right, vw) - Math.max(left, 0)) * (Math.min(bottom, vh) - Math.max(top, 0))) /
        area;
      const key = describe(el);
      const prev = out.get(key) || { n: 0, maxOver: 0, minVisible: 1 };
      prev.n += 1;
      prev.maxOver = Math.max(prev.maxOver, Math.round(over));
      prev.minVisible = Math.min(prev.minVisible, visible);
      out.set(key, prev);
    }
    return Array.from(
      out,
      ([k, v]) => `${k}×${v.n}(出屏${v.maxOver}px,可见${Math.round(v.minVisible * 100)}%)`
    );
  });
  console.log(
    `${route} -> ${state.url} scroll=${state.sw}x${state.sh}/${state.iw}x${state.ih}${overflow}${
      clipped.length ? `\n   被裁: ${clipped.join(' | ')}` : ''
    }${errors.length ? `\n   ERRORS:\n   ${errors.join('\n   ')}` : ''}`
  );
  if (errors.length) failed += 1;
  await ctx.close();
}
await browser.close();
console.log(failed ? `done, ${failed} 个路由有异常` : 'done, all clean');
process.exit(failed ? 1 : 0);
