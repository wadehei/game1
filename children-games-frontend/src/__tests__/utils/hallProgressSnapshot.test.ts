import { describe, it, expect, beforeEach } from 'vitest';
import {
  HALL_PROGRESS_SNAPSHOT_KEY,
  readHallProgressSnapshot,
  saveHallProgressSnapshot,
} from '@/utils/hallProgressSnapshot';

const row = {
  gameId: 'memory',
  currentLevel: 4,
  highScore: 120,
  stars: 7,
  achievements: [],
};

describe('hallProgressSnapshot', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('存后能原样读回', () => {
    saveHallProgressSnapshot([row, { ...row, gameId: 'brick', currentLevel: 9 }]);

    expect(readHallProgressSnapshot()).toHaveLength(2);
    expect(readHallProgressSnapshot()?.[1].currentLevel).toBe(9);
  });

  it('没有快照时返回 null', () => {
    expect(readHallProgressSnapshot()).toBeNull();
  });

  it('非法 JSON / 非数组都当作没有快照', () => {
    localStorage.setItem(HALL_PROGRESS_SNAPSHOT_KEY, '{broken');
    expect(readHallProgressSnapshot()).toBeNull();

    localStorage.setItem(HALL_PROGRESS_SNAPSHOT_KEY, '{"gameId":"memory"}');
    expect(readHallProgressSnapshot()).toBeNull();
  });

  it('过滤掉缺 gameId 的脏元素', () => {
    localStorage.setItem(
      HALL_PROGRESS_SNAPSHOT_KEY,
      JSON.stringify([row, null, { currentLevel: 3 }, 'oops'])
    );

    expect(readHallProgressSnapshot()).toEqual([row]);
  });

  it('全脏时返回 null 而不是空数组', () => {
    localStorage.setItem(HALL_PROGRESS_SNAPSHOT_KEY, JSON.stringify([null, {}]));
    expect(readHallProgressSnapshot()).toBeNull();
  });

  it('key 不与单游戏离线缓存前缀 game_progress_ 冲突', () => {
    expect(HALL_PROGRESS_SNAPSHOT_KEY.startsWith('game_progress_')).toBe(false);
  });
});
