import { ref, type Ref } from 'vue';

/**
 * 连击计数（纯表现层）
 *
 * 只负责「连续命中的次数」与「窗口过期归零」，不参与计分——
 * 各游戏的分数平衡是调过的，加成就系数会连带改变通关难度和星级，
 * 所以这里只给飘字/音阶/徽章提供数据，是否加分由调用方自己决定。
 *
 * 窗口语义：两次命中间隔 ≤ windowMs 视为连击延续，超过则从 1 重新开始。
 */
export interface UseComboOptions {
  /** 连击窗口（毫秒），默认 2500 */
  windowMs?: number;
}

export interface UseCombo {
  /** 当前连击数（0 = 没有进行中的连击） */
  count: Ref<number>;
  /** 命中一次，返回累加后的连击数 */
  hit: (now?: number) => number;
  /** 主动清零（失误、换关、重新开局） */
  reset: () => void;
}

export function useCombo(options: UseComboOptions = {}): UseCombo {
  const windowMs = options.windowMs ?? 2500;
  const count = ref(0);
  let lastHitAt = 0;

  const hit = (now: number = Date.now()): number => {
    count.value = now - lastHitAt <= windowMs ? count.value + 1 : 1;
    lastHitAt = now;
    return count.value;
  };

  const reset = (): void => {
    count.value = 0;
    lastHitAt = 0;
  };

  return { count, hit, reset };
}
