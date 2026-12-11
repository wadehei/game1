import { flushOfflineProgress, isOfflineFlushInFlight } from './offlineProgressSync';
import { reportOfflineFlush, type OfflineFlushTrigger } from './offlineFlushTelemetry';

/**
 * P4-STRUCT-01：离线回传的调度与上报从 main.ts 搬到本模块。
 *
 * 上报口径：一次回传运行只上报一条，由「真正发起那次回传」的触发点上报；
 * 后来加入同一次运行（single-flight）的触发点不上报。
 * - startup：冷启动补回传（空闲回调）
 * - online：网络恢复（window 'online' 事件）
 * - home：首页拉取进度前的回传
 */

let offlineFlushBound = false;

/** 冷启动补一次回传的延后上限（requestIdleCallback timeout 与 setTimeout 兜底共用） */
const STARTUP_FLUSH_DELAY_MS = 3000;

/**
 * 触发一次回传。判断与调用 flushOfflineProgress 放在同一个同步代码块内：
 * JS 单线程保证这段不会被其它触发点插进来，因此「发起者」判定是原子的。
 * 发起者上报一次；加入者只等待同一次运行，不重复上报。
 * 返回的 Promise 永不 reject：回传失败 / 上报失败都被吞掉，保持 fire-and-forget 容错。
 */
export async function triggerOfflineFlush(trigger: OfflineFlushTrigger): Promise<void> {
  try {
    const joined = isOfflineFlushInFlight();
    const result = await flushOfflineProgress();
    if (joined) return; // 加入别人的运行：不上报
    await reportOfflineFlush(result, trigger);
  } catch {
    // 回传 / 遥测失败都不影响页面：缓存与索引已由状态机保留，留待下次触发
  }
}

/**
 * T3 冷启动补回传：用户离线玩完直接杀掉页面时，online 事件永远不会来，
 * 所以启动时补发一次。延后到浏览器空闲（上限 3000ms）再跑，避免与首屏请求
 * 抢弱网带宽；无 requestIdleCallback 的环境用 setTimeout 兜底到同一上限。
 */
function scheduleStartupFlush(): void {
  const task = () => void triggerOfflineFlush('startup');
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(task, { timeout: STARTUP_FLUSH_DELAY_MS });
    return;
  }
  window.setTimeout(task, STARTUP_FLUSH_DELAY_MS);
}

/** app 级幂等：只挂一次 online 监听 + 一次启动空闲调度 */
export function installOfflineFlushTriggers(): void {
  if (typeof window === 'undefined' || offlineFlushBound) return;
  offlineFlushBound = true;
  window.addEventListener('online', () => {
    void triggerOfflineFlush('online');
  });
  scheduleStartupFlush();
}
