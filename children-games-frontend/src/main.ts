import { createSSRApp } from 'vue';
import { createPinia } from 'pinia';
import router from './router';
import App from './App.vue';
import { installErrorReport } from './utils/errorReport';
import { initTheme } from './utils/theme';
import './styles/dark.css';
import { flushOfflineProgress } from './utils/offlineProgressSync';

// P2 离线回传：网络恢复时回传离线进度，online 监听只挂一次。
// 模块级幂等守卫防止 HMR / 重复 createApp() 造成重复注册；
// 刻意不复用 useLoading.ts:88-99 的 useNetwork()（它每次调用都注册且不移除）。
let offlineFlushBound = false;
function bindOfflineFlush(): void {
  if (typeof window === 'undefined' || offlineFlushBound) return;
  offlineFlushBound = true;
  window.addEventListener('online', () => {
    void flushOfflineProgress();
  });
}

export function createApp() {
  const app = createSSRApp(App);
  const pinia = createPinia();
  app.use(pinia);
  app.use(router);
  installErrorReport(app);
  // 只挂一次 online 监听：网络恢复时回传离线进度（幂等守卫在函数内）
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
