import { describe, it, expect } from 'vitest';
import { SINGLE_PLAYER_GAMES } from '@children-games/shared';
import router from '@/router';
import { games } from '@/utils/gameCatalog';
import {
  DEV_ONLY_3D_PROTOTYPES,
  GAMES_3D,
  game3dRouteName,
  gameRouteName,
  has3dVersion,
} from '@/utils/games3d';
import { prefetch3d, setPrefetchRouter } from '@/utils/prefetch';
import { DEFAULT_ROUTE_TITLE, describeTarget } from '@/router/routePending';

/**
 * 「哪些游戏有 3D 版本」的契约：这份名单只写在 utils/games3d 一处，
 * 路由表、首页徽章、页面预取、冷启动标题都必须和它对得上，漂移即红。
 * 回归背景：名单曾在三处各写一遍，斗地主在两处「有 3D」、在首页「没有」，谁也没发现。
 */
const isDev = import.meta.env.DEV;

/** 路由表里所有 /{id}-3d 形式的地址 → 对应的路由 name */
const routes3d = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const r of router.getRoutes()) {
    if (r.path.endsWith('-3d') && r.name) out[r.path.slice(1, -'-3d'.length)] = String(r.name);
  }
  return out;
};

describe('3D 游戏名单（唯一数据源 utils/games3d）', () => {
  it('名单里的游戏都已登记，开放中的与开发原型互不重叠', () => {
    const registered = new Set(SINGLE_PLAYER_GAMES.map((g) => g.id));
    for (const id of [...GAMES_3D, ...DEV_ONLY_3D_PROTOTYPES]) {
      expect(registered.has(id), id).toBe(true);
    }
    for (const id of GAMES_3D) {
      expect(DEV_ONLY_3D_PROTOTYPES, id).not.toContain(id);
    }
    expect(GAMES_3D).toHaveLength(5);
  });

  it('路由表里的 3D 路由 = 开放中的 + （仅开发环境）原型，路由名按规则生成', () => {
    const table = routes3d();
    expect(Object.keys(table).sort()).toEqual(
      [...GAMES_3D, ...(isDev ? DEV_ONLY_3D_PROTOTYPES : [])].sort()
    );
    for (const [id, name] of Object.entries(table)) {
      expect(name, id).toBe(game3dRouteName(id));
    }
  });

  it('路由名的生成规则：首字母大写再加 3D（match3 → Match33D）', () => {
    expect(gameRouteName('match3')).toBe('Match3');
    expect(game3dRouteName('memory')).toBe('Memory3D');
    expect(game3dRouteName('match3')).toBe('Match33D');
    expect(game3dRouteName('claw')).toBe('Claw3D');
  });

  it('首页只给开放中的 3D 游戏挂徽章，斗地主原型没有', () => {
    const badged = games.filter((g) => has3dVersion(g.id)).map((g) => g.id);
    expect(badged.sort()).toEqual([...GAMES_3D].sort());
    for (const id of DEV_ONLY_3D_PROTOTYPES) {
      expect(has3dVersion(id), id).toBe(false);
    }
  });

  it('预取 3D 页面时解析的路由名与路由表一致', () => {
    setPrefetchRouter(router);
    for (const id of GAMES_3D) {
      const resolved = router.resolve({ name: game3dRouteName(id) });
      expect(resolved.path, id).toBe(`/${id}-3d`);
    }
    // 没有 3D 版的游戏：解析不到，也不该去取（开发原型不在预取名单里，由上面的路由表用例单独盯）
    const devOnly: readonly string[] = DEV_ONLY_3D_PROTOTYPES;
    for (const game of SINGLE_PLAYER_GAMES) {
      if (has3dVersion(game.id) || devOnly.includes(game.id)) continue;
      expect(() => prefetch3d(game.id), game.id).not.toThrow();
    }
  });

  it('冷启动直达的标题：开放中的显示「游戏名 3D」，原型与未开放的不冒充', () => {
    for (const game of SINGLE_PLAYER_GAMES) {
      const expected = has3dVersion(game.id) ? `${game.title} 3D` : DEFAULT_ROUTE_TITLE;
      expect(describeTarget(`/${game.id}-3d`), game.id).toBe(expected);
    }
  });
});
