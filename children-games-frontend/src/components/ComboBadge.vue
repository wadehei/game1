<template>
  <!-- 连击徽章：达到阈值才出现，纯表现层，不参与计分 -->
  <div
    v-if="visible"
    :key="count"
    class="combo-badge"
    :style="{ top: `${top}px` }"
    aria-hidden="true"
  >
    <span class="combo-flame">🔥</span>
    <span class="combo-text">×{{ count }} 连击</span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';

/**
 * 连击徽章（纯展示）
 *
 * 定位默认按「页面顶部 66px 居中」贴放，调用方可用 `top` 微调；
 * `autoHideMs > 0` 时徽章在最后一次连击后自动隐去——适合棋盘会铺满整屏、
 * 常驻徽章会挡住内容的场景（如记忆翻牌），打砖块这类可长期驻留的用默认值 0。
 */
const props = withDefaults(
  defineProps<{
    count: number;
    min?: number;
    /** 距页面顶部的偏移（px） */
    top?: number;
    /** 最后一次连击后自动隐藏的延时（ms），0 = 不自动隐藏 */
    autoHideMs?: number;
  }>(),
  { min: 3, top: 66, autoHideMs: 0 }
);

const visible = ref(props.count >= props.min);
let hideTimer: ReturnType<typeof setTimeout> | null = null;

const clearHideTimer = () => {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
};

watch(
  () => props.count,
  (count) => {
    clearHideTimer();
    visible.value = count >= props.min;
    if (!visible.value || props.autoHideMs <= 0) return;
    hideTimer = setTimeout(() => {
      hideTimer = null;
      visible.value = false;
    }, props.autoHideMs);
  },
  // immediate：组件挂载时就已越过阈值（如直接进入连击中段）也要起算隐藏计时
  { immediate: true }
);

onBeforeUnmount(clearHideTimer);
</script>

<style scoped>
.combo-badge {
  position: absolute;
  top: 66px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.34);
  box-shadow:
    0 6px 16px rgba(0, 0, 0, 0.18),
    inset 0 1px 0 rgba(255, 255, 255, 0.25);
  color: #ffd666;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.5px;
  pointer-events: none;
  z-index: 6;
  animation: comboPop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.combo-flame {
  font-size: 15px;
  line-height: 1;
}

@keyframes comboPop {
  from {
    transform: translateX(-50%) scale(0.6);
    opacity: 0;
  }
  to {
    transform: translateX(-50%) scale(1);
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .combo-badge {
    animation: none;
  }
}
</style>
