<template>
  <div class="simon-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="simon-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button
          class="mode-switch-btn"
          title="切换 3D 模式"
          @pointerdown="prefetch3d('simon')"
          @click="go3d"
        >
          3D
        </button>
      </template>
    </GameHeader>

    <!-- 状态提示 -->
    <div class="status-bar">
      <span class="status-text"><EmojiText :text="statusText" /></span>
    </div>

    <!-- 四色音块 -->
    <div class="simon-board">
      <div
        v-for="pad in PADS"
        :key="pad.id"
        class="pad"
        :class="[pad.color, { lit: litPad === pad.id, wrong: wrongPad === pad.id }]"
        @pointerdown.stop.prevent="onTapPad(pad.id)"
      >
        <EmojiText class="pad-icon" :text="pad.emoji" />
      </div>
    </div>

    <div class="tip-text">跟着灯光和声音，按顺序点出来！</div>

    <!-- 开场「准备-开始」门：点开始才生成并播放序列 -->
    <GameStartGate
      game="simon"
      :show="!started"
      icon="🎵"
      :title="`第 ${currentLevel} 关`"
      :goal="dailyGoal"
      @begin="beginPlay"
    />

    <!-- 游戏结果弹窗 -->
    <ResultModal
      :show="showResult"
      :won="gameWon"
      :stars="stars"
      :icon="gameWon ? '🎉' : '💪'"
      :title="gameWon ? winTitle : '没关系，再听一次！'"
      :info="`记忆了 ${levelConfig.seqLength} 步序列`"
      :show-next="!isDaily"
      :auto-next="!isDaily"
      @retry="restartGame"
      @next="nextLevel"
    />

    <!-- 暂停 -->
    <PauseMenu :show="paused" @pause="pauseGame" @resume="resumeGame" @quit="quitGame" />

    <!-- 选关弹层 -->
    <LevelSelectModal
      :show="showLevelSelect"
      :max-level="currentLevel"
      :current="currentLevel"
      @select="chooseLevel"
      @close="closeLevelSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { prefetch3d } from '@/utils/prefetch';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import { useSimonGame, PADS } from './useSimonGame';
import { onMounted } from 'vue';
import { getGameMode, setGameMode, maybeShow3dHint } from '@/utils/modePreference';
import { showToast } from '@/utils/toastBus';
import { haptic } from '@/utils/haptics';

import { getActiveDailyRule } from '@/utils/dailyChallenge';

const router = useRouter();

// 逻辑层（2D/3D 共用）：序列生成/播放调度/点按判定/进度上报
const {
  sounds,
  currentLevel,
  showResult,
  gameWon,
  stars,
  showLevelSelect,
  paused,
  levelConfig,
  headerItems,
  statusText,
  started,
  litPad,
  wrongPad,
  beginPlay,
  tapPad,
  openLevelSelect,
  chooseLevel,
  closeLevelSelect,
  restartGame,
  nextLevel,
  pauseGame,
  resumeGame,
} = useSimonGame();

const quitGame = () => {
  router.back();
};

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const dailyRule = getActiveDailyRule('simon');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

// 触感：按亮轻震，按错警告震（按错时引擎会把该键标为 wrongPad）
const onTapPad = (padId: number) => {
  tapPad(padId);
  if (litPad.value !== padId) return; // 非输入阶段被忽略
  haptic(wrongPad.value === padId ? 'warning' : 'light');
};

// 游戏内一键切 3D
const go3d = () => {
  setGameMode('simon', '3d');
  router.push('/simon-3d');
};
// 默认模式：家长中心设为 3D 或本游戏上次切到 3D → 直接进 3D 版
onMounted(() => {
  if (getGameMode('simon') === '3d') {
    router.replace('/simon-3d');
    return;
  }
  if (maybeShow3dHint('simon')) {
    showToast('试试右上角「3D」按钮，切换立体画面～', 'info');
  }
});
</script>

<style scoped>
/* 纵向 flex：状态提示 + 四色音块整体垂直居中 */
.simon-game {
  min-height: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #1a1a2e 0%, #24243e 100%);
  padding: 20px 20px max(20px, env(safe-area-inset-bottom));
  position: relative;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.simon-header {
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(10px);
  border-radius: 16px;
  margin-bottom: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
}

:deep(.simon-header .label) {
  color: rgba(255, 255, 255, 0.6);
}

:deep(.simon-header .value) {
  color: #fff;
}

:deep(.simon-header .sound-btn),
:deep(.simon-header .back-btn) {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

.mode-switch-btn {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border: none;
  border-radius: 50%;
  width: 36px;
  height: 36px;
  font-size: 13px;
  font-weight: bold;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.mode-switch-btn:hover {
  background: rgba(255, 255, 255, 0.26);
  transform: scale(1.1);
}

.mode-switch-btn:active {
  transform: scale(0.95);
}

.status-bar {
  text-align: center;
  margin: auto 0 16px;
  padding-top: 12px;
}

.status-text {
  display: inline-block;
  font-size: 18px;
  font-weight: bold;
  color: #ffe66d;
  background: rgba(255, 230, 109, 0.1);
  padding: 8px 22px;
  border-radius: 20px;
}

.simon-board {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
  width: 100%;
  max-width: min(86vw, 440px);
  margin: 0 auto;
}

.pad {
  aspect-ratio: 1;
  border-radius: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 3px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  transition:
    transform 0.12s ease,
    box-shadow 0.12s ease,
    filter 0.12s ease;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}

.pad:active {
  transform: scale(0.96);
}

.pad.red {
  background: linear-gradient(135deg, #ff6b6b 0%, #ee5253 100%);
}
.pad.yellow {
  background: linear-gradient(135deg, #ffe66d 0%, #feca57 100%);
}
.pad.teal {
  background: linear-gradient(135deg, #4ecdc4 0%, #1dd1a1 100%);
}
.pad.green {
  background: linear-gradient(135deg, #95e1d3 0%, #7acbb8 100%);
}

.pad.lit {
  transform: scale(1.07);
  filter: brightness(1.35);
  box-shadow:
    0 0 0 4px rgba(255, 255, 255, 0.85),
    0 0 34px rgba(255, 255, 255, 0.6);
}

.pad.wrong {
  animation: padShake 0.4s ease;
  filter: grayscale(0.5) brightness(0.7);
}

@keyframes padShake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-7px);
  }
  50% {
    transform: translateX(7px);
  }
  75% {
    transform: translateX(-5px);
  }
}

.pad-icon {
  font-size: clamp(56px, 15.5vw, 82px);
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.3));
}

.tip-text {
  text-align: center;
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
  margin-top: 18px;
  margin-bottom: auto;
  padding-bottom: 8px;
}

@media (max-width: 380px) {
  .simon-board {
    gap: 10px;
  }
}
</style>
