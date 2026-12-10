import { createSSRApp } from 'vue';
import { createPinia } from 'pinia';
import router from './router';
import App from './App.vue';
import { installErrorReport } from './utils/errorReport';
import { initTheme } from './utils/theme';
import './styles/dark.css';
import { flushOfflineProgress } from './utils/offlineProgressSync';
import { reportOfflineFlush, type OfflineFlushTrigger } from './utils/offlineFlushTelemetry';

// P2 离线回传：网络恢复时回传离线进度，online 监听只挂一次。
// 模块级幂等守卫防止 HMR / 重复 createApp() 造成重复注册；
// 刻意不复用 useLoading.ts:88-99 的 useNetwork()（它每次调用都注册且不移除）。
let offlineFlushBound = false;

/** P3 批次 A（T3）：冷启动补一次回传的延后上限（requestIdleCallback timeout 与 setTimeout 兜底共用） */
const STARTUP_FLUSH_DELAY_MS = 3000;

/**
 * 触发一次 flush 并上报聚合计数（fire-and-forget）。
 * 两处触发点共用：flushOfflineProgress 内部 single-flight，连发只跑一次；
 * 末尾 .catch 兜底，任何 reject 都不会变成 unhandled rejection。
 */
function runOfflineFlush(trigger: OfflineFlushTrigger): void {
  flushOfflineProgress()
    .then((result) => reportOfflineFlush(result, trigger))
    .catch(() => {
      // 回传 / 遥测失败都不影响页面：留待下次 online 或冷启动重试
    });
}

/**
 * T3 冷启动补回传：用户离线玩完直接杀掉页面时，online 事件永远不会来，
 * 所以启动时补发一次。延后到浏览器空闲（上限 3000ms）再跑，避免与首屏请求
 * 抢弱网带宽；无 requestIdleCallback 的环境用 setTimeout 兜底到同一上限。
 */
function scheduleStartupFlush(): void {
  const task = () => runOfflineFlush('startup');
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(task, { timeout: STARTUP_FLUSH_DELAY_MS });
    return;
  }
  window.setTimeout(task, STARTUP_FLUSH_DELAY_MS);
}

function bindOfflineFlush(): void {
  if (typeof window === 'undefined' || offlineFlushBound) return;
  offlineFlushBound = true;
  window.addEventListener('online', () => {
    runOfflineFlush('online');
  });
  scheduleStartupFlush();
}

export function createApp() {
  const app = createSSRApp(App);
  const pinia = createPinia();
  app.use(pinia);
  app.use(router);
  installErrorReport(app);
  // 只挂一次 online 监听 + 一次冷启动补回传（幂等守卫在函数内）
  bindOfflineFlush();
  // Sentry 放在 errorReport 之后：Vue errorHandler 由 Sentry 接管
  // （installErrorReport 的 window 监听仍生效，Sentry 额外上报云端）
  // 延迟初始化 Sentry：生产环境下等浏览器空闲时再加载，减少首屏关键路径
  if (import.meta.env.PROD) {
    const idleCallback =
      window.requestIdleCallback || ((cb: IdleRequestCallback) => setTimeout(cb, 1));
    idleCallback(() => {
      import('./utils/sentry').then(({ initSentry }) => {
        initSentry(app, router);
      });
    });
  } else {
    // 开发环境仍然同步初始化，方便调试
    import('./utils/sentry').then(({ initSentry }) => {
      initSentry(app, router);
    });
  }
  return { app };
}

// 开发环境直接挂载
if (typeof document !== 'undefined') {
  initTheme(); // 主题（index.html 已尽早预置 data-theme，这里负责系统切换监听）
  const { app } = createApp();
  app.mount('#app');
  // Vue 挂载完成后通知 Splash 屏移除（事件驱动，不再固定延时）
  document.dispatchEvent(new CustomEvent('app-ready'));
}
