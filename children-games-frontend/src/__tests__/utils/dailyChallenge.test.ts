/**
 * 每日挑战核心单测
 * 覆盖：日期键/平移、同一天内容恒定、相邻天变化、挑战状态跨天失效、
 *       完成记录幂等、连续天数（今天未完成不算断签）
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  DAILY_RULES,
  __resetDailyCache,
  beginDailyChallenge,
  dailyChallengeFor,
  dailyDateKey,
  dailySeed,
  dailyStreak,
  endDailyChallenge,
  getActiveDailyChallenge,
  getActiveDailyRule,
  isDailyDone,
  markDailyDone,
  shiftDateKey,
} from '@/utils/dailyChallenge';
import { storage } from '@/utils/storage';
import { games } from '@/utils/gameCatalog';

describe('dailyChallenge', () => {
  beforeEach(() => {
    storage.clear();
    __resetDailyCache();
  });

  it('日期键按本地时区补零', () => {
    expect(dailyDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dailyDateKey(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('日期平移能跨月跨年', () => {
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2026-02-28', 1)).toBe('2026-03-01');
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('种子就是日期数字（便于人工核对）', () => {
    expect(dailySeed('2026-12-08')).toBe(20261208);
  });

  it('同一天的挑战恒定，且游戏来自规则池', () => {
    const a = dailyChallengeFor('2026-12-08');
    const b = dailyChallengeFor('2026-12-08');
    expect(a).toEqual(b);
    expect(DAILY_RULES.some((r) => r.gameId === a.gameId)).toBe(true);
    expect(a.title.length).toBeGreaterThan(0);
    expect(Object.keys(a.config).length).toBeGreaterThan(0);
  });

  it('相邻日期的挑战游戏会轮换', () => {
    const picked = ['2026-12-08', '2026-12-09', '2026-12-10'].map(
      (k) => dailyChallengeFor(k).gameId
    );
    expect(new Set(picked).size).toBe(3); // 三天三个不同游戏
  });

  it('规则池结构完整（新增游戏时必须补齐名称与数值参数）', () => {
    expect(DAILY_RULES.length).toBeGreaterThanOrEqual(6);
    const ids = DAILY_RULES.map((r) => r.gameId);
    expect(new Set(ids).size).toBe(ids.length); // 不允许重复登记
    for (const rule of DAILY_RULES) {
      expect(rule.name.trim(), `${rule.gameId} 缺名称`).not.toBe('');
      expect(rule.variants.length, `${rule.gameId} 档位太少`).toBeGreaterThanOrEqual(2);
      for (const variant of rule.variants) {
        expect(variant.title.trim(), `${rule.gameId} 缺规则名`).not.toBe('');
        const values = Object.values(variant.config);
        expect(values.length, `${rule.gameId} 规则没有参数`).toBeGreaterThan(0);
        expect(
          values.every((v) => typeof v === 'number' && Number.isFinite(v)),
          `${rule.gameId} 参数必须是有限数字`
        ).toBe(true);
      }
    }
  });

  it('规则池里的游戏都在大厅目录里（否则卡片会指向不存在的游戏）', () => {
    const lobbyIds = new Set(games.map((g) => g.id));
    expect(DAILY_RULES.filter((r) => !lobbyIds.has(r.gameId)).map((r) => r.gameId)).toEqual([]);
  });

  it('返回的 config 是副本，改动不会污染规则池', () => {
    const challenge = dailyChallengeFor('2026-12-08');
    const key = Object.keys(challenge.config)[0];
    challenge.config[key] = -999;
    expect(dailyChallengeFor('2026-12-08').config[key]).not.toBe(-999);
  });

  it('开始挑战后能读到，结束时清空', () => {
    beginDailyChallenge('2026-12-08', 'memory');
    expect(getActiveDailyChallenge('2026-12-08')).toEqual({
      dateKey: '2026-12-08',
      gameId: 'memory',
    });
    endDailyChallenge();
    expect(getActiveDailyChallenge('2026-12-08')).toBeNull();
  });

  it('跨天后挑战自动失效', () => {
    beginDailyChallenge('2026-12-08', 'memory');
    expect(getActiveDailyChallenge('2026-12-09')).toBeNull();
    // 失效后持久层也清掉了，不会再被读到
    expect(getActiveDailyChallenge('2026-12-08')).toBeNull();
  });

  it('只有挑战指定的游戏能拿到规则', () => {
    const key = '2026-12-08';
    const challenge = dailyChallengeFor(key);
    beginDailyChallenge(key, challenge.gameId);

    const rule = getActiveDailyRule(challenge.gameId, key);
    expect(rule?.dateKey).toBe(key);
    expect(rule?.config).toEqual(challenge.config);

    // 同一天的其他游戏拿不到规则（否则普通局会被挑战参数污染）
    const other = DAILY_RULES.find((r) => r.gameId !== challenge.gameId)?.gameId ?? 'memory';
    expect(getActiveDailyRule(other, key)).toBeNull();
  });

  it('没有挑战时普通模式拿不到任何规则', () => {
    expect(getActiveDailyRule('memory', '2026-12-08')).toBeNull();
  });

  it('完成记录同一天只记第一次成绩', () => {
    markDailyDone('2026-12-08', 'memory', 12);
    markDailyDone('2026-12-08', 'memory', 3);
    expect(isDailyDone('2026-12-08')).toBe(true);
    expect(JSON.parse(storage.getItem('daily_challenge_done_2026-12-08') || '{}').score).toBe(12);
  });

  it('连续天数：今天完成从今天数，今天没完成不算断签', () => {
    markDailyDone('2026-12-08', 'memory', 10);
    expect(dailyStreak('2026-12-08')).toBe(1);

    // 昨天也完成了 → 今天还没玩也显示 2 天，不要一早上就显示 0
    markDailyDone('2026-12-07', 'brick', 20);
    expect(dailyStreak('2026-12-08')).toBe(2);
    expect(dailyStreak('2026-12-09')).toBe(2);
  });

  it('断档后连续天数归零', () => {
    markDailyDone('2026-12-01', 'memory', 10);
    expect(dailyStreak('2026-12-08')).toBe(0);
  });

  it('连续天数从最近一次往回数，遇到断档即停', () => {
    ['2026-12-06', '2026-12-07', '2026-12-08'].forEach((k) => markDailyDone(k, 'memory', 1));
    markDailyDone('2026-12-03', 'memory', 1);
    expect(dailyStreak('2026-12-08')).toBe(3);
  });
});
