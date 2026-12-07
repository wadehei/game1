<template>
  <div v-if="show" class="start-gate" role="dialog" aria-label="游戏开始门">
    <div class="gate-card">
      <!-- 游戏图标：有插画的 emoji 显示插画（如 🐹），否则原样显示 -->
      <EmojiText class="gate-icon" :text="icon" aria-hidden="true" />
      <span v-if="title" class="gate-title">{{ title }}</span>
      <button ref="btnRef" class="gate-btn" type="button" @click="onBegin">
        <span class="gate-btn-icon" aria-hidden="true">▶</span>
        <span>开始</span>
      </button>
      <span class="gate-hint">{{ hint }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import EmojiText from '@/components/EmojiText.vue';
import { soundManager } from '@/utils/sound';
import { haptic } from '@/utils/haptics';

/**
 * 开场「准备-开始」门：
 * 挂载后先展示玩法图标与大开始按钮，计时器/游戏循环等真正的开局逻辑
 * 由父组件在 @begin 里执行（initGame）——保证倒计时从孩子按下开始才算。
 *
 * 注意：显隐用 v-if 同步卸载 + 纯 CSS animation 入场，
 * 不用 <transition>（后台标签页 rAF 停摆会冻住 transition 永不卸载）。
 */
const props = withDefaults(
  defineProps<{
    show: boolean;
    /** 游戏图标（emoji，有插画时显示插画），如 🐹 */
    icon: string;
    /** 顶部小标题，如「第 3 关」 */
    title?: string;
    /** 按钮下提示语 */
    hint?: string;
  }>(),
  { title: '', hint: '准备好了就点开始！' }
);

const emit = defineEmits<{ begin: [] }>();

const btnRef = ref<HTMLButtonElement | null>(null);

const onBegin = () => {
  if (!props.show) return;
  soundManager.playWhoosh();
  haptic('medium');
  emit('begin');
};

onMounted(() => {
  btnRef.value?.focus({ preventScroll: true });
});

// 反复进出页面（keep-alive 场景）重新聚焦，保证回车即可开始
watch(
  () => props.show,
  (visible) => {
    if (visible) btnRef.value?.focus({ preventScroll: true });
  }
);
</script>

<style scoped>
.start-gate {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  /* 半透明渐变遮罩：能隐约看到棋盘轮廓，又不至于看清细节 */
  background: radial-gradient(
    ellipse at center,
    rgba(30, 40, 62, 0.55) 0%,
    rgba(20, 27, 44, 0.82) 100%
  );
  backdrop-filter: blur(4px);
  animation: gateIn 0.3s ease backwards;
}

.gate-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  animation: gatePop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
}

.gate-icon {
  font-size: clamp(88px, 26vmin, 160px);
  line-height: 1.1;
  filter: drop-shadow(0 6px 16px rgba(0, 0, 0, 0.35));
  animation: gateFloat 2.6s ease-in-out infinite;
}

.gate-title {
  font-size: clamp(18px, 5vmin, 26px);
  font-weight: 800;
  color: #fff;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  letter-spacing: 2px;
}

.gate-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
  padding: 0 44px;
  height: clamp(64px, 14vmin, 80px);
  border: none;
  border-radius: 999px;
  background: linear-gradient(135deg, #6bcb77 0%, #38a169 100%);
  box-shadow:
    inset 0 -4px 0 rgba(0, 0, 0, 0.2),
    0 10px 26px rgba(56, 161, 105, 0.5);
  color: #fff;
  font-size: clamp(22px, 6vmin, 30px);
  font-weight: 800;
  letter-spacing: 6px;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.15s ease;
  /* 呼吸用阴影发光而非 transform 缩放：按钮包围盒保持稳定（自动化点击依赖此判定） */
  animation: gateGlow 1.8s ease-in-out infinite;
}

.gate-btn:hover {
  transform: scale(1.05);
}

.gate-btn:active {
  transform: scale(0.94);
  animation: none;
}

.gate-btn:focus-visible {
  outline: 4px solid rgba(255, 255, 255, 0.85);
  outline-offset: 3px;
}

.gate-btn-icon {
  font-size: 0.8em;
}

.gate-hint {
  font-size: clamp(13px, 3.6vmin, 16px);
  color: rgba(255, 255, 255, 0.88);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
}

@keyframes gateIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes gatePop {
  from {
    transform: scale(0.7);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes gateFloat {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}

@keyframes gateGlow {
  0%,
  100% {
    box-shadow:
      inset 0 -4px 0 rgba(0, 0, 0, 0.2),
      0 10px 26px rgba(56, 161, 105, 0.5);
  }
  50% {
    box-shadow:
      inset 0 -4px 0 rgba(0, 0, 0, 0.2),
      0 10px 36px rgba(56, 161, 105, 0.9);
  }
}

/* 尊重系统「减少动态效果」：只保留淡入，不做漂浮/呼吸 */
@media (prefers-reduced-motion: reduce) {
  .gate-icon,
  .gate-btn {
    animation: none;
  }

  .gate-card {
    animation: gateIn 0.3s ease backwards;
  }
}
</style>
