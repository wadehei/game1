import { computed, shallowRef } from 'vue';
import type { RouteLocationNormalized, Router } from 'vue-router';
import { SINGLE_PLAYER_GAMES } from '@children-games/shared';

/**
 * 路由首帧占位：记录「正在解析的目标路由」
 *
 * 解决的问题：冷启动 / 刷新直达某个地址时，首个路由（含首页）是懒加载的，
 * Vue 挂载后 `<router-view>` 在导航完成前不渲染任何内容，页面上只有 body 底色。
 * 这里把解析中的目标记下来，首帧占位画面据此显示标题（见 components/RouteShell.vue）。
 *
 * 与 router/progress.ts 的区别：进度条在首次导航时跳过（Splash 已遮挡），
 * 这里首次导航也必须记录——冷启动直达恰恰是唯一需要它的场景。
 *
 * 状态语义：
 * - beforeEach 记录目标；连续重定向时以后一个为准，不累积
 * - afterEach / onError 清除。较早的导航被取消时会先回调 afterEach，
 *   只清除它自己记录的那个目标，不能把较晚的目标一起清掉（按路由对象身份判断）
 * - 只记录、只读，不阻塞、不改变任何导航行为
 */

export interface PendingTarget {
  /** 路由路径（不含查询串），如 /memory-3d */
  path: string;
  /** 完整地址（含查询串） */
  fullPath: string;
}

const pendingRef = shallowRef<PendingTarget | null>(null);
/** 正在解析的目标；没有进行中的导航时为 null（模板/组件绑定用） */
export const pendingTarget = computed(() => pendingRef.value);

/** 进行中的导航对应的路由对象，仅用于身份判断，不暴露 */
let pendingRoute: RouteLocationNormalized | null = null;

const clearIfCurrent = (to: RouteLocationNormalized): void => {
  if (pendingRoute !== to) return;
  pendingRoute = null;
  pendingRef.value = null;
};

export function installRoutePending(router: Router): void {
  router.beforeEach((to) => {
    pendingRoute = to;
    pendingRef.value = { path: to.path, fullPath: to.fullPath };
    return true;
  });

  // 导航成功 / 被取消 / 被中止都会回调 afterEach
  router.afterEach((to) => {
    clearIfCurrent(to);
  });

  // 守卫抛错、页面 chunk 加载失败时只触发 onError
  router.onError((_error, to) => {
    clearIfCurrent(to);
  });
}

/** 非游戏地址的通用标题 */
export const DEFAULT_ROUTE_TITLE = '儿童游戏乐园';

/** 3D 变体路由的后缀（路由表写作 /{id}-3d） */
const ROUTE_3D_SUFFIX = '-3d';

/**
 * 有 3D 变体路由的游戏（路由表写作 /{id}-3d）。
 * 与路由表、utils/prefetch.ts 的 ROUTE_3D 保持一致，由测试对照真实路由表防漂移；
 * 不在这里登记的 id 即使拼出 -3d 也按未知地址处理。
 */
const ROUTE_3D_GAME_IDS: readonly string[] = [
  'claw',
  'doudizhu',
  'match3',
  'memory',
  'mole',
  'simon',
];

/**
 * 把目标地址转成显示用标题。
 * 游戏地址取注册表里的中文名，3D 变体追加「3D」；其余地址给通用标题。
 * 只做字符串解析，不依赖 router 实例。
 */
export function describeTarget(path: string): string {
  const segment = path.split('?')[0].replace(/^\//, '');
  if (!segment || segment.includes('/')) return DEFAULT_ROUTE_TITLE;

  const is3d = segment.endsWith(ROUTE_3D_SUFFIX);
  const id = is3d ? segment.slice(0, -ROUTE_3D_SUFFIX.length) : segment;
  if (!id || (is3d && !ROUTE_3D_GAME_IDS.includes(id))) return DEFAULT_ROUTE_TITLE;

  const game = SINGLE_PLAYER_GAMES.find((g) => g.id === id);
  if (!game) return DEFAULT_ROUTE_TITLE;
  return is3d ? `${game.title} 3D` : game.title;
}
