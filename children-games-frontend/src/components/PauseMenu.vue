<template>
  <button
    v-if="!hideButton"
    ref="btnRef"
    type="button"
    class="pause-btn"
    :class="{ docked }"
    :style="btnStyle"
    aria-label="暂停"
    @click="$emit('pause')"
  >
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4.6" height="14" rx="2.2" />
      <rect x="13.4" y="5" width="4.6" height="14" rx="2.2" />
    </svg>
  </button>

  <div v-if="show" class="pause-overlay">
    <div class="pause-content">
      <span class="pause-icon">⏸️</span>
      <div class="pause-title">游戏暂停</div>
      <button class="btn-resume" @click="$emit('resume')">继续游戏</button>
      <button class="btn-quit" @click="$emit('quit')">退出游戏</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    show: boolean;
    /** 隐藏悬浮按钮（如结算弹窗期间），仅保留弹层 */
    hideButton?: boolean;
    /** 悬浮按钮的 top 偏移（px）。按钮停靠进顶栏后不再生效 */
    btnTop?: number;
  }>(),
  {
    hideButton: false,
  }
);

defineEmits<{
  pause: [];
  resume: [];
  quit: [];
}>();

const btnRef = ref<HTMLElement | null>(null);
/** 悬浮钮是否已停靠进顶栏右侧（GameHeader 的 .pause-slot） */
const docked = ref(false);
const instance = getCurrentInstance();

const btnStyle = computed(() =>
  !docked.value && props.btnTop !== undefined ? { top: `${props.btnTop}px` } : undefined
);

/**
 * 从本组件所在位置向上找同页顶栏里的停靠槽。
 * 只在本页 DOM 子树内查找，不碰全局 document。
 */
const findSlot = (): HTMLElement | null => {
  let el: Node | null = btnRef.value ?? (instance?.vnode.el as Node | null) ?? null;
  while (el) {
    const parent = el.parentElement;
    if (!parent) return null;
    const slot = parent.querySelector<HTMLElement>('.game-header .pause-slot');
    if (slot) return slot;
    el = parent;
  }
  return null;
};

/**
 * 把暂停钮挪进顶栏，和返回/声音按钮排成一组。
 * 颜色取同栏声音按钮的计算值——各游戏页用 :deep 给 .sound-btn 定的主题会自动带上。
 */
const dock = () => {
  const btn = btnRef.value;
  if (!btn) {
    docked.value = false;
    return;
  }
  const slot = findSlot();
  if (!slot) {
    docked.value = false;
    return;
  }
  if (btn.parentElement !== slot) {
    const sibling = slot.parentElement?.querySelector<HTMLElement>('.sound-btn');
    if (sibling) {
      const cs = getComputedStyle(sibling);
      btn.style.setProperty('--pause-bg', cs.backgroundColor);
      btn.style.setProperty('--pause-fg', cs.color);
    }
    slot.appendChild(btn);
  }
  docked.value = true;
};

// 初次挂载、以及按钮从隐藏恢复显示（v-if 重建、落回原位）时重新停靠
onMounted(() => nextTick(dock));
watch(
  () => props.hideButton,
  () => nextTick(dock)
);
</script>

<style scoped>
.pause-btn {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 44px;
  height: 44px;
  padding: 0;
  background: rgba(255, 255, 255, 0.25);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 2px solid rgba(255, 255, 255, 0.3);
  color: #fff;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 20;
  transition:
    transform 0.2s ease,
    background-color 0.2s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.pause-btn svg {
  width: 20px;
  height: 20px;
  display: block;
}

/* 停靠进顶栏后：随顶栏按钮尺寸/配色，不再悬浮 */
.pause-btn.docked {
  position: static;
  width: var(--gh-btn-size, 36px);
  height: var(--gh-btn-size, 36px);
  background: var(--pause-bg, rgba(47, 60, 85, 0.08));
  color: var(--pause-fg, inherit);
  border: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  z-index: auto;
  flex-shrink: 0;
}

.pause-btn:hover {
  background-color: rgba(255, 255, 255, 0.4);
}

.pause-btn.docked:hover {
  background-color: var(--pause-bg, rgba(47, 60, 85, 0.08));
  filter: brightness(0.92);
}

.pause-btn:active {
  transform: scale(0.88);
}

@media (max-width: 480px) {
  .pause-btn.docked svg {
    width: 18px;
    height: 18px;
  }
}

.pause-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  animation: pauseFadeIn 0.25s ease;
}

@keyframes pauseFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.pause-content {
  background: #fff;
  border-radius: 24px;
  padding: 30px 26px 24px;
  text-align: center;
  width: 100%;
  max-width: 300px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  animation: pauseBounceIn 0.4s cubic-bezier(0.68, -0.55, 0.265, 1.55);
}

@keyframes pauseBounceIn {
  from {
    transform: scale(0.5);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.pause-icon {
  font-size: 48px;
  display: block;
  margin-bottom: 8px;
}

.pause-title {
  font-size: 20px;
  font-weight: bold;
  color: #333;
  margin-bottom: 20px;
}

.btn-resume,
.btn-quit {
  display: block;
  width: 100%;
  min-height: 50px;
  padding: 12px;
  border-radius: 18px;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 1px;
  border: none;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition:
    transform 0.15s ease,
    box-shadow 0.2s ease;
}

.btn-resume {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  margin-bottom: 10px;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.18),
    0 8px 18px rgba(102, 126, 234, 0.4);
}

.btn-quit {
  background: #f1f2f7;
  color: #5b6070;
  box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.08);
}

.btn-resume:active,
.btn-quit:active {
  transform: scale(0.95);
}
</style>
