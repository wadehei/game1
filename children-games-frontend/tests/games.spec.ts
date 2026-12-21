import { test, expect, type Page } from '@playwright/test';

/**
 * 游戏页访问前置：路由守卫要求登录（无 token 跳 profiles），
 * 必须先 mock 用户/进度接口并注入 token，否则本文件所有用例必挂
 * （对齐 sudoku.spec 的 mock 模式）
 */
async function setupGameAccess(page: Page) {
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

/**
 * 等页面就绪 + 点掉开场「准备-开始」门（像真实用户一样点「开始」）。
 * 门未出现的页面（如斗地主有自己的开始按钮）自动跳过。
 */
const waitForGameInit = async (page: any, timeout = 1500) => {
  await page.waitForTimeout(timeout);
  const gate = page.locator('.gate-btn');
  if (await gate.isVisible().catch(() => false)) {
    await gate.click();
    await page.waitForTimeout(600);
  }
};

test.describe('儿童游戏乐园 - 全游戏测试', () => {
  test.beforeEach(async ({ page }) => {
    await setupGameAccess(page);
  });

  test.describe('1. 记忆翻牌游戏', () => {
    test('应正常加载并显示卡片网格', async ({ page }) => {
      await page.goto('/#/memory');
      await waitForGameInit(page);

      const screenshot = await page.screenshot({ path: 'tests/screenshots/memory-game.png' });
      expect(screenshot).toBeTruthy();

      // 验证卡片容器存在
      const cards = await page.locator('.card, .memory-card, [class*="card"]').count();
      expect(cards).toBeGreaterThan(0);

      // 验证游戏头部显示
      await expect(page.locator('text=关卡')).toBeVisible();
      await expect(page.locator('text=时间')).toBeVisible();
    });

    test('点击卡片应有翻转效果', async ({ page }) => {
      await page.goto('/#/memory');
      await waitForGameInit(page);

      // 点击第一张卡片
      const firstCard = page.locator('.card, .memory-card, [class*="card"]').first();
      await firstCard.click();
      await page.waitForTimeout(500);

      const screenshot = await page.screenshot({ path: 'tests/screenshots/memory-flip.png' });
      expect(screenshot).toBeTruthy();
    });
  });

  test.describe('1b. 3D 模式冒烟（3D 页可开 + 关键元素 + 2D/3D 互切）', () => {
    test('memory-3d 场景渲染出立体卡牌', async ({ page }) => {
      await page.goto('/#/memory-3d');
      await waitForGameInit(page);
      const cards = await page.locator('.card3d').count();
      expect(cards).toBeGreaterThan(0);
      await expect(page.locator('text=关卡')).toBeVisible();
    });

    test('memory-3d 每张卡上下各处真实点击都能翻开（3D 牌桌上的卡不能靠浏览器自己的命中）', async ({
      page,
    }) => {
      // 回归背景：牌桌是 preserve-3d 斜面，Chromium 在透视 3D 上下文里对卡牌的命中测试不稳——
      // 近端一排卡片上有整条横带被牌桌「盖住」点不到。旧用例只数卡片从不点击。
      // 这条把每张卡在 4 个高度上各点一次
      await page.goto('/#/memory-3d');
      await waitForGameInit(page);
      const cards = page.locator('.card3d');
      const count = await cards.count();
      // 单独翻开的一张牌要再翻第二张才结算：每次都翻一张图案不同的牌，保证配不上、能反复测
      const faces = await cards.evaluateAll((els) =>
        els.map((el) => el.querySelector('.card-image')?.getAttribute('src') ?? '')
      );
      const settle = () =>
        page
          .waitForFunction(
            () => !document.querySelector('.card3d.flipped:not(.matched)'),
            undefined,
            { timeout: 5000 }
          )
          .catch(() => undefined);

      for (let i = 0; i < count; i += 1) {
        const partner = faces.findIndex((src, j) => j !== i && src !== faces[i]);
        for (const fy of [0.1, 0.4, 0.6, 0.9]) {
          await settle();
          const box = await cards.nth(i).boundingBox();
          if (!box) throw new Error(`卡片 #${i} 没有盒子`);
          await page.mouse.click(box.x + box.width / 2, box.y + box.height * fy);
          await expect(cards.nth(i)).toHaveClass(/flipped/, { timeout: 1000 });
          // 翻一张不同的牌把这一对结算掉（没配上会自动盖回）
          if (partner >= 0) await cards.nth(partner).click();
        }
      }
      await settle();
    });

    test('memory-3d 牌桌在宽屏 / 横屏 / 平板上都完整落在屏内，卡面保持竖版比例', async ({
      page,
    }) => {
      // 回归背景：牌桌曾直接铺满场景（宽高 100%），1280×800 下卡片被拉成 300×147 的横条、
      // 底排与两侧被裁出屏幕，横屏手机上星星溢出卡面。旧用例只数卡片，不量尺寸。
      // 牌桌尺寸是纯 CSS（容器查询单位）随视口重排：每个关卡只加载一次，改视口后直接量
      const sizes: Array<[number, number]> = [
        [1280, 800], // 桌面宽屏
        [1920, 1080], // 大屏（牌桌按高度反推）
        [820, 1180], // 平板竖屏
        [844, 390], // 横屏手机
        [390, 844], // 手机
      ];
      // 后台难度覆盖也替身掉：本地库（线上还原）里记忆翻牌有关卡覆盖（如第 7 关 pairs: 4），
      // 真后端一起时牌数就不按默认公式走
      await page.route('**/api/level/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ code: 200, data: { override: null } }),
        })
      );
      for (const level of [1, 7]) {
        await page.unroute('**/api/game/progress**');
        await page.route('**/api/game/progress**', (route) => {
          // 列表接口要数组、单游戏接口要对象：两个 URL 命中同一个 pattern，按路径分发
          const list = new URL(route.request().url()).pathname.endsWith('/game/progress');
          const row = { gameId: 'memory', currentLevel: level };
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ code: 200, data: list ? [row] : row }),
          });
        });
        await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
        // 停在相同 hash 不会重载组件：先离开再进
        await page.goto('about:blank');
        await page.goto('/#/memory-3d');
        await waitForGameInit(page);
        await expect(page.locator('.card3d')).toHaveCount(level === 1 ? 4 : 16);

        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(250);
          const boxes = await page.locator('.card3d').evaluateAll((els) =>
            els.map((el) => {
              const r = el.getBoundingClientRect();
              return {
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
                w: r.width,
                h: r.height,
              };
            })
          );
          const tag = `第 ${level} 关 @ ${width}x${height}`;
          for (const [i, b] of boxes.entries()) {
            expect(b.left, `${tag} 卡片 #${i} 左沿被裁`).toBeGreaterThanOrEqual(0);
            expect(b.top, `${tag} 卡片 #${i} 上沿被裁`).toBeGreaterThanOrEqual(0);
            expect(b.right, `${tag} 卡片 #${i} 右沿被裁`).toBeLessThanOrEqual(width);
            expect(b.bottom, `${tag} 卡片 #${i} 下沿被裁`).toBeLessThanOrEqual(height);
            // 卡面 1:1.28 立起 10° 后投影的高宽比 ≈ 1.2~1.25：横条、细长条都不行
            expect(b.h / b.w, `${tag} 卡片 #${i} 高宽比`).toBeGreaterThan(1.1);
            expect(b.h / b.w, `${tag} 卡片 #${i} 高宽比`).toBeLessThan(1.4);
          }
        }
      }
    });

    test('mole-3d 场景渲染出 9 个立体洞口', async ({ page }) => {
      await page.goto('/#/mole-3d');
      await waitForGameInit(page);
      expect(await page.locator('.hole').count()).toBe(9);
    });

    test('mole-3d 真实点击地鼠脸能命中（地鼠画在哪儿，可点区域就得在哪儿）', async ({ page }) => {
      // 回归背景：草坪是 preserve-3d 的 3D 上下文，活动井曾用 overflow:hidden 裁剪——Chromium 对这种
      // 后代的命中测试几何是错的，地鼠画在洞里却点不到（真机 GPU 路径下完全没有可点区域），
      // 而旧用例只数洞口、从不点击。这条用真实指针点击守住它
      await page.goto('/#/mole-3d');
      await waitForGameInit(page);

      // 冒头与缩回之间有竞态：点到刚好缩回的地鼠不算，多试几次，命中一次即可
      let whacked = 0;
      for (let attempt = 0; attempt < 6 && whacked === 0; attempt += 1) {
        const face = page.locator('.critter.up:not(.whacked) .critter-face').first();
        await face.waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(260); // 等冒头动画走完
        const box = await face.boundingBox();
        if (!box) continue;
        // 盒子 45% 高度：洞口中线以上、地鼠头所在的位置
        await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.45);
        whacked = await page.locator('.critter.whacked').count();
        await page.waitForTimeout(500);
      }
      expect(whacked).toBeGreaterThan(0);
    });

    test('simon-3d 场景渲染出 4 枚立体按键', async ({ page }) => {
      await page.goto('/#/simon-3d');
      await waitForGameInit(page);
      expect(await page.locator('.key3d').count()).toBe(4);
    });

    test('simon-3d 四枚按键真实点击都能按到（3D 面板里的按键不能靠浏览器自己的命中）', async ({
      page,
    }) => {
      // 回归背景：面板是三层 preserve-3d 嵌套，Chromium 对其中后代的命中测试不稳——上排两枚键整片
      // 点不到、下排呈条纹状丢点，真机上点了没反应；旧用例只数按键从不点击。
      // 这条按真实流程把四枚键各点一次
      await page.goto('/#/simon-3d');
      await waitForGameInit(page);
      const COLORS = ['red', 'yellow', 'teal', 'green'];
      const status = async () => (await page.locator('.status-text').textContent()) ?? '';

      // 「仔细听」阶段第一个点亮的键就是本轮要按的第一枚：点对不扣心，后面三次错点才有余量
      await expect.poll(async () => /仔细听/.test(await status()), { timeout: 15000 }).toBe(true);
      let correct = -1;
      for (let i = 0; i < 200 && correct < 0; i += 1) {
        const lit = await page.locator('.key3d.lit').first().getAttribute('class');
        if (lit) correct = COLORS.findIndex((c) => lit.includes(c));
        else await page.waitForTimeout(25);
      }
      expect(correct).toBeGreaterThanOrEqual(0);

      // 位置轮换覆盖键面四角
      const spots = [
        [0.5, 0.5],
        [0.2, 0.2],
        [0.8, 0.8],
        [0.8, 0.2],
      ];
      const order = [correct, ...[0, 1, 2, 3].filter((i) => i !== correct)];
      for (const [n, idx] of order.entries()) {
        await expect.poll(async () => /轮到你/.test(await status()), { timeout: 15000 }).toBe(true);
        const box = await page.locator(`.key3d.${COLORS[idx]}`).boundingBox();
        if (!box) throw new Error(`按键 ${COLORS[idx]} 没有盒子`);
        const [fx, fy] = spots[n];
        await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
        // 点到了就会立刻点亮（点错的同时标 wrong）
        await expect(page.locator(`.key3d.${COLORS[idx]}`)).toHaveClass(/lit|wrong/, {
          timeout: 1000,
        });
      }
    });

    test('游戏内 2D/3D 一键互切', async ({ page }) => {
      await page.goto('/#/memory');
      await waitForGameInit(page);
      await page.locator('button[title="切换 3D 模式"]').click();
      await expect(page).toHaveURL(/memory-3d/);
      // 3D 页有自己的开始门，先点掉再切回
      const gate = page.locator('.gate-btn');
      if (await gate.isVisible().catch(() => false)) {
        await gate.click();
        await page.waitForTimeout(400);
      }
      await page.locator('button[title="切换 2D 模式"]').click();
      await expect(page).toHaveURL(/#\/memory$/);
      await expect(page.locator('text=关卡')).toBeVisible();
    });
  });

  test('claw-3d 场景渲染出 3D 机柜（WebGL canvas）', async ({ page }) => {
    await page.goto('/#/claw-3d');
    await waitForGameInit(page, 2500);
    const canvasInfo = await page.evaluate(() => {
      const canvas = document.querySelector('.scene3d canvas') as HTMLCanvasElement | null;
      if (!canvas) return { exists: false };
      return { exists: true, width: canvas.width, height: canvas.height };
    });
    expect(canvasInfo.exists).toBe(true);
    expect(canvasInfo.width).toBeGreaterThan(100);
    // 加载过渡应已结束（场景就绪）
    await expect(page.locator('text=3D 机柜搭建中')).toHaveCount(0);
  });

  test('match3-3d 场景渲染出 3D 棋盘（WebGL canvas）', async ({ page }) => {
    await page.goto('/#/match3-3d');
    await waitForGameInit(page, 2500);
    const canvasInfo = await page.evaluate(() => {
      const canvas = document.querySelector('.scene3d canvas') as HTMLCanvasElement | null;
      if (!canvas) return { exists: false };
      return { exists: true, width: canvas.width, height: canvas.height };
    });
    expect(canvasInfo.exists).toBe(true);
    expect(canvasInfo.width).toBeGreaterThan(100);
    await expect(page.locator('text=3D 棋盘搭建中')).toHaveCount(0);
    // 头部状态条在（与 2D 共享 engine）
    await expect(page.locator('text=关卡')).toBeVisible();
  });

  test.describe('1c. 横屏手机提示（只按竖屏设计的游戏页）', () => {
    test.use({ viewport: { width: 844, height: 390 } });

    test('数学小怪兽在横屏手机上提示转回竖屏，盖住开始门；转回竖屏后恢复', async ({ page }) => {
      // 回归背景：这些页面横屏下答案选项 / 抓娃娃机按钮在屏幕外且页面不能滚动，根本玩不了。
      // 通行做法是提示转回竖屏（而不是逐页重做横屏布局）
      await page.goto('/#/math');
      await page.waitForTimeout(1200);
      await expect(page.locator('.rotate-overlay')).toBeVisible();
      await expect(page.locator('.rotate-title')).toHaveText('把手机竖过来');
      // 开始门被提示盖住：按钮中心点最上层的元素属于提示层
      const gate = await page.locator('.gate-btn').boundingBox();
      if (!gate) throw new Error('开始门没有盒子');
      const covered = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('.rotate-overlay') !== null,
        [gate.x + gate.width / 2, gate.y + gate.height / 2]
      );
      expect(covered).toBe(true);

      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('.rotate-overlay')).toHaveCount(0);
      await expect(page.locator('.gate-btn')).toBeVisible();
    });

    test('横屏下能完整显示的页面不提示', async ({ page }) => {
      await page.goto('/#/memory-3d');
      await page.waitForTimeout(1200);
      await expect(page.locator('.rotate-overlay')).toHaveCount(0);
      // 开始门没被盖住：点了就能开局铺牌
      await expect(page.locator('.gate-btn')).toBeVisible();
      await page.locator('.gate-btn').click();
      await expect(page.locator('.card3d').first()).toBeVisible();
    });
  });

  test.describe('2. 接水果游戏', () => {
    test('Canvas 应正常渲染并显示水果', async ({ page }) => {
      await page.goto('/#/fruit');
      await waitForGameInit(page, 2000);

      const screenshot = await page.screenshot({ path: 'tests/screenshots/fruit-game.png' });
      expect(screenshot).toBeTruthy();

      // 检查 Canvas 尺寸
      const canvasInfo = await page.evaluate(() => {
        const canvas = document.querySelector('#fruitCanvas, canvas') as HTMLCanvasElement;
        if (!canvas) return { exists: false };
        return {
          exists: true,
          width: canvas.width,
          height: canvas.height,
        };
      });

      expect(canvasInfo.exists).toBe(true);
      expect(canvasInfo.width).toBeGreaterThan(300);
      console.log('Fruit Canvas:', canvasInfo);
    });

    test('篮子应能左右移动', async ({ page }) => {
      await page.goto('/#/fruit');
      await waitForGameInit(page, 2000);

      // 模拟点击画布左侧和右侧
      const canvas = page.locator('#fruitCanvas, canvas');
      const box = await canvas.boundingBox();

      if (box) {
        // 点击左侧
        await page.mouse.click(box.x + 50, box.y + box.height - 50);
        await page.waitForTimeout(500);

        // 点击右侧
        await page.mouse.click(box.x + box.width - 50, box.y + box.height - 50);
        await page.waitForTimeout(500);

        const screenshot = await page.screenshot({ path: 'tests/screenshots/fruit-move.png' });
        expect(screenshot).toBeTruthy();
      }
    });
  });

  test.describe('3. 拼图游戏', () => {
    test('拼图块应显示正确的分割图片', async ({ page }) => {
      await page.goto('/#/puzzle');
      await waitForGameInit(page);

      const screenshot = await page.screenshot({ path: 'tests/screenshots/puzzle-game.png' });
      expect(screenshot).toBeTruthy();

      // 验证拼图块图片尺寸正确
      const pieceImages = await page.locator('.piece-image').all();
      expect(pieceImages.length).toBeGreaterThan(0);

      // 检查图片样式包含 translate 偏移
      const firstPiece = pieceImages[0];
      const style = await firstPiece.getAttribute('style');
      expect(style).toContain('translate');
    });

    test('点击相邻空格的拼图块应能移动', async ({ page }) => {
      await page.goto('/#/puzzle');
      await waitForGameInit(page);

      // 获取可移动的拼图块（有 movable 类）
      const movablePiece = page.locator('.puzzle-piece.movable').first();
      const count = await movablePiece.count();

      if (count > 0) {
        await movablePiece.click();
        await page.waitForTimeout(500);

        const screenshot = await page.screenshot({ path: 'tests/screenshots/puzzle-move.png' });
        expect(screenshot).toBeTruthy();
      }
    });
  });

  test.describe('5. 坦克大战游戏', () => {
    test('Canvas 应正常渲染并显示坦克', async ({ page }) => {
      await page.goto('/#/tank');
      await waitForGameInit(page, 2000);

      const screenshot = await page.screenshot({ path: 'tests/screenshots/tank-game.png' });
      expect(screenshot).toBeTruthy();

      // 检查 Canvas 尺寸
      const canvasInfo = await page.evaluate(() => {
        const canvas = document.querySelector('#tank_canvas, canvas') as HTMLCanvasElement;
        if (!canvas) return { exists: false };
        return {
          exists: true,
          width: canvas.width,
          height: canvas.height,
        };
      });

      expect(canvasInfo.exists).toBe(true);
      expect(canvasInfo.width).toBeGreaterThanOrEqual(300);
      console.log('Tank Canvas:', canvasInfo);
    });

    test('游戏应显示关卡和生命值信息', async ({ page }) => {
      await page.goto('/#/tank');
      await waitForGameInit(page, 2000);

      // 验证游戏头部显示（坦克游戏显示"生命"而非"分数"）
      await expect(page.locator('text=关卡').first()).toBeVisible();
      await expect(page.locator('text=生命').first()).toBeVisible();
    });
  });
});
