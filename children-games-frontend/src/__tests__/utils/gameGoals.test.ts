/**
 * 开场一句话目标文案单测
 * 覆盖：已登记游戏 / 未知 id / 与游戏名录的一致性（新增游戏不能漏写目标）
 */
import { describe, it, expect } from 'vitest';
import { GAME_GOALS, gameGoal } from '@/utils/gameGoals';
import { GAMES } from '@/utils/gameMeta';

describe('gameGoal', () => {
  it('已登记游戏返回对应目标', () => {
    expect(gameGoal('memory')).toBe(GAME_GOALS.memory);
    expect(gameGoal('brick')).toBe(GAME_GOALS.brick);
  });

  it('未登记的游戏返回空串（开场门据此不渲染目标行）', () => {
    expect(gameGoal('not-a-game')).toBe('');
    expect(gameGoal(undefined)).toBe('');
  });

  it('每条目标都是单行短句（小屏不容易折成多行）', () => {
    for (const [id, text] of Object.entries(GAME_GOALS)) {
      expect(text.includes('\n'), `${id} 含换行`).toBe(false);
      expect(text.length, `${id} 太长`).toBeLessThanOrEqual(20);
      expect(text.trim(), `${id} 为空`).not.toBe('');
    }
  });

  it('游戏名录里的每个游戏都有开场目标', () => {
    const missing = GAMES.filter((g) => !gameGoal(g.id)).map((g) => g.id);
    expect(missing).toEqual([]);
  });
});
