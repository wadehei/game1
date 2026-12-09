import { getActiveDailyRule } from '@/utils/dailyChallenge';

/**
 * 每日挑战在「页面展示层」的三件套：规则 / 是否挑战局 / 开场门标题。
 *
 * 刻意用 setup 时的一次性求值，不用 computed/ref：
 * getActiveDailyRule 依赖 dailyChallenge 的模块缓存，打卡后 endDailyChallenge() 会把它清空；
 * 若改成响应式，同一次结算后 isDaily 会从 true 翻成 false，
 * 页面上的 :level-selectable / showNext / winTitle 会当场变化——那就改变了既有行为。
 *
 * 各游戏引擎（applyLevelConfig 合并规则、选关守卫、固定第 1 关）仍各自调用
 * getActiveDailyRule，本文件只收口页面层的展示状态，不碰玩法逻辑。
 */
export function useDailyGoal(gameId: string) {
  const dailyRule = getActiveDailyRule(gameId);
  return {
    dailyRule,
    isDaily: !!dailyRule,
    dailyGoal: dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '',
  };
}
