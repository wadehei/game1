import type { Router } from 'vue-router';

/**
 * 页面 chunk 预取
 *
 * 背景：所有游戏页都是路由级懒加载，点卡片那一刻才开始下载 chunk。
 * 首次进入（尤其 3D 页要连带 three-vendor）会有明显空白。这里在「有意图」的时机
 * （手指按下/鼠标悬停/键盘聚焦/空闲）提前把 chunk 拉进 ESM 缓存 → 真正的
 * router.push 命中缓存，几乎瞬时。
 *
 * 设计约束：
 * - 预取只是锦上添花：任何失败都静默吞掉，绝不能影响正常导航
 * - 省流模式、2G 网络不主动预取（用户点按时照常加载）
 * - 同一路由只取一次；并发触发合并
 */

const IDLE_FALLBACK_DELAY_MS = 800;
const IDLE_TIMEOUT_MS = 2000;
const MAX_IDLE_PREFETCH = 3;

let routerRef: Router | null = null;
const prefetched = new Set<string>();
const inFlight = new Set<string>();

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/** 注册 router（在 router/index.ts 创建后调用一次） */
export function setPrefetchRouter(router: Router): void {
  routerRef = router;
}

const getConnection = (): NetworkInformationLike | undefined => {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
};

/** 当前网络是否适合主动预取（省流 / 2G 下不预取） */
export function shouldPrefetch(): boolean {
  const connection = getConnection();
  if (!connection) return true;
  if (connection.saveData) return false;
  const type = connection.effectiveType;
  return type !== 'slow-2g' && type !== '2g';
}

/**
 * 预取指定名称路由的页面 chunk
 * @param name 路由 name
 * @param options.force 忽略网络判断（用户已明确表达意图时用）
 */
export function prefetchRoute(name: string, options: { force?: boolean } = {}): void {
  if (!routerRef || prefetched.has(name) || inFlight.has(name)) return;
  if (!options.force && !shouldPrefetch()) return;

  let loader: unknown;
  try {
    const { matched } = routerRef.resolve({ name });
    loader = matched[matched.length - 1]?.components?.default;
  } catch {
    // 路由名拼错 / 路由表变更：直接跳过
    return;
  }

  if (typeof loader !== 'function') {
    // 静态组件（非懒加载）没有可预取的 chunk
    prefetched.add(name);
    return;
  }

  inFlight.add(name);
  void Promise.resolve((loader as () => Promise<unknown>)())
    .then(() => {
      prefetched.add(name);
    })
    .catch(() => {
      // 网络抖动/离线：不标记完成，留给真正导航时重试
    })
    .finally(() => {
      inFlight.delete(name);
    });
}

/** 游戏 id → 路由 name（目录 id 首字母大写即路由名，如 match3 → Match3） */
export function gameRouteName(gameId: string): string {
  return gameId.charAt(0).toUpperCase() + gameId.slice(1);
}

/** 预取某个游戏的页面 chunk（手指按下/悬停即调用） */
export function prefetchGame(gameId: string): void {
  prefetchRoute(gameRouteName(gameId), { force: true });
}

/** 有 3D 版的游戏 → 3D 路由 name（与 router/index.ts 保持一致） */
const ROUTE_3D: Record<string, string> = {
  memory: 'Memory3D',
  mole: 'Mole3D',
  simon: 'Simon3D',
  match3: 'Match33D',
  claw: 'Claw3D',
  doudizhu: 'Doudizhu3D',
};

/**
 * 预取 3D 版页面（连带 three-vendor）。
 * 3D 首次进入要下 ~520KB JS，等 click 才开始太晚；手指一按下就拉。
 */
export function prefetch3d(gameId: string): void {
  const name = ROUTE_3D[gameId];
  if (name) prefetchRoute(name, { force: true });
}

/** 浏览器空闲时批量预取，最多 MAX_IDLE_PREFETCH 个 */
export function prefetchOnIdle(names: readonly string[]): void {
  if (typeof window === 'undefined') return;
  const unique = [...new Set(names)].slice(0, MAX_IDLE_PREFETCH);
  if (!unique.length) return;

  const run = (): void => {
    for (const name of unique) prefetchRoute(name);
  };

  const idle = window.requestIdleCallback;
  if (typeof idle === 'function') {
    idle(run, { timeout: IDLE_TIMEOUT_MS });
  } else {
    window.setTimeout(run, IDLE_FALLBACK_DELAY_MS);
  }
}
