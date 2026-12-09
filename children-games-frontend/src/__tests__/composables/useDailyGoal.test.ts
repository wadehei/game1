import { describe, it, expect, beforeEach } from 'vitest';
import { useDailyGoal } from '@/composables/useDailyGoal';
import {
  __resetDailyCache,
  beginDailyChallenge,
  dailyChallengeFor,
  dailyDateKey,
  endDailyChallenge,
} from '@/utils/dailyChallenge';

describe('useDailyGoal', () => {
  beforeEach(() => {
    localStorage.clear();
    // 活动挑战是模块内缓存，localStorage.clear() 清不掉
    __resetDailyCache();
  });

  it('普通局不显示挑战标题', () => {
    const { isDaily, dailyGoal, dailyRule } = useDailyGoal('memory');
    expect(isDaily).toBe(false);
    expect(dailyGoal).toBe('');
    expect(dailyRule).toBeNull();
  });

  it('挑战局返回当日规则标题', () => {
    const today = dailyDateKey();
    const target = dailyChallengeFor(today).gameId;
    beginDailyChallenge(today, target);

    const { isDaily, dailyGoal } = useDailyGoal(target);

    expect(isDaily).toBe(true);
    expect(dailyGoal).toContain('🎯 每日挑战：');
    expect(dailyGoal).toContain(dailyChallengeFor(today).title);
  });

  it('不是当日指定游戏时按普通局处理', () => {
    const today = dailyDateKey();
    const target = dailyChallengeFor(today).gameId;
    beginDailyChallenge(today, target);
    const other = target === 'memory' ? 'brick' : 'memory';

    expect(useDailyGoal(other).isDaily).toBe(false);
  });

  it('打卡结束后已取到的状态不翻转（守护一次性求值语义）', () => {
    const today = dailyDateKey();
    const target = dailyChallengeFor(today).gameId;
    beginDailyChallenge(today, target);

    const state = useDailyGoal(target);
    endDailyChallenge();

    // 已渲染的这一局不能因为打卡而中途改变 isDaily / 隐藏下一关
    expect(state.isDaily).toBe(true);
    // 下一次进页面才是普通局
    expect(useDailyGoal(target).isDaily).toBe(false);
  });
});
