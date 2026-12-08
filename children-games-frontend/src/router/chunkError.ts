import type { Router } from 'vue-router';
import { confirmAction } from '@/utils/confirmBus';

/**
 * 页面 chunk 加载失败的兜底
 *
 * 场景：弱网、断网瞬间、或刚发新版导致旧的 hash 文件名 404。
 * 此时 router.onError 只会中止导航——如果没人接管，用户看到的就是「点了没反应」。
 *
 * 处理：识别出 chunk 加载类错误 → 弹一个「再试一次」的确认框 → 确认后整页 reload。
 * reload 而不是重发 router.push：发版后旧 index.html 引用的 hash 已经不存在，
 * 只有重新拉 index.html 才能拿到新 manifest。
 */

const CHUNK_ERROR_PATTERNS = [
  /dynamically imported module/i, // Chrome / Vite
  /importing a module script failed/i, // Safari
  /loading chunk \d+ failed/i, // Webpack 风格（保留兼容）
  /failed to load module script/i,
];

/** 判断是否为「动态导入的页面 chunk 没拉下来」类错误 */
export function isChunkLoadError(message: string): boolean {
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(message));
}

export function installChunkErrorHandler(
  router: Router,
  reload: () => void = () => window.location.reload()
): void {
  // 同一时刻只弹一个：并发导航失败时不要叠出一摞对话框
  let prompting = false;

  router.onError((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (!isChunkLoadError(message) || prompting) return;

    prompting = true;
    void confirmAction({
      title: '加载失败了',
      detail: '网络好像不太稳，要再试一次吗？',
      confirmText: '再试一次',
      cancelText: '先不玩',
    })
      .then((retry) => {
        prompting = false;
        if (retry) reload();
      })
      .catch(() => {
        prompting = false;
      });
  });
}
