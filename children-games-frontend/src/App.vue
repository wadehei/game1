<template>
  <div id="app">
    <RouteProgress />
    <!-- 冷启动 / 刷新直达时的首帧占位（仅初始导航完成前显示） -->
    <RouteShell />
    <router-view />
    <RestOverlay :show="restShow" :countdown="restCountdown" @skip="skipRest" />
    <!-- 横屏手机上只按竖屏设计的游戏页：全屏提示转回竖屏（组件很小，同步加载，进页面就要在） -->
    <RotatePrompt :show="rotateShow" />
    <AchievementToast />
    <AppToast />
    <AppConfirm />
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import { useRoute } from 'vue-router';
import RouteProgress from '@/components/RouteProgress.vue';
import RouteShell from '@/components/RouteShell.vue';
import RotatePrompt from '@/components/RotatePrompt.vue';
// 非首屏组件异步加载：减小初始 bundle 体积
const RestOverlay = defineAsyncComponent(() => import('@/components/RestOverlay.vue'));
const AchievementToast = defineAsyncComponent(() => import('@/components/AchievementToast.vue'));
const AppToast = defineAsyncComponent(() => import('@/components/AppToast.vue'));
const AppConfirm = defineAsyncComponent(() => import('@/components/AppConfirm.vue'));
import { usePlayTimeGuard } from '@/composables/usePlayTimeGuard';
import { useRotatePrompt } from '@/composables/useRotatePrompt';
import { initVoice } from '@/utils/voice';

const route = useRoute();
const { restShow, restCountdown, skipRest } = usePlayTimeGuard(() => route.path);
const { show: rotateShow } = useRotatePrompt(() => route.path);

// 预热语音引擎（首次手势后可朗读引导语）
initVoice();

// 游戏过程中防止屏幕休眠（支持 WakeLock 的浏览器）
let wakeLock: {
  release: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
} | null = null;
const requestWakeLock = async () => {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await (
        navigator as unknown as {
          wakeLock?: {
            request: (type: string) => Promise<{
              release: () => Promise<void>;
              addEventListener: (type: string, listener: () => void) => void;
            }>;
          };
        }
      ).wakeLock!.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    }
  } catch {
    // 不支持或被系统拒绝，静默降级
  }
};

const handleVisibilityForWakeLock = () => {
  if (!document.hidden) {
    requestWakeLock();
  }
};

document.addEventListener('visibilitychange', handleVisibilityForWakeLock);
requestWakeLock();
</script>

<!--
  以下为全局 intentional 样式：CSS reset、:root 变量、通用工具类（.container/.card/.btn-*）
  这些样式需要作用于整个应用，不能 scoped，因此保留在全局 <style> 中。
-->
<style>
/* ========== Global Reset & Variables ========== */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body {
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  background-color: #f5f5f5;
  width: 100%;
  height: 100%;
  /* 孩子乱滑不触发下拉刷新/橡皮筋，双击不缩放 */
  overscroll-behavior: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  /* hover 缩放动效超出视口的横向部分直接裁掉，避免出现横向滚动条 */
  overflow-x: hidden;
}

#app {
  width: 100%;
  min-height: 100vh;
}

/* 全局颜色变量 */
:root {
  --primary-color: #ff6b6b;
  --secondary-color: #4ecdc4;
  --accent-color: #ffe66d;
  --text-color: #333333;
  --text-light: #666666;
  --bg-color: #f7f7f7;
  --card-bg: #ffffff;
  /* iOS 安全区适配（刘海屏/灵动岛） */
  --sat: env(safe-area-inset-top, 0px);
  --sar: env(safe-area-inset-right, 0px);
  --sab: env(safe-area-inset-bottom, 0px);
  --sal: env(safe-area-inset-left, 0px);
}

/* 全局安全区变量（兼容旧版 Safari） */
@supports (padding: max(0px)) {
  :root {
    --sat: max(env(safe-area-inset-top, 0px), 0px);
    --sar: max(env(safe-area-inset-right, 0px), 0px);
    --sab: max(env(safe-area-inset-bottom, 0px), 0px);
    --sal: max(env(safe-area-inset-left, 0px), 0px);
  }
}

/* 通用样式 */
.container {
  padding: 20px;
}

.card {
  background: var(--card-bg);
  border-radius: 16px;
  padding: 20px;
  margin-bottom: 16px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}

.btn-primary {
  background: var(--primary-color);
  color: #fff;
  border: none;
  border-radius: 25px;
  padding: 12px 30px;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
}

.btn-secondary {
  background: var(--secondary-color);
  color: #fff;
  border: none;
  border-radius: 25px;
  padding: 12px 30px;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
}
</style>
