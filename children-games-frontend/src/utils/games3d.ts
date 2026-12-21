/**
 * 「哪些游戏有 3D 版本」的唯一数据源。
 *
 * 首页磁贴的 3D 徽章、3D 页面预取、冷启动直达时的标题都从这里取；
 * 路由表里的 /{id}-3d 路由由契约测试对照这里防漂移（__tests__/utils/games3d.test.ts）。
 * 回归背景：这份名单曾在三处各写一遍，早已对不上——斗地主在两处「有 3D」、在首页「没有」。
 * 本模块必须零依赖：routePending 在应用入口很早就加载它。
 */

/** 对用户开放的 3D 版本游戏 */
export const GAMES_3D = ['memory', 'mole', 'simon', 'match3', 'claw'] as const;

/**
 * 只在开发环境注册路由的 3D 原型（不是对用户开放的游戏）。
 * 斗地主那份是最早的牌桌原型演示：只有发牌动画、没有玩法，生产包里不带这条路由。
 */
export const DEV_ONLY_3D_PROTOTYPES = ['doudizhu'] as const;

const GAMES_3D_SET: ReadonlySet<string> = new Set(GAMES_3D);

export const has3dVersion = (gameId: string): boolean => GAMES_3D_SET.has(gameId);

/** 游戏 id → 主页面路由的 name（目录 id 首字母大写，如 match3 → Match3） */
export const gameRouteName = (gameId: string): string =>
  gameId.charAt(0).toUpperCase() + gameId.slice(1);

/** 游戏 id → 3D 页面路由的 name（主页面路由名再加 3D，如 match3 → Match33D） */
export const game3dRouteName = (gameId: string): string => `${gameRouteName(gameId)}3D`;
