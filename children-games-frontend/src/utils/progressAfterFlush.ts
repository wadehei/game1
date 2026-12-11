import { getAllProgress, type GameProgress } from '@/api/game';
import { triggerOfflineFlush } from './offlineFlushScheduler';

/**
 * P4-STRUCT-01：首页拉取进度的封装。
 *
 * 先等离线回传结束再拉取，避免服务端「先读后写 + 拉取响应晚到」时，
 * getAllProgress 的整表覆盖把刚回传成功的新进度盖回旧值。
 * triggerOfflineFlush 自己吞掉回传失败，因此这里不需要再 catch：
 * 回传无论成败都会继续拉取。
 *
 * 依赖方向：progressAfterFlush → api/game + scheduler → offlineProgressSync → api/game，
 * 不在 api/game 里反向 import 调度器，避免循环依赖。
 */
export async function getAllProgressAfterFlush(): Promise<GameProgress[]> {
  await triggerOfflineFlush('home');
  return getAllProgress();
}
