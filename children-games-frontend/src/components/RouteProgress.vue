<template>
  <!-- 纯视觉反馈：读屏无意义，标 aria-hidden 避免干扰 -->
  <div class="route-progress" :class="{ 'is-visible': routeProgressVisible }" aria-hidden="true">
    <div class="route-progress__bar" :style="{ width: `${routeProgressValue * 100}%` }"></div>
  </div>
</template>

<script setup lang="ts">
import { routeProgressValue, routeProgressVisible } from '@/router/progress';
</script>

<style scoped>
.route-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: 10000;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.route-progress.is-visible {
  opacity: 1;
}

.route-progress__bar {
  height: 100%;
  border-radius: 0 3px 3px 0;
  background: linear-gradient(
    90deg,
    var(--primary-color, #ff6b6b) 0%,
    var(--secondary-color, #4ecdc4) 100%
  );
  box-shadow: 0 0 8px rgba(78, 205, 196, 0.55);
  transition: width 0.2s ease;
}

/* 减弱动效：保留进度可见性，去掉过渡动画 */
@media (prefers-reduced-motion: reduce) {
  .route-progress,
  .route-progress__bar {
    transition: none;
  }
}
</style>
