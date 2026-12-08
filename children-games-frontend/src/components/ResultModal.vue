<template>
  <div v-if="show" ref="modalRef" class="result-modal" :class="won ? 'is-win' : 'is-lose'">
    <div ref="contentRef" class="result-content">
      <div class="result-badge">
        <EmojiText class="result-icon" :text="icon" />
      </div>
      <span class="result-title">{{ title }}</span>

      <!-- 星星逐颗弹出点亮（animation-delay 分批，与音效节拍对齐），没拿到的保持灰色 -->
      <div class="result-stars">
        <span v-for="i in 3" :key="i" class="star" :class="{ active: i <= stars }">
          <EmojiText text="⭐" />
        </span>
      </div>

      <div v-if="info" class="result-info">{{ info }}</div>

      <!-- 失败但差距不大：说清差多少，比一句空泛的「再试一次」更有方向 -->
      <div v-if="!won && nearMiss" class="result-near-miss">{{ nearMiss }}</div>

      <div v-if="autoNext && won" class="auto-next-tip" @click="cancelAuto">
        <span
          class="auto-ring"
          :style="{ '--p': String(Math.max(autoCountdown, 0) / AUTO_SECONDS) }"
        >
          <span class="auto-num">{{ autoCountdown > 0 ? autoCountdown : '·' }}</span>
        </span>
        <span class="auto-text">{{
          autoCountdown > 0 ? `${autoCountdown} 秒后自动开始下一关` : '自动开始中…'
        }}</span>
        <span class="cancel-hint">点击这里取消</span>
      </div>

      <div class="result-buttons">
        <button
          class="btn-retry"
          @click="
            cancelAuto();
            $emit('retry');
          "
        >
          再玩一次
        </button>
        <button
          v-if="won && showNext"
          class="btn-next"
          @click="
            cancelAuto();
            $emit('next');
          "
        >
          下一关
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import EmojiText from '@/components/EmojiText.vue';
import { playVoice, stopSpeaking } from '@/utils/voice';
import { createStarRain } from '@/utils/animations';
import { soundManager } from '@/utils/sound';
import { haptic } from '@/utils/haptics';
import { confettiBurst } from '@/utils/fx';

const props = withDefaults(
  defineProps<{
    show: boolean;
    won: boolean;
    stars: number;
    icon?: string;
    title?: string;
    info?: string;
    /** 失败时的「差一点」提示（如「就差 3 分，再来一次一定行！」），通关时不显示 */
    nearMiss?: string;
    /** 是否显示「下一关」按钮（每日挑战只有一关，关掉它避免误入主线关卡） */
    showNext?: boolean;
    autoNext?: boolean; // 通关后倒计时自动进入下一关（默认开启）
  }>(),
  { autoNext: true, nearMiss: '', showNext: true }
);

const contentRef = ref<HTMLElement | null>(null);
const modalRef = ref<HTMLElement | null>(null);

// 通关自动开始下一关：3 秒倒计时，点击提示可取消
const emit = defineEmits<{
  retry: [];
  next: [];
}>();

const AUTO_SECONDS = 3;
const autoCountdown = ref(AUTO_SECONDS);
let autoTimer: ReturnType<typeof setInterval> | null = null;

const stopAuto = () => {
  if (autoTimer) {
    clearInterval(autoTimer);
    autoTimer = null;
  }
};

const cancelAuto = () => stopAuto();

watch(
  () => [props.show, props.won, props.autoNext],
  ([show, won, auto]) => {
    stopAuto();
    autoCountdown.value = AUTO_SECONDS;
    if (show && won && auto !== false) {
      autoTimer = setInterval(() => {
        autoCountdown.value -= 1;
        if (autoCountdown.value <= 0) {
          stopAuto();
          emit('next');
        }
      }, 1000);
    }
  },
  { immediate: true }
);

// ── 通关庆祝：星星逐颗点亮，每一颗配一个上扬音 + 轻震动 ──
// 节拍与样式里的 animation-delay 对齐（第 1 颗 260ms，之后每 280ms 一颗）
const STAR_BASE_MS = 260;
const STAR_STEP_MS = 280;
const starTimers: ReturnType<typeof setTimeout>[] = [];

const clearStarTimers = () => {
  starTimers.forEach((t) => clearTimeout(t));
  starTimers.length = 0;
};

const playStarCelebration = () => {
  soundManager.playFanfare();
  haptic('success');
  const earned = Math.max(0, Math.min(3, props.stars));
  for (let i = 0; i < earned; i += 1) {
    starTimers.push(
      setTimeout(
        () => {
          soundManager.playStar(i);
          haptic('light');
        },
        STAR_BASE_MS + i * STAR_STEP_MS
      )
    );
  }
  // 三星全满才放全屏彩带，留作「完美通关」的高光时刻
  if (earned === 3) {
    starTimers.push(setTimeout(() => confettiBurst({ origin: 'center' }), STAR_BASE_MS + 300));
  }
};

// 弹出时语音鼓励；赢了来一场星星雨
const celebrate = () => {
  nextTick(() => {
    if (!props.show) return;
    if (props.won) {
      playVoice('result_win', '恭喜你，通关啦！你真棒！');
      playStarCelebration();
      // 星星雨落在遮罩层里、卡片之外：满屏飘落但不压住卡片上的文字
      if (modalRef.value) {
        createStarRain(modalRef.value);
      }
    } else {
      playVoice('result_lose', '没关系，再试一次，你可以的！');
    }
  });
};

watch(
  () => props.show,
  (visible) => {
    clearStarTimers();
    if (!visible) {
      stopSpeaking();
      return;
    }
    celebrate();
  }
);

// 挂载时就已是显示状态（而不是从隐藏切过来）也要庆祝一次
onMounted(() => {
  if (props.show) celebrate();
});

onUnmounted(() => {
  clearStarTimers();
  stopAuto();
});
</script>

<style scoped>
.result-modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(24, 20, 48, 0.62);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  padding: 16px;
  animation: fadeIn 0.25s ease;
}

/* 通关时背后一圈暖光，失败时不加（保持安静的鼓励氛围） */
.result-modal.is-win::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 40%, rgba(255, 209, 102, 0.38), transparent 62%);
  pointer-events: none;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.result-content {
  position: relative;
  /* 盖在星星雨（z-index 999）之上，星星只在卡片四周飘落 */
  z-index: 1001;
  background: linear-gradient(180deg, #fffdf5 0%, #ffffff 100%);
  border-radius: 28px;
  padding: 58px 22px 22px;
  text-align: center;
  width: 100%;
  max-width: 340px;
  box-shadow:
    0 24px 60px rgba(0, 0, 0, 0.32),
    0 0 0 1px rgba(255, 255, 255, 0.7);
  animation: popIn 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  overflow: hidden;
}

@keyframes popIn {
  from {
    transform: scale(0.4) translateY(30px);
    opacity: 0;
  }
  to {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

/* 顶部圆形徽章：图标骑在卡片上沿 */
.result-badge {
  position: absolute;
  top: -44px;
  left: 50%;
  transform: translateX(-50%);
  width: 88px;
  height: 88px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #f6a5c0 0%, #f78fb3 100%);
  box-shadow:
    0 10px 22px rgba(0, 0, 0, 0.22),
    0 0 0 6px #fff;
  animation: badgeIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.is-win .result-badge {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

/* 通关徽章外圈呼吸光环 */
.is-win .result-badge::after {
  content: '';
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  border: 3px solid rgba(255, 209, 102, 0.85);
  animation: halo 1.6s ease-out infinite;
}

@keyframes badgeIn {
  from {
    transform: translateX(-50%) scale(0);
  }
  to {
    transform: translateX(-50%) scale(1);
  }
}

@keyframes halo {
  0% {
    transform: scale(1);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.55);
    opacity: 0;
  }
}

.result-icon {
  font-size: 62px;
  line-height: 1;
  display: block;
  animation: wiggle 1.8s ease-in-out infinite;
}

.is-lose .result-icon {
  animation: none;
}

@keyframes wiggle {
  0%,
  100% {
    transform: rotate(-8deg);
  }
  50% {
    transform: rotate(8deg);
  }
}

.result-title {
  font-size: 24px;
  font-weight: 800;
  color: #2f3148;
  margin-bottom: 14px;
  display: block;
  letter-spacing: 1px;
}

.result-stars {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  margin-bottom: 18px;
  min-height: 52px;
}

.star {
  font-size: 58px;
  line-height: 1;
  filter: grayscale(1) opacity(0.28);
  transition: filter 0.3s;
}

/* 星星是内联 SVG（text-shadow 对它无效），点亮后的金色辉光用 drop-shadow */
.star.active {
  filter: drop-shadow(0 0 6px rgba(255, 196, 0, 0.8));
  animation: starPop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
}

/* 逐颗弹出：没拿到的星不参与（没有 .active），延迟与 playStar 音效对齐 */
.result-stars .star:nth-child(1) {
  animation-delay: 0.26s;
}
.result-stars .star:nth-child(2) {
  animation-delay: 0.54s;
}
.result-stars .star:nth-child(3) {
  animation-delay: 0.82s;
}

@keyframes starPop {
  0% {
    transform: scale(0) rotate(-180deg);
    opacity: 0;
  }
  70% {
    transform: scale(1.25) rotate(8deg);
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(0);
    opacity: 1;
  }
}

.result-info {
  margin-bottom: 16px;
  font-size: 15px;
  color: #5b6070;
  background: #f4f5fb;
  border-radius: 12px;
  padding: 9px 14px;
  display: inline-block;
}

/* 「差一点」：暖橙色小胶囊，紧跟在成绩下方，视觉权重低于标题高于信息条 */
.result-near-miss {
  display: inline-block;
  margin-bottom: 16px;
  padding: 8px 15px;
  border-radius: 999px;
  background: linear-gradient(135deg, #fff3e0 0%, #ffe4cc 100%);
  box-shadow: inset 0 0 0 1px rgba(255, 154, 68, 0.35);
  color: #c25a12;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
}

/* 自动下一关：倒计时圆环 + 文案，点击可取消 */
.auto-next-tip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 0 0 18px;
  font-size: 13px;
  font-weight: 600;
  color: #667eea;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.auto-ring {
  position: relative;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 50%;
  background: conic-gradient(#667eea calc(var(--p, 1) * 360deg), rgba(102, 126, 234, 0.16) 0);
  display: grid;
  place-items: center;
}

.auto-ring::before {
  content: '';
  position: absolute;
  inset: 4px;
  border-radius: 50%;
  background: #fff;
}

.auto-num {
  position: relative;
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.cancel-hint {
  font-size: 11px;
  font-weight: 500;
  color: #9aa0b4;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.result-buttons {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.btn-retry,
.btn-next {
  min-height: 50px;
  padding: 0 26px;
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
    filter 0.15s ease;
}

/* 立体的「底边」让按钮像可以按下去的实体按键 */
/* 通关时「再玩一次」退为次要按钮，把视线让给「下一关」 */
.is-win .btn-retry {
  background: #f1f2f7;
  color: #5b6070;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.08),
    0 2px 0 rgba(0, 0, 0, 0.04);
}

.btn-next {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.18),
    0 8px 18px rgba(102, 126, 234, 0.45);
  animation: glowPulse 1.8s ease-in-out infinite;
}

/* 失败时「再玩一次」是主按钮，用暖橙色鼓励再试 */
.is-lose .btn-retry {
  background: linear-gradient(135deg, #ff9a44 0%, #ff5e62 100%);
  color: #fff;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.16),
    0 8px 18px rgba(255, 110, 90, 0.45);
  animation: glowPulse 1.8s ease-in-out infinite;
}

.btn-retry:active,
.btn-next:active {
  transform: scale(0.94);
  filter: brightness(0.96);
}

@keyframes glowPulse {
  0%,
  100% {
    filter: brightness(1);
  }
  50% {
    filter: brightness(1.12);
  }
}

@media (prefers-reduced-motion: reduce) {
  .result-content,
  .result-badge,
  .star.active,
  .result-icon,
  .btn-next,
  .is-lose .btn-retry,
  .is-win .result-badge::after {
    animation: none;
  }
}
</style>
