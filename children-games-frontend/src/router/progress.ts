import { computed, ref } from 'vue';
import type { Router } from 'vue-router';

/**
 * 路由切换进度条状态机
 *
 * 解决的问题：游戏页都是懒加载 chunk，点卡片到页面出现之间有一段空白，
 * 孩子会觉得「点了没反应」而反复戳。这里给一个顶部细进度条，让等待可见。
 *
 * 关键约束：
 * - 短于 SHOW_DELAY_MS 的导航不显示（chunk 已缓存时导航是瞬时的，闪现反而更吵）
 * - 只画视觉反馈，不阻塞、不改任何导航行为；失败/取消/重定向都要能收尾
 * - 超时兜底：任何异常导致 afterEach 没触发，15s 后强制收起，避免进度条卡死
 */

const SHOW_DELAY_MS = 220;
const TRICKLE_INTERVAL_MS = 200;
const HIDE_DELAY_MS = 240;
const SAFETY_TIMEOUT_MS = 15000;
const START_RATIO = 0.08;
const MAX_TRICKLE_RATIO = 0.9;

const visibleRef = ref(false);
const progressRef = ref(0);

/** 进度条是否可见（模板绑定用） */
export const routeProgressVisible = computed(() => visibleRef.value);
/** 当前进度 0~1（模板绑定用） */
export const routeProgressValue = computed(() => progressRef.value);

let active = false;
/** 是否已经真正显示过（用于区分「快速导航」与「已展示需收尾」） */
let shown = false;
/** 首次导航是冷启动，Splash 已在遮挡，不重复显示进度条 */
let initialNavigationSkipped = false;

let showTimer: ReturnType<typeof setTimeout> | null = null;
let trickleTimer: ReturnType<typeof setInterval> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

const clearShowTimer = (): void => {
  if (showTimer) {
    clearTimeout(showTimer);
    showTimer = null;
  }
};

const clearTrickleTimer = (): void => {
  if (trickleTimer) {
    clearInterval(trickleTimer);
    trickleTimer = null;
  }
};

const clearHideTimer = (): void => {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
};

const clearSafetyTimer = (): void => {
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
};

/** 慢速爬升：越接近 90% 越慢，等待感更自然（也不会假装已完成） */
const startTrickle = (): void => {
  clearTrickleTimer();
  trickleTimer = setInterval(() => {
    progressRef.value = Math.min(
      MAX_TRICKLE_RATIO,
      progressRef.value + (MAX_TRICKLE_RATIO - progressRef.value) * 0.12
    );
  }, TRICKLE_INTERVAL_MS);
};

const begin = (): void => {
  if (active) {
    // 重定向会连续触发 beforeEach：保持同一轮进度，不重置视觉
    return;
  }
  active = true;
  shown = false;
  clearHideTimer();
  progressRef.value = START_RATIO;

  showTimer = setTimeout(() => {
    showTimer = null;
    shown = true;
    visibleRef.value = true;
    startTrickle();
  }, SHOW_DELAY_MS);

  safetyTimer = setTimeout(() => {
    safetyTimer = null;
    finish();
  }, SAFETY_TIMEOUT_MS);
};

const finish = (): void => {
  if (!active) return;
  active = false;
  clearShowTimer();
  clearTrickleTimer();
  clearSafetyTimer();

  if (!shown) {
    // 快速导航：进度条从未出现，复位即可，不制造一次闪烁
    visibleRef.value = false;
    progressRef.value = 0;
    return;
  }

  progressRef.value = 1;
  hideTimer = setTimeout(() => {
    hideTimer = null;
    visibleRef.value = false;
    progressRef.value = 0;
    shown = false;
  }, HIDE_DELAY_MS);
};

/**
 * 安装进度条钩子。必须在其它 beforeEach 之前调用，
 * 否则前面的异步守卫（静默重登等）耗时会漏进空白期。
 */
export function installRouteProgress(router: Router): void {
  router.beforeEach(() => {
    if (!initialNavigationSkipped) {
      initialNavigationSkipped = true;
      return true;
    }
    begin();
    return true;
  });

  // afterEach 在导航失败/被取消时也会回调，统一在这里收尾
  router.afterEach(() => {
    finish();
  });

  router.onError(() => {
    finish();
  });
}
