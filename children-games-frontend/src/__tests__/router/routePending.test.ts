import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { RouterView, type RouteLocationNormalized, type Router } from 'vue-router';
import { SINGLE_PLAYER_GAMES } from '@children-games/shared';

/** 冷启动集成用：把记忆翻牌页面换成可以手动放行的假组件 */
const memoryPage = vi.hoisted(() => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { hold, release };
});

vi.mock('@/pages/memory/index.vue', async () => {
  await memoryPage.hold;
  return { default: { name: 'MemoryStub', render: () => h('div', { class: 'memory-stub' }) } };
});

/**
 * 首帧占位只做「记录正在解析的目标」这一件事，但状态必须严谨：
 * - 冷启动的首次导航也要记录（这是唯一会用到它的场景）
 * - 导航结束（成功 / 失败 / 取消）都要清除，不能永久停在一个旧目标上
 * - 较早的导航被取消时，不能把较晚的目标一起清掉
 */

type Hook = (...args: unknown[]) => unknown;

interface FakeRouter {
  hooks: {
    beforeEach?: Hook;
    afterEach?: Hook;
    onError?: Hook;
  };
  router: Router;
}

const createFakeRouter = (): FakeRouter => {
  const hooks: FakeRouter['hooks'] = {};
  const router = {
    beforeEach: (fn: Hook) => {
      hooks.beforeEach = fn;
    },
    afterEach: (fn: Hook) => {
      hooks.afterEach = fn;
    },
    onError: (fn: Hook) => {
      hooks.onError = fn;
    },
  } as unknown as Router;
  return { hooks, router };
};

/** 造一个路由对象：占位逻辑只按对象身份比较，内容只需 path / fullPath */
const route = (path: string, fullPath = path): RouteLocationNormalized =>
  ({ path, fullPath }) as unknown as RouteLocationNormalized;

const load = async () => await import('../../router/routePending');

describe('路由首帧占位状态', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('初始为空：没有进行中的导航', async () => {
    const { pendingTarget } = await load();
    expect(pendingTarget.value).toBeNull();
  });

  it('首次导航（冷启动）也记录目标，导航结束后清除', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    const to = route('/memory');
    expect(hooks.beforeEach?.(to)).toBe(true);
    expect(pendingTarget.value).toEqual({ path: '/memory', fullPath: '/memory' });

    hooks.afterEach?.(to);
    expect(pendingTarget.value).toBeNull();
  });

  it('等待自动登录期间目标保持记录（beforeEach 之后不自行清除）', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    hooks.beforeEach?.(route('/battle/room/42'));
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(pendingTarget.value?.path).toBe('/battle/room/42');
  });

  it('记录完整地址（含查询串）', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    hooks.beforeEach?.(route('/profiles', '/profiles?redirect=%2Fmemory'));
    expect(pendingTarget.value).toEqual({
      path: '/profiles',
      fullPath: '/profiles?redirect=%2Fmemory',
    });
  });

  it('守卫抛错 / chunk 加载失败（onError）时清除', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    const to = route('/memory-3d');
    hooks.beforeEach?.(to);
    hooks.onError?.(new Error('Failed to fetch dynamically imported module'), to);
    expect(pendingTarget.value).toBeNull();
  });

  it('导航被取消（afterEach 带 failure）时清除', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    const to = route('/tank');
    hooks.beforeEach?.(to);
    hooks.afterEach?.(to, route('/'), new Error('navigation cancelled'));
    expect(pendingTarget.value).toBeNull();
  });

  it('连续重定向以后一个目标为准，不累积', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    const first = route('/admin');
    hooks.beforeEach?.(first);
    const redirected = route('/admin/login');
    hooks.beforeEach?.(redirected);

    expect(pendingTarget.value?.path).toBe('/admin/login');

    // 重定向链只在最后一跳结束时回调一次 afterEach
    hooks.afterEach?.(redirected);
    expect(pendingTarget.value).toBeNull();
  });

  it('并发导航：后者覆盖前者；前者被取消不会清掉后者', async () => {
    const { installRoutePending, pendingTarget } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);

    const first = route('/memory');
    hooks.beforeEach?.(first);
    const second = route('/sudoku');
    hooks.beforeEach?.(second);
    expect(pendingTarget.value?.path).toBe('/sudoku');

    hooks.afterEach?.(first, route('/'), new Error('navigation cancelled'));
    expect(pendingTarget.value?.path).toBe('/sudoku');

    hooks.afterEach?.(second);
    expect(pendingTarget.value).toBeNull();
  });

  it('不改变导航行为：beforeEach 始终放行', async () => {
    const { installRoutePending } = await load();
    const { hooks, router } = createFakeRouter();
    installRoutePending(router);
    expect(hooks.beforeEach?.(route('/claw'))).toBe(true);
  });
});

describe('describeTarget：目标地址 → 显示标题', () => {
  it('每款游戏的地址给出注册表里的中文名', async () => {
    const { describeTarget } = await load();
    for (const game of SINGLE_PLAYER_GAMES) {
      expect(describeTarget(`/${game.id}`), game.id).toBe(game.title);
    }
  });

  it('3D 变体在游戏名后加「3D」', async () => {
    const { describeTarget } = await load();
    expect(describeTarget('/memory-3d')).toBe('记忆翻牌 3D');
    expect(describeTarget('/mole-3d')).toBe('打地鼠 3D');
    expect(describeTarget('/match3-3d')).toBe('消消乐 3D');
    expect(describeTarget('/doudizhu-3d')).toBe('斗地主 3D');
  });

  it('含查询串的地址同样能识别；结尾多斜杠按未知地址处理', async () => {
    const { describeTarget, DEFAULT_ROUTE_TITLE } = await load();
    expect(describeTarget('/fruit?from=daily')).toBe('接水果');
    expect(describeTarget('/simon-3d?x=1')).toBe('音乐记忆 3D');
    // 路由解析后的 to.path 不会带结尾斜杠；真出现说明不是表内地址
    expect(describeTarget('/simon-3d/')).toBe(DEFAULT_ROUTE_TITLE);
  });

  it('非游戏地址给通用标题', async () => {
    const { describeTarget, DEFAULT_ROUTE_TITLE } = await load();
    expect(DEFAULT_ROUTE_TITLE).toBe('儿童游戏乐园');
    for (const path of [
      '/',
      '',
      '/profiles',
      '/profile',
      '/user',
      '/battle',
      '/battle/room/42',
      '/feedback',
      '/admin',
      '/admin/login',
    ]) {
      expect(describeTarget(path), path).toBe(DEFAULT_ROUTE_TITLE);
    }
  });

  it('未知地址、未登记的 3D 变体、空后缀都回落到通用标题', async () => {
    const { describeTarget, DEFAULT_ROUTE_TITLE } = await load();
    for (const path of [
      '/balloon',
      '/balloon-3d',
      '/fruit-3d',
      '/-3d',
      '/3d',
      '/Memory',
      '/memory/',
      '/memory/extra',
    ]) {
      expect(describeTarget(path), path).toBe(DEFAULT_ROUTE_TITLE);
    }
  });
});

describe('与真实路由表配合', () => {
  it('路由表里每个游戏路由的标题都对应得上（含 3D 变体）', async () => {
    const { describeTarget, DEFAULT_ROUTE_TITLE } = await load();
    const { default: router } = await import('@/router');
    const titles = router
      .getRoutes()
      .filter((r) => r.name)
      .map((r) => ({ path: r.path, name: String(r.name), title: describeTarget(r.path) }));

    // 13 款主页面
    for (const game of SINGLE_PLAYER_GAMES) {
      expect(
        titles.find((t) => t.name === game.id[0].toUpperCase() + game.id.slice(1))?.title
      ).toBe(game.title);
    }
    // 6 个 3D 变体
    const threeD = titles.filter((t) => t.path.endsWith('-3d'));
    expect(threeD.map((t) => t.path).sort()).toEqual(
      ['/claw-3d', '/doudizhu-3d', '/match3-3d', '/memory-3d', '/mole-3d', '/simon-3d'].sort()
    );
    for (const t of threeD) {
      expect(t.title.endsWith(' 3D'), t.path).toBe(true);
      expect(t.title).not.toBe(DEFAULT_ROUTE_TITLE);
    }
    // 没有 3D 路由的游戏，拼出来的 -3d 地址是未知地址
    for (const game of SINGLE_PLAYER_GAMES) {
      const has3dRoute = threeD.some((t) => t.path === `/${game.id}-3d`);
      const title = describeTarget(`/${game.id}-3d`);
      if (has3dRoute) {
        expect(title).toBe(`${game.title} 3D`);
      } else {
        expect(title, `${game.id}-3d`).toBe(DEFAULT_ROUTE_TITLE);
      }
    }
    // 非游戏路由不冒充游戏
    for (const t of titles.filter((x) => !threeD.includes(x))) {
      if (!/^\/[a-z0-9]+$/.test(t.path)) {
        expect(t.title, t.path).toBe(DEFAULT_ROUTE_TITLE);
      }
    }
  });

  /** 让路由守卫与组件解析的微任务链跑几轮 */
  const settle = async (rounds = 10): Promise<void> => {
    for (let i = 0; i < rounds; i += 1) {
      await Promise.resolve();
      await nextTick();
    }
  };

  // 冷启动集成：真实 router + 真实路由表，只把游戏页换成可放行的假组件。
  // 必须放在文件最后——假组件只放行一次。
  it('冷启动直达 /memory：页面解析期间记录目标且路由未匹配，完成后清除', async () => {
    const { pendingTarget, describeTarget } = await load();
    const { storage } = await import('@/utils/storage');
    storage.setItem('token', 'route-pending-token');

    const { default: router } = await import('@/router');
    const el = document.createElement('div');
    document.body.appendChild(el);
    const app = createApp({ render: () => h(RouterView) });
    app.use(router);
    app.mount(el);

    // 直达游戏地址：与冷启动一样，当前路由还没有任何匹配记录
    const navigation = router.push('/memory');
    await settle();

    // 页面还没解析完：路由没有任何匹配记录，RouterView 不渲染，目标已记录
    expect(router.currentRoute.value.matched).toEqual([]);
    expect(el.childElementCount).toBe(0);
    expect(pendingTarget.value?.path).toBe('/memory');
    expect(describeTarget(pendingTarget.value?.path ?? '')).toBe('记忆翻牌');

    // 放行后导航完成，目标清除
    memoryPage.release();
    await navigation;
    for (let i = 0; i < 20 && pendingTarget.value !== null; i += 1) {
      await settle();
    }
    expect(router.currentRoute.value.name).toBe('Memory');
    expect(router.currentRoute.value.matched).toHaveLength(1);
    expect(pendingTarget.value).toBeNull();
    expect(el.querySelector('.memory-stub')).not.toBeNull();

    app.unmount();
    el.remove();
  });
});
