<template>
  <div ref="pageRef" class="math-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="engine.headerItems.value"
      :muted="engine.sounds.isMuted.value"
      header-class="math-header"
      :level-selectable="!isDaily"
      @toggle-sound="engine.sounds.toggleSound"
      @go-back="router.back()"
      @select-level="engine.openLevelSelect"
    />

    <!-- 计时展示 -->
    <div class="timer-bar"><EmojiText :text="`⏱️ ${engine.timeCost.value} 秒`" /></div>

    <!-- 小怪兽 + 题目（怪兽表情随答题状态切换：idle / happy / shake） -->
    <div class="monster-area">
      <EmojiText
        class="monster"
        :class="engine.monsterState.value"
        text="👾"
        :variant="engine.monsterState.value"
      />
      <div class="bubble">{{ engine.hintText.value }}</div>
    </div>

    <!-- 苹果演示区 -->
    <div class="visual-area">
      <template v-if="engine.question.value.mode === 'count'">
        <div class="apple-group">
          <EmojiText
            v-for="n in engine.question.value.countA"
            :key="n"
            class="apple"
            :text="engine.question.value.icon"
            :style="{
              '--math-icon-size':
                engine.question.value.countA <= 3
                  ? '64px'
                  : engine.question.value.countA <= 6
                    ? '52px'
                    : '44px',
            }"
          />
        </div>
      </template>
      <template v-else>
        <div class="apple-group">
          <EmojiText
            v-for="n in engine.question.value.countA"
            :key="'a' + n"
            class="apple"
            :text="engine.question.value.icon"
            :style="{
              '--math-icon-size':
                engine.question.value.countA <= 3
                  ? '64px'
                  : engine.question.value.countA <= 6
                    ? '52px'
                    : '44px',
            }"
          />
        </div>
        <span class="math-sign">{{ engine.question.value.subtract ? '-' : '+' }}</span>
        <div class="apple-group">
          <EmojiText
            v-for="n in engine.question.value.countB"
            :key="'b' + n"
            class="apple"
            :text="engine.question.value.icon"
            :style="{
              '--math-icon-size':
                engine.question.value.countB <= 3
                  ? '64px'
                  : engine.question.value.countB <= 6
                    ? '52px'
                    : '44px',
              opacity: engine.question.value.subtract ? 0.25 : 1,
            }"
          />
        </div>
      </template>
    </div>

    <!-- 选项 -->
    <div class="options">
      <button
        v-for="option in engine.question.value.options"
        :key="option"
        class="option-btn"
        @click="answer(option, $event)"
      >
        {{ option }}
      </button>
    </div>

    <!-- 开场「准备-开始」门：点开始才出题并起表（用时从按下那刻起算） -->
    <GameStartGate
      game="math"
      :show="!engine.started.value"
      icon="👾"
      :title="`第 ${engine.currentLevel.value} 关`"
      :goal="dailyGoal"
      @begin="engine.beginPlay"
    />

    <!-- 游戏结果弹窗 -->
    <ResultModal
      :show="engine.showResult.value"
      :won="true"
      :stars="engine.stars.value"
      icon="🎉"
      :title="winTitle"
      :info="`答对 ${engine.correctCount.value} 题 · 用时 ${engine.finalSeconds.value} 秒`"
      :show-next="!isDaily"
      :auto-next="!isDaily"
      @retry="engine.restartGame"
      @next="engine.nextLevel"
    />

    <!-- 暂停 -->
    <PauseMenu
      :show="engine.paused.value"
      @pause="engine.pauseGame"
      @resume="engine.resumeGame"
      @quit="engine.quitGame"
    />

    <!-- 选关弹层 -->
    <LevelSelectModal
      :show="engine.showLevelSelect.value"
      :max-level="engine.currentLevel.value"
      :current="engine.currentLevel.value"
      @select="engine.chooseLevel"
      @close="engine.showLevelSelect.value = false"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMathEngine } from '@/composables/useMathEngine';
import { floatText, shake } from '@/utils/fx';
import { haptic } from '@/utils/haptics';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import { getActiveDailyRule } from '@/utils/dailyChallenge';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';

const router = useRouter();
const engine = useMathEngine();

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const dailyRule = getActiveDailyRule('math');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '小怪兽吃饱啦！';
const pageRef = ref<HTMLElement | null>(null);

/**
 * 答题手感：答对在按钮上方飘「答对啦！」+ 成功震动；
 * 答错按钮抖一下 + 轻震（引擎本身不惩罚，同一题再试）。
 */
const answer = (option: number, e: Event) => {
  const btn = e.currentTarget as HTMLElement | null;
  engine.answerQuestion(option);
  const state = engine.monsterState.value;
  if (state === 'happy') {
    haptic('success');
    const page = pageRef.value;
    if (btn && page) {
      const r = btn.getBoundingClientRect();
      const pr = page.getBoundingClientRect();
      floatText(page, r.left - pr.left + r.width / 2, r.top - pr.top, '答对啦！', {
        color: '#ffe66d',
        size: 24,
      });
    }
  } else if (state === 'shake') {
    haptic('warning');
    if (btn) shake(btn);
  }
};

onMounted(async () => {
  await engine.onMountedSetup();
});

onUnmounted(() => {
  engine.onUnmountedCleanup();
});
</script>

<style scoped>
/* 纵向 flex + 两端 auto 外边距：题目区整体垂直居中，选项按钮落在拇指位置 */
.math-game {
  min-height: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #43c59e 0%, #2d9d7a 100%);
  padding: 20px 20px max(20px, env(safe-area-inset-bottom));
  position: relative;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.math-header {
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(10px);
  border-radius: 16px;
  margin-bottom: 14px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
}

:deep(.math-header .label) {
  color: #1d6f56;
  font-weight: 600;
}

:deep(.math-header .value) {
  color: #14513f;
}

:deep(.math-header .sound-btn),
:deep(.math-header .back-btn) {
  background: rgba(67, 197, 158, 0.15);
}

.timer-bar {
  text-align: center;
  font-size: 15px;
  font-weight: bold;
  color: #14513f;
  background: rgba(255, 255, 255, 0.45);
  display: table;
  margin: auto auto 10px;
  padding: 5px 16px;
  border-radius: 14px;
  font-variant-numeric: tabular-nums;
}

.monster-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 14px;
}

.monster {
  font-size: 104px;
  line-height: 1.1;
  filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.25));
}

.monster.idle {
  animation: monsterFloat 2.6s ease-in-out infinite;
}

.monster.happy {
  animation: monsterHappy 0.6s ease;
}

.monster.shake {
  animation: monsterShake 0.5s ease;
}

@keyframes monsterFloat {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}

@keyframes monsterHappy {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  30% {
    transform: translateY(-16px) scale(1.15) rotate(-6deg);
  }
  60% {
    transform: translateY(-4px) scale(1.08) rotate(5deg);
  }
}

@keyframes monsterShake {
  0%,
  100% {
    transform: translateX(0);
  }
  20% {
    transform: translateX(-9px) rotate(-4deg);
  }
  40% {
    transform: translateX(9px) rotate(4deg);
  }
  60% {
    transform: translateX(-6px);
  }
  80% {
    transform: translateX(6px);
  }
}

.bubble {
  position: relative;
  background: #fff;
  border-radius: 16px;
  padding: 10px 20px;
  font-size: 16px;
  font-weight: bold;
  color: #14513f;
  margin-top: 8px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
}

.bubble::before {
  content: '';
  position: absolute;
  top: -8px;
  left: 50%;
  transform: translateX(-50%);
  border: 8px solid transparent;
  border-bottom-color: #fff;
  border-top: 0;
}

.visual-area {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  flex-wrap: wrap;
  min-height: 120px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 20px;
  padding: 16px;
  max-width: 420px;
  margin: 0 auto 20px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
}

.apple-group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: center;
  max-width: 180px;
}

.apple {
  /* 插画四周留白比 emoji 大：在档位字号上放大 1.3 倍补回视觉尺寸 */
  font-size: calc(var(--math-icon-size, 30px) * 1.3);
  line-height: 1;
  animation: appleIn 0.3s ease backwards;
}

@keyframes appleIn {
  from {
    transform: scale(0);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.math-sign {
  font-size: 34px;
  font-weight: bold;
  color: #fff;
}

.options {
  display: flex;
  justify-content: center;
  gap: 14px;
  max-width: 420px;
  width: 100%;
  margin: 0 auto auto;
  padding-bottom: 6px;
}

.option-btn {
  flex: 1;
  max-width: 110px;
  padding: 18px 0;
  font-size: 30px;
  font-weight: bold;
  color: #fff;
  border: none;
  border-radius: 20px;
  cursor: pointer;
  transition:
    transform 0.12s ease,
    box-shadow 0.12s ease;
  box-shadow: 0 6px 0 rgba(0, 0, 0, 0.18);
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.option-btn:nth-child(1) {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5253 100%);
}
.option-btn:nth-child(2) {
  background: linear-gradient(135deg, #ff9f43 0%, #feca57 100%);
}
.option-btn:nth-child(3) {
  background: linear-gradient(135deg, #54a0ff 0%, #2e86de 100%);
}

.option-btn:active {
  transform: translateY(4px);
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.18);
}

@media (max-width: 380px) {
  .option-btn {
    font-size: 26px;
    padding: 15px 0;
  }

  .apple {
    font-size: calc(var(--math-icon-size, 26px) * 1.15);
  }
}
</style>
