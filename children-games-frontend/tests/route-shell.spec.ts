import { test, expect, type Page } from '@playwright/test';

/**
 * 冷启动 / 刷新直达时的首帧占位画面（RouteShell）
 *
 * 复现方式：把目标页面的模块请求扣住，等占位画面出现后再放行——
 * 这与弱网下「页面代码还没下载完」是同一个状态（路由尚无匹配记录）。
 *
 * 本文件在开发服务器（npm run dev）上运行，扣住的是页面源码模块；
 * 构建产物下的 chunk 文件名带 hash，无法按名字定位，未在本文件覆盖。
 */

const SHELL = '.route-shell';
/** 开发服务器上记忆翻牌页面的源码模块 */
const MEMORY_PAGE_MODULE = '**/src/pages/memory/index.vue*';

/** 与 games.spec 相同的访问前置：路由守卫要求已登录 */
async function setupAccess(page: Page): Promise<void> {
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route('**/api/user/info', (route) =>
    route.fulfill(
      json({ code: 200, data: { id: 1, nickname: 'test', avatar: '🦊', level: 1, totalStars: 10 } })
    )
  );
  await page.route('**/api/game/progress**', (route) =>
    route.fulfill(json({ code: 200, data: [] }))
  );
  await page.addInitScript(() => {
    localStorage.setItem('token', 'test_token');
    localStorage.setItem('last_profile_id', '1');
    localStorage.setItem(
      'userInfo',
      JSON.stringify({ id: 1, nickname: 'test', avatar: '🦊', level: 1 })
    );
  });
}

/** 扣住记忆翻牌页面模块，直到测试调用放行函数 */
async function holdMemoryPage(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(MEMORY_PAGE_MODULE, async (route) => {
    await held;
    // 导航被放弃后浏览器可能已取消该请求，放行失败不影响断言
    await route.continue().catch(() => undefined);
  });
  return release;
}

/** 等 Splash 真正从 DOM 移除，截到的才是占位画面本身 */
const waitSplashGone = (page: Page) => expect(page.locator('#splash')).toHaveCount(0);

test.describe('冷启动首帧占位画面', () => {
  test('页面加载期间显示目标标题与「回到首页」，点击可回到首页', async ({ page }, testInfo) => {
    await setupAccess(page);
    const release = await holdMemoryPage(page);

    await page.goto('/#/memory', { waitUntil: 'domcontentloaded' });
    await waitSplashGone(page);

    const shell = page.locator(SHELL);
    await expect(shell).toBeVisible();
    await expect(shell).toContainText('记忆翻牌');
    await expect(shell.getByRole('button', { name: '回到首页' })).toBeVisible();
    await expect(shell).not.toContainText('关卡');
    await expect(shell).not.toContainText('时间');
    await expect(shell).not.toContainText('%');
    await testInfo.attach('route-shell-light', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await shell.getByRole('button', { name: '回到首页' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.home-page')).toBeVisible();
    await expect(shell).toHaveCount(0);

    release();
  });

  test('页面模块已加载过（再次进入）时不出现占位画面', async ({ page }) => {
    await setupAccess(page);
    const release = await holdMemoryPage(page);

    // 第一次进入：占位画面出现，放行后进入游戏页
    await page.goto('/#/memory', { waitUntil: 'domcontentloaded' });
    await expect(page.locator(SHELL)).toBeVisible();
    release();
    await expect(page.locator('.start-gate')).toBeVisible();
    await expect(page.locator(SHELL)).toHaveCount(0);

    // 回首页后再次进入：模块已在内存里，开场门出现时不应再出现占位画面
    // （开场门盖住顶栏的返回按钮，这里直接改地址回首页）
    await page.evaluate(() => {
      window.location.hash = '#/';
    });
    await expect(page.locator('.home-page')).toBeVisible();
    await page.evaluate(() => {
      window.location.hash = '#/memory';
    });
    await expect(page.locator('.start-gate')).toBeVisible();
    await expect(page.locator(SHELL)).toHaveCount(0);
  });

  test('页面加载失败：占位画面保留，确认框可点，仍可回到首页', async ({ page }, testInfo) => {
    await setupAccess(page);
    await page.route(MEMORY_PAGE_MODULE, (route) => route.abort('failed'));

    await page.goto('/#/memory', { waitUntil: 'domcontentloaded' });
    await waitSplashGone(page);

    // 加载失败的确认框出现在占位画面之上，按钮可点
    await expect(page.getByText('加载失败了')).toBeVisible();
    const shell = page.locator(SHELL);
    await expect(shell).toBeVisible();
    await testInfo.attach('route-shell-load-failed', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.getByRole('button', { name: '先不玩' }).click();
    await expect(page.getByText('加载失败了')).toHaveCount(0);

    // 关掉确认框后占位画面仍在，回到首页可用
    await expect(shell).toBeVisible();
    await shell.getByRole('button', { name: '回到首页' }).click();
    await expect(page.locator('.home-page')).toBeVisible();
    await expect(shell).toHaveCount(0);
  });

  test('暗色主题下占位画面使用深色底', async ({ page }, testInfo) => {
    await setupAccess(page);
    await page.addInitScript(() => {
      localStorage.setItem('theme', 'dark');
    });
    const release = await holdMemoryPage(page);

    await page.goto('/#/memory', { waitUntil: 'domcontentloaded' });
    await waitSplashGone(page);

    const shell = page.locator(SHELL);
    await expect(shell).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(shell).toHaveCSS('background-image', /gradient/);
    await expect(shell).toHaveCSS('color', 'rgb(230, 234, 242)');
    await testInfo.attach('route-shell-dark', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    release();
  });
});
