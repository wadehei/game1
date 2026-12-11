import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { h } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import type { Component } from 'vue';
import type { RouteComponent, Router } from 'vue-router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import RouteShell from '@/components/RouteShell.vue';
import { installRoutePending, pendingTarget } from '@/router/routePending';

/**
 * 首帧占位画面：冷启动 / 刷新直达时，页面组件还在加载，router-view 是空的。
 * 这里用真实 router + 可手动放行的懒加载组件复现这个窗口，验证：
 * - 加载期间有标题、有「回到首页」
 * - 导航完成后消失，之后不再出现（应用内切换页面不会闪它）
 * - 加载失败时保留，回首页仍可用
 *
 * 每个用例各建一个 router，不依赖模块重置；挂起的导航在用例结束时放行，避免串到下一个用例。
 */

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const pageStub = (name: string): RouteComponent =>
  ({ name, render: () => h('div', { class: `${name}-stub` }) }) as unknown as RouteComponent;

/** 与 App.vue 一致：占位画面和 router-view 同级 */
const Host: Component = {
  name: 'ShellHost',
  render: () => h('div', { id: 'app' }, [h(RouteShell), h(RouterView)]),
};

interface Harness {
  router: Router;
  wrapper: VueWrapper;
  memory: Deferred<RouteComponent>;
  tank: Deferred<RouteComponent>;
}

/** 所有挂起的懒加载，用例结束时统一放行 */
const openDeferreds: Array<Deferred<RouteComponent>> = [];
const mounted: Array<{ wrapper: VueWrapper; router: Router }> = [];

afterEach(async () => {
  for (const d of openDeferreds.splice(0)) {
    d.resolve(pageStub('Released'));
  }
  for (const { wrapper, router } of mounted.splice(0)) {
    await router.replace('/').catch(() => undefined);
    wrapper.unmount();
  }
});

/**
 * 在 initialPath 上冷启动应用；除首页外，各路径的页面组件都由测试手动放行
 * （/match3-3d 与 /profiles 共用同一个挂起的组件）
 */
const launch = async (initialPath: string, authGate?: Promise<void>): Promise<Harness> => {
  const memory = deferred<RouteComponent>();
  const tank = deferred<RouteComponent>();
  const other = deferred<RouteComponent>();
  openDeferreds.push(memory, tank, other);

  // 应用启动时地址栏已经在 initialPath 上（等价于冷启动 / 刷新直达）
  const history = createMemoryHistory();
  history.push(initialPath);
  const router = createRouter({
    history,
    routes: [
      { path: '/', component: pageStub('home') },
      { path: '/memory', component: () => memory.promise },
      { path: '/tank', component: () => tank.promise },
      { path: '/match3-3d', component: () => other.promise },
      { path: '/profiles', component: () => other.promise },
    ],
  });
  installRoutePending(router);
  // 与真实 router/index.ts 一致：鉴权守卫挂在占位记录钩子之后
  if (authGate) {
    router.beforeEach(async () => {
      await authGate;
      return true;
    });
  }

  const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [router] } });
  mounted.push({ wrapper, router });
  await flushPromises();
  return { router, wrapper, memory, tank };
};

const shellOf = (wrapper: VueWrapper) => wrapper.find('.route-shell');

describe('RouteShell 首帧占位画面', () => {
  it('初始导航未完成时显示：目标标题 +「回到首页」+ 加载占位', async () => {
    const { wrapper } = await launch('/memory');
    const shell = shellOf(wrapper);
    expect(shell.exists()).toBe(true);
    expect(shell.attributes('role')).toBe('status');
    expect(shell.find('.route-shell__title').text()).toBe('记忆翻牌');
    expect(shell.findAll('.route-shell__slot')).toHaveLength(3);

    const home = shell.find<HTMLButtonElement>('.route-shell__home');
    expect(home.exists()).toBe(true);
    expect(home.element.type).toBe('button');
    expect(home.text()).toBe('回到首页');
    expect(home.attributes('aria-label')).not.toBe('返回');
  });

  it('3D 变体显示带「3D」的标题', async () => {
    const { wrapper } = await launch('/match3-3d');
    expect(shellOf(wrapper).find('.route-shell__title').text()).toBe('消消乐 3D');
  });

  it('目标是非游戏地址时显示通用标题', async () => {
    const { wrapper } = await launch('/profiles');
    expect(shellOf(wrapper).find('.route-shell__title').text()).toBe('儿童游戏乐园');
  });

  it('点击「回到首页」执行 router.replace("/")', async () => {
    const { router, wrapper } = await launch('/memory');
    const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined);

    await shellOf(wrapper).find('.route-shell__home').trigger('click');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('回首页的导航出错也不会向外抛异常', async () => {
    const { router, wrapper } = await launch('/memory');
    vi.spyOn(router, 'replace').mockRejectedValue(new Error('boom'));

    await expect(
      shellOf(wrapper).find('.route-shell__home').trigger('click')
    ).resolves.toBeUndefined();
    await flushPromises();
  });

  it('目标解析完成后占位画面消失，页面出现', async () => {
    const { wrapper, memory } = await launch('/memory');
    expect(shellOf(wrapper).exists()).toBe(true);

    memory.resolve(pageStub('memory'));
    await flushPromises();

    expect(shellOf(wrapper).exists()).toBe(false);
    expect(wrapper.find('.memory-stub').exists()).toBe(true);
  });

  it('自动登录等待期间占位画面保持可见且显示目标游戏名，放行后才消失', async () => {
    const auth = deferred<void>();
    const { wrapper, memory } = await launch('/memory', auth.promise);

    // 守卫还挂着：目标已记录，页面组件与导航都没完成
    await flushPromises();
    expect(pendingTarget.value?.path).toBe('/memory');
    expect(shellOf(wrapper).exists()).toBe(true);
    expect(shellOf(wrapper).attributes('role')).toBe('status');
    expect(shellOf(wrapper).find('.route-shell__title').text()).toBe('记忆翻牌');
    expect(shellOf(wrapper).find('.route-shell__slot').exists()).toBe(true);
    expect(wrapper.find('.memory-stub').exists()).toBe(false);

    // 放行自动登录，但页面组件仍未解析完：占位不能提前消失
    auth.resolve();
    await flushPromises();
    expect(shellOf(wrapper).exists()).toBe(true);
    expect(shellOf(wrapper).find('.route-shell__title').text()).toBe('记忆翻牌');

    memory.resolve(pageStub('memory'));
    await flushPromises();
    expect(shellOf(wrapper).exists()).toBe(false);
    expect(wrapper.find('.memory-stub').exists()).toBe(true);
  });

  it('初始导航完成后不再渲染：后续切换到未加载的页面也不出现', async () => {
    const { router, wrapper, tank } = await launch('/');
    expect(shellOf(wrapper).exists()).toBe(false);
    expect(wrapper.find('.home-stub').exists()).toBe(true);

    const navigation = router.push('/tank');
    await flushPromises();
    // 新页面的组件还在加载，但首页仍在显示，不叠一层占位
    expect(shellOf(wrapper).exists()).toBe(false);
    expect(wrapper.find('.home-stub').exists()).toBe(true);

    tank.resolve(pageStub('tank'));
    await navigation;
    await flushPromises();
    expect(wrapper.find('.tank-stub').exists()).toBe(true);
    expect(shellOf(wrapper).exists()).toBe(false);
  });

  it('加载失败后占位画面仍在，回首页仍可用', async () => {
    // 路由库在开发模式下会对启动报错打一条 warn，属预期噪音
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { router, wrapper, memory } = await launch('/memory');
    memory.reject(new Error('Failed to fetch dynamically imported module'));
    await flushPromises();

    // 路由仍然没有匹配记录：占位保留
    const shell = shellOf(wrapper);
    expect(shell.exists()).toBe(true);
    // 记录中的目标已清除，标题回落为通用标题
    expect(shell.find('.route-shell__title').text()).toBe('儿童游戏乐园');

    const replace = vi.spyOn(router, 'replace');
    await shell.find('.route-shell__home').trigger('click');
    await flushPromises();
    expect(replace).toHaveBeenCalledWith('/');
    // 首页是已就绪的组件：回到首页后占位消失
    expect(wrapper.find('.home-stub').exists()).toBe(true);
    expect(shellOf(wrapper).exists()).toBe(false);
  });
});

describe('RouteShell 对既有端到端测试的约束', () => {
  /** 组件源码的样式部分，去掉注释后只剩真正的规则 */
  const styleSource = (): string => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/RouteShell.vue'), 'utf-8');
    return source.slice(source.indexOf('<style')).replace(/\/\*[\s\S]*?\*\//g, '');
  };

  it('类名不含 card，不使用开场门的类名', async () => {
    const { wrapper } = await launch('/memory');
    const classes = Array.from(shellOf(wrapper).element.querySelectorAll('*')).flatMap((el) =>
      Array.from(el.classList)
    );
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((c) => c.includes('card'))).toEqual([]);
    expect(classes.filter((c) => c === 'gate-btn' || c === 'start-gate')).toEqual([]);
  });

  it('画面上不出现「关卡」「时间」，也没有进度百分比或预计耗时', async () => {
    const { wrapper } = await launch('/memory');
    const text = shellOf(wrapper).text();
    expect(text).toContain('记忆翻牌');
    expect(text).not.toMatch(/关卡|时间|%|\d+\s*(秒|KB)/);
  });

  it('不挡确认框：占位画面不用 fixed 定位、不设 z-index', () => {
    const style = styleSource();
    expect(style).toMatch(/^<style scoped>/);
    expect(style).not.toMatch(/position:\s*fixed/);
    expect(style).not.toMatch(/z-index/);
  });

  it('暗色按应用主题（data-theme）取色，不按系统主题', () => {
    const style = styleSource();
    expect(style).toContain("html[data-theme='dark'] .route-shell");
    expect(style).toContain("html[data-theme='dark'] .route-shell__home");
    expect(style).not.toContain('prefers-color-scheme');
  });

  it('系统开启「减少动态效果」时关闭动画；入场不做淡入', () => {
    const style = styleSource();
    const reduced = style.slice(style.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation: none');
    // 入场动画会让第一帧是透明的，等于又露出一次底色
    const shellRule = style.slice(style.indexOf('.route-shell {'), style.indexOf('}'));
    expect(shellRule).not.toMatch(/animation|transition/);
  });
});
