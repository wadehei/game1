// 走查类工具共用的浏览器启动与接口替身（开发工具，不是测试）
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', '..', '..', 'package.json'));
export const { chromium } = require('@playwright/test');

// GPU=1：完整版 Chromium 的无头模式，走真实 GPU 合成与光栅化（需要装了完整构建：npx playwright install chromium）。
// 默认的无头壳只有 SwiftShader 软件渲染：在带景深位移（translateZ）的图层上，边框盒外的模糊
// box-shadow 会被按瓦片裁掉——白环、泛光缺一大块，缺哪儿还随像素密度变。这是软件光栅化特有的假瑕疵，
// 用它验收会把真机上不存在的问题当成 bug，所以看阴影/发光/3D 效果一律加 GPU=1。
export async function launchBrowser() {
  try {
    return await chromium.launch(
      process.env.GPU === '1' ? { headless: true, channel: 'chromium' } : { headless: true }
    );
  } catch (e) {
    console.error(
      `!! 浏览器启动失败${
        process.env.GPU === '1'
          ? '（GPU=1 需要完整版 Chromium：npx playwright install chromium）'
          : ''
      }: ${e.message.split('\n')[0]}`
    );
    process.exit(1);
  }
}

const json = (data) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(data),
});

// 登录态下各页面会用到的接口替身；没列到的统一回 `{code:200, data:{}}`
export function mockApiRoute(userInfo) {
  return async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/user/info') return route.fulfill(json({ code: 200, data: userInfo }));
    if (p === '/api/game/progress') return route.fulfill(json({ code: 200, data: [] }));
    if (p.startsWith('/api/level/'))
      return route.fulfill(json({ code: 200, data: { override: null } }));
    if (p === '/api/voice') return route.fulfill(json({ code: 200, data: [] }));
    if (p === '/api/user/daily-task')
      return route.fulfill(
        json({
          code: 200,
          data: {
            completedGames: 0,
            playedGames: [],
            taskGoal: 3,
            rewardStars: 10,
            claimed: false,
          },
        })
      );
    if (p === '/api/track') return route.fulfill(json({ code: 200 }));
    return route.fulfill(json({ code: 200, data: {} }));
  };
}

// 装登录态 + 接口替身的浏览器上下文。精确匹配「站点根下的 /api/」——通配 **/api/** 会拦下
// vite 的 /src/api/*.ts 源码模块导致白屏
export async function newMockContext(browser, { width, height, dpr, uid, userInfo, token }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    hasTouch: true,
    isMobile: width < 700,
  });
  await ctx.route(/^https?:\/\/[^/]+\/api\//, mockApiRoute(userInfo));
  await ctx.addInitScript(
    ({ tok, info, uid }) => {
      localStorage.setItem('token', tok);
      localStorage.setItem('refresh_token', 'walk_refresh_token');
      localStorage.setItem('last_profile_id', uid);
      localStorage.setItem('userInfo', JSON.stringify(info));
    },
    { tok: token || 'walk_token', info: userInfo, uid }
  );
  return ctx;
}
