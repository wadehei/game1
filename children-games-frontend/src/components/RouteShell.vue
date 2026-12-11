<template>
  <!--
    冷启动 / 刷新直达时，首个路由（含首页）是懒加载的：Vue 挂载后到导航完成之前，
    router-view 不渲染任何内容，页面上只有底色。这里给一个稳定的占位：
    目标标题 + 可点的「回到首页」+ 不代表任何游戏画面的加载占位。

    显示条件只有「当前路由没有任何匹配记录」一种——它只在初始导航完成前成立，
    所以预取命中、应用内切换页面都不会出现它。
    加载失败（chunk 拉不下来）时路由仍然没有匹配，占位保留，「回到首页」始终可点。
  -->
  <div
    v-if="route.matched.length === 0"
    class="route-shell"
    role="status"
    aria-live="polite"
    :aria-label="`正在打开${title}`"
  >
    <div class="route-shell__bar">
      <button class="route-shell__home" type="button" @click="goHome">回到首页</button>
    </div>

    <div class="route-shell__body">
      <div class="route-shell__title">{{ title }}</div>
      <div class="route-shell__slots" aria-hidden="true">
        <span class="route-shell__slot"></span>
        <span class="route-shell__slot"></span>
        <span class="route-shell__slot"></span>
      </div>
      <div class="route-shell__hint">正在打开…</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { describeTarget, pendingTarget } from '@/router/routePending';

const route = useRoute();
const router = useRouter();

/** 目标标题：没有记录中的目标（例如加载失败后）回落到通用标题 */
const title = computed(() => describeTarget(pendingTarget.value?.path ?? '/'));

/** 回首页不依赖网络之外的任何条件；失败时由现有的加载失败确认框接管 */
const goHome = (): void => {
  void Promise.resolve(router.replace('/')).catch(() => undefined);
};
</script>

<style scoped>
/* 普通文档流即可：此时 router-view 不渲染任何内容，没有东西需要被盖住；
   也因此天然低于确认框（AppConfirm 为 fixed + z-index 10001） */
.route-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  padding: calc(var(--sat, 0px) + 12px) 20px 24px;
  background: var(--bg-color, #f5f5f5);
  color: var(--text-color, #333);
  /* 入场不做淡入：第一帧就必须是完整的占位，否则又露出一次底色 */
}

html[data-theme='dark'] .route-shell {
  background: linear-gradient(180deg, #151a24 0%, #0f131b 100%);
  color: #e6eaf2;
}

.route-shell__bar {
  display: flex;
  align-items: center;
}

/* 文字按钮 + 不小于 44px 的触控高度 */
.route-shell__home {
  min-height: 44px;
  padding: 0 20px;
  border: none;
  border-radius: 999px;
  background: var(--card-bg, #fff);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  color: inherit;
  font-size: 15px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: opacity 0.15s ease;
}

html[data-theme='dark'] .route-shell__home {
  background: #1c2330;
}

.route-shell__home:active {
  opacity: 0.7;
}

.route-shell__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding-bottom: 8vh;
  text-align: center;
}

.route-shell__title {
  font-size: clamp(22px, 6vw, 32px);
  font-weight: 800;
  letter-spacing: 2px;
}

/* 加载占位：三个同样大小的方块，刻意不像任何游戏的棋盘或卡片 */
.route-shell__slots {
  display: grid;
  grid-template-columns: repeat(3, 56px);
  gap: 12px;
}

.route-shell__slot {
  width: 56px;
  height: 56px;
  border-radius: 14px;
  background: currentColor;
  opacity: 0.12;
  animation: route-shell-breathe 2.4s ease-in-out infinite;
}

.route-shell__slot:nth-child(2) {
  animation-delay: 0.3s;
}

.route-shell__slot:nth-child(3) {
  animation-delay: 0.6s;
}

/* 轻微的明暗呼吸，不位移、不缩放，占位位置始终稳定 */
@keyframes route-shell-breathe {
  0%,
  100% {
    opacity: 0.12;
  }
  50% {
    opacity: 0.26;
  }
}

.route-shell__hint {
  font-size: 14px;
  opacity: 0.6;
}

/* 系统「减少动态效果」：关闭呼吸，保留静态占位 */
@media (prefers-reduced-motion: reduce) {
  .route-shell__slot,
  .route-shell__home {
    animation: none;
    transition: none;
  }
}
</style>
