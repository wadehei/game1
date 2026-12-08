<template>
  <div class="memory-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="memory-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button
          class="mode-switch-btn"
          title="切换 3D 模式"
          @pointerdown="prefetch3d('memory')"
          @click="go3d"
        >
          3D
        </button>
      </template>
    </GameHeader>

    <!-- 游戏画布 -->
    <div
      class="game-board"
      :style="{
        gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
        gridTemplateRows: `repeat(${Math.ceil(totalCards / gridSize)}, 1fr)`,
        // 行列比供 CSS 把卡面限制在约 1:1.28 的竖版牌面比例：
        // 窄屏限制棋盘高度（不被拉成细长条），宽屏限制棋盘宽度（不被拉成横条）
        '--rows-over-cols': String(Math.ceil(totalCards / gridSize) / gridSize),
        '--cols-over-rows': String(gridSize / Math.ceil(totalCards / gridSize)),
      }"
    >
      <div
        v-for="(card, index) in cards"
        :key="index"
        v-press="() => onFlip(index)"
        class="card"
        :class="{ flipped: card.flipped || card.matched, matched: card.matched }"
        :style="{ animationDelay: `${index * 0.05}s` }"
      >
        <div class="card-inner">
          <div class="card-front">
            <img :src="getAnimalImage(card.emoji)" class="card-image" alt="animal" />
          </div>
          <div class="card-back">
            <EmojiText class="card-question" text="⭐" />
          </div>
        </div>
      </div>
    </div>

    <!-- 连击徽章：连续配对成功才出现，1.5s 后自动隐去，避免长期遮住牌面 -->
    <ComboBadge :count="combo.count.value" :top="96" :auto-hide-ms="1500" />

    <!-- 开场「准备-开始」门：点开始才铺牌并启动倒计时 -->
    <GameStartGate
      game="memory"
      :show="!started"
      icon="🃏"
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
      :title="gameWon ? winTitle : '时间到，再试一次！'"
      :info="`用时: ${levelConfig.timeLimit - timeLeft}秒 · 步数: ${moves}步`"
      :near-miss="nearMissText"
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
import { vPress } from '@/directives/press';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import ComboBadge from '@/components/ComboBadge.vue';
import { useMemoryGame } from './useMemoryGame';
import { getAnimalImage } from './animalImages';
import { getActiveDailyRule } from '@/utils/dailyChallenge';
import { computed, onMounted, watch } from 'vue';
import { getGameMode, setGameMode, maybeShow3dHint } from '@/utils/modePreference';
import { showToast } from '@/utils/toastBus';
import { haptic } from '@/utils/haptics';

const router = useRouter();

// 逻辑层（2D/3D 共用）：翻牌判定/计时/进度上报/难度系统
const game = useMemoryGame();
const {
  sounds,
  currentLevel,
  moves,
  timeLeft,
  cards,
  showResult,
  gameWon,
  stars,
  paused,
  showLevelSelect,
  levelConfig,
  gridSize,
  totalCards,
  headerItems,
  started,
  combo,
  beginPlay,
  flipCard,
  pauseGame,
  resumeGame,
  openLevelSelect,
  closeLevelSelect,
  chooseLevel,
  restartGame,
  nextLevel,
} = game;

const quitGame = () => {
  router.back();
};

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖，见 useMemoryGame）
const dailyRule = getActiveDailyRule('memory');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

// 差一点：时间用完时告诉孩子还剩几对没配上（比「时间到」更有方向）
const nearMissText = computed(() => {
  const rest = Math.ceil(cards.value.filter((c) => !c.matched).length / 2);
  return rest > 0 ? `还剩 ${rest} 对没配上，再找找看` : '';
});

// 触感：翻牌轻震；配对成功（已配对张数 +2）成功震
const onFlip = (index: number) => {
  flipCard(index);
  haptic('light');
};

watch(
  () => cards.value.filter((c) => c.matched).length,
  (now, before) => {
    if (now > (before ?? 0)) haptic('success');
  }
);

// 游戏内一键切 3D（进度/关卡在同一存档上无缝衔接）
const go3d = () => {
  setGameMode('memory', '3d');
  router.push('/memory-3d');
};
// 默认模式：家长中心设为 3D 或本游戏上次切到 3D → 直接进 3D 版
onMounted(() => {
  if (getGameMode('memory') === '3d') {
    router.replace('/memory-3d');
    return;
  }
  if (maybeShow3dHint('memory')) {
    showToast('试试右上角「3D」按钮，切换立体画面～', 'info');
  }
});
</script>

<style scoped>
.memory-game {
  height: 100vh;
  /* 容器查询单位：卡面尺寸上限按页面实际宽高换算（size：高宽两个方向都要查） */
  container-type: size;
  /* 低饱和蓝灰渐变：长时间注视不易视疲劳 */
  background: linear-gradient(180deg, #bcc8de 0%, #97a8c8 100%);
  padding: 20px;
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
}

.memory-header {
  background: rgba(255, 255, 255, 0.45);
  margin-bottom: 12px;
  flex-shrink: 0;
}

:deep(.memory-header .label) {
  color: #5a6a85;
}

:deep(.memory-header .value) {
  color: #2f3c55;
}

:deep(.memory-header .value.warning) {
  color: #d98e04;
}

:deep(.memory-header .sound-btn) {
  background: rgba(255, 255, 255, 0.55);
  color: #3d4a63;
}

:deep(.memory-header .back-btn) {
  background: rgba(255, 255, 255, 0.55);
  color: #3d4a63;
}

.mode-switch-btn {
  background: rgba(255, 255, 255, 0.55);
  color: #3d4a63;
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
  background: rgba(255, 255, 255, 0.8);
  transform: scale(1.1);
}

.mode-switch-btn:active {
  transform: scale(0.95);
}

/*
 * 高度上限 = 卡宽 × 行数 × 1.28（竖版牌面）+ 内边距与行间距。
 * 卡面保持在约 1:1.28 的竖版牌面比例：
 * - 窄屏（高度富余）：按棋盘宽度限制高度，关卡牌少时不再被拉成细长条；
 * - 宽屏（宽度富余）：按可用高度限制宽度，不再被拉成横条。
 * 棋盘整体垂直居中；不支持容器查询单位的旧浏览器会忽略两个上限，退回「铺满」布局。
 */
.game-board {
  flex: 1;
  min-height: 0;
  display: grid;
  gap: 6px;
  padding: 8px;
  width: 100%;
  /* 容器查询单位按「内容盒」计算（不含页面 20px 内边距）：cqw 即棋盘可用宽度 */
  max-height: calc((100cqw - 16px) * var(--rows-over-cols, 1) * 1.28 + 16px);
  /* 84px ≈ 顶栏高度 + 顶栏下间距 + 棋盘内边距 */
  max-width: calc((100cqh - 84px) * var(--cols-over-rows, 1) / 1.28 + 16px);
  margin: auto;
  box-sizing: border-box;
}

.card {
  /* 重置 App.vue 全局 .card（白卡：内边距 20px + 下外边距 16px）——泄漏进来会把牌面四周吃掉一圈 */
  margin: 0;
  padding: 0;
  background: none;
  box-shadow: none;
  border-radius: 10px;
  perspective: 1000px;
  cursor: pointer;
  animation: cardAppear 0.3s ease backwards;
  min-height: 0;
  overflow: hidden;
}

@keyframes cardAppear {
  from {
    transform: scale(0.8);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.card.matched {
  animation: matchGlow 0.5s ease;
}

@keyframes matchGlow {
  0% {
    box-shadow: 0 0 0 0 rgba(226, 178, 96, 0.55);
  }
  50% {
    box-shadow: 0 0 16px 8px rgba(226, 178, 96, 0.25);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(226, 178, 96, 0);
  }
}

.card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transition: transform 0.6s;
  transform-style: preserve-3d;
}

.card.flipped .card-inner {
  transform: rotateY(180deg);
}

.card-front,
.card-back {
  position: absolute;
  width: 100%;
  height: 100%;
  backface-visibility: hidden;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.card-front {
  background: #fdfcf8;
  transform: rotateY(180deg);
  box-shadow: 0 2px 8px rgba(47, 60, 85, 0.08);
}

.card-back {
  /* 柔和奶油色卡背：圆点纹理降低对比，护眼 */
  background-image:
    radial-gradient(rgba(255, 255, 255, 0.5) 2.5px, transparent 2.5px),
    linear-gradient(135deg, #f4e3c8 0%, #ead0ab 100%);
  background-size:
    18px 18px,
    100% 100%;
  box-shadow: 0 2px 8px rgba(47, 60, 85, 0.12);
}

.card-back::after {
  content: '';
  position: absolute;
  inset: 5px;
  border: 2px dashed rgba(255, 255, 255, 0.75);
  border-radius: 7px;
}

.card-image {
  width: 96%;
  height: 96%;
  object-fit: contain;
}

.card-question {
  font-size: clamp(38px, 16vmin, 74px);
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.25));
}
</style>
