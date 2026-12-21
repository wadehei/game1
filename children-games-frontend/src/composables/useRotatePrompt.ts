import { ref, watch, onMounted, onUnmounted } from 'vue';
import { emitGamePause, emitGameResume } from '@/utils/gameEvents';

/**
 * 只按竖屏设计的游戏页：横屏手机上（窗口又矮又宽）内容装不下、页面又不能滚动，
 * 全屏提示「转回竖屏」，期间走全局暂停/恢复事件叫停游戏（与护眼休息同一套机制）。
 *
 * 名单来自 2026-12-21 的全页面体检（844×390）：数学小怪兽的答案选项、抓娃娃机的「抓！」按钮、
 * 打地鼠下两排洞口都在屏幕外。横屏下能完整显示的页面（记忆翻牌、接水果、坦克大战、打砖块、
 * 斗地主与全部 3D 页）不在名单里，不要图省事一刀切。
 */
export const PORTRAIT_ONLY_ROUTES: ReadonlySet<string> = new Set([
  '/puzzle',
  '/mole',
  '/simon',
  '/math',
  '/match',
  '/match3',
  '/sudoku',
  '/claw',
]);

/** 「横屏手机」= 横屏且窗口很矮。手机横屏高度不超过 440；平板横屏（≥ 600）与桌面窗口不受影响 */
const LANDSCAPE_PHONE_QUERY = '(orientation: landscape) and (max-height: 520px)';

export function useRotatePrompt(routePath: () => string) {
  const show = ref(false);
  let paused = false;
  let mql: MediaQueryList | null = null;

  const update = () => {
    const next = !!mql?.matches && PORTRAIT_ONLY_ROUTES.has(routePath());
    if (next === show.value) return;
    show.value = next;
    if (next) {
      paused = true;
      emitGamePause();
    } else if (paused) {
      // 只恢复自己叫停的那一次：别的全局层（护眼休息）叫停的不归这里管
      paused = false;
      emitGameResume();
    }
  };

  onMounted(() => {
    if (typeof window.matchMedia !== 'function') return;
    mql = window.matchMedia(LANDSCAPE_PHONE_QUERY);
    mql.addEventListener('change', update);
    update();
  });
  watch(routePath, update);
  onUnmounted(() => {
    mql?.removeEventListener('change', update);
    mql = null;
  });

  return { show };
}
