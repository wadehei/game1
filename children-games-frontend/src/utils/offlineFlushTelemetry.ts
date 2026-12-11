import type { FlushResult } from './offlineProgressSync';

/**
 * P3 批次 A：离线回传（flush）结果遥测。
 *
 * 只上报聚合计数（各状态条数 + 触发来源），绝不携带 gameId、关卡、分数、
 * 星级或任何用户标识；total 为 0（无事可做）时不上报，避免噪声。
 *
 * 触发来源（由 offlineFlushScheduler 统一判定，一次运行只有一个发起者上报）：
 * - startup：冷启动时 main.ts 的 T3 补回传（空闲回调）
 * - online：网络恢复（window 'online' 事件）
 * - home：首页拉取进度前的回传
 * T2（saveProgress 成功后的即时回传）刻意不接入本遥测。
 */

export type OfflineFlushTrigger = 'startup' | 'online' | 'home';

export interface OfflineFlushCounts {
  trigger: OfflineFlushTrigger;
  total: number;
  done: number;
  retry: number;
  superseded: number;
  consumed: number;
  orphan: number;
  pending: number;
  in_flight: number;
  idle: number;
}

/** 把 flush 结果折叠成「状态 → 条数」的聚合计数 */
export function buildOfflineFlushCounts(
  result: FlushResult,
  trigger: OfflineFlushTrigger
): OfflineFlushCounts {
  const items = Array.isArray(result?.items) ? result.items : [];
  const counts = {
    trigger,
    total: items.length,
    done: 0,
    retry: 0,
    superseded: 0,
    consumed: 0,
    orphan: 0,
    pending: 0,
    in_flight: 0,
    idle: 0,
  };
  for (const item of items) {
    const key = item.status.toLowerCase() as keyof Omit<OfflineFlushCounts, 'trigger' | 'total'>;
    if (key in counts) counts[key] += 1;
  }
  return counts;
}

/**
 * 上报一次 flush 的聚合计数（fire-and-forget）。
 *
 * - 懒加载 sentry.ts：main.ts 对它是动态 import，这里保持同样策略，不把
 *   @sentry/vue 拉进启动关键路径。
 * - 任何失败（含 Sentry 未初始化 / captureMessage 抛错）都被吞掉，
 *   绝不影响 flush 结果或启动流程。
 */
export async function reportOfflineFlush(
  result: FlushResult,
  trigger: OfflineFlushTrigger
): Promise<void> {
  try {
    const counts = buildOfflineFlushCounts(result, trigger);
    if (counts.total === 0) return;
    const { Sentry } = await import('./sentry');
    Sentry.captureMessage('offline_flush', { level: 'info', extra: { ...counts } });
  } catch {
    // 遥测失败不影响业务：静默吞掉
  }
}
