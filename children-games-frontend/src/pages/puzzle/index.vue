<template>
  <div class="puzzle-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="puzzle-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    />

    <!-- 原图预览 -->
    <div class="preview-section">
      <img class="preview-image" :src="currentImage" alt="preview" />
      <span class="preview-text">原图预览</span>
    </div>

    <!-- 拼图区域 -->
    <div class="puzzle-board" :style="{ gridTemplateColumns: `repeat(${gridSize}, 1fr)` }">
      <div
        v-for="(piece, index) in pieces"
        :key="index"
        v-press="() => selectPiece(index)"
        class="puzzle-piece"
        :class="{
          empty: piece.isEmpty,
          selected: selectedPiece === index,
          movable: adjacentToEmpty.has(index) && !piece.isEmpty,
          'win-glow': gameWon && !piece.isEmpty,
        }"
      >
        <img
          v-if="!piece.isEmpty"
          class="piece-image"
          :src="piece.image"
          :style="{
            width: gridSize * 100 + '%',
            height: gridSize * 100 + '%',
            transform: `translate(${-(piece.correctPosition % gridSize) * (100 / gridSize)}%, ${-Math.floor(piece.correctPosition / gridSize) * (100 / gridSize)}%)`,
          }"
        />
      </div>
    </div>

    <!-- 开场「准备-开始」门：点开始才打乱切片并启动计时 -->
    <GameStartGate
      game="puzzle"
      :show="!started"
      icon="🧩"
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
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { vPress } from '@/directives/press';
import { useGameSounds } from '@/composables/useGameSounds';
import { useGameProgress } from '@/composables/useGameProgress';
import { useGameLifecycle } from '@/composables/useGameLifecycle';
import { getLevelOverride } from '@/api/game';
import { speak, playVoice } from '@/utils/voice';
import { useAdaptiveAssist } from '@/composables/useAdaptiveAssist';
import { defaultLevelConfig } from '@/utils/levelDefaults';
import { getActiveDailyRule } from '@/utils/dailyChallenge';
import { useDailyGoal } from '@/composables/useDailyGoal';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';

import puzzle1 from '@/static/images/games/puzzle/puzzle-1.svg';
import puzzle2 from '@/static/images/games/puzzle/puzzle-2.svg';
import puzzle3 from '@/static/images/games/puzzle/puzzle-3.svg';

interface PuzzlePiece {
  id: number;
  isEmpty: boolean;
  image: string;
  correctPosition: number;
}

const router = useRouter();
const sounds = useGameSounds();

const images = [puzzle1, puzzle2, puzzle3];

const currentLevel = ref(1);
const moves = ref(0);
const timeLeft = ref(120);
const pieces = ref<PuzzlePiece[]>([]);
const selectedPiece = ref<number | null>(null);
const showResult = ref(false);
const gameWon = ref(false);
const stars = ref(0);
const paused = ref(false);
const showLevelSelect = ref(false);
let levelSelectPaused = false;
const { loadStartLevel, saveProgress: saveGameProgress, recordPlay } = useGameProgress('puzzle');
const assist = useAdaptiveAssist('puzzle');
let timer: ReturnType<typeof setInterval> | null = null;
let gameEnded = false;

// 后台难度覆盖（gridSize / timeLimit）；每日挑战规则也走这里合并
const levelOverride = ref<Record<string, number | boolean> | null>(null);

// 每日挑战：进入页面瞬间读一次
const { isDaily, dailyGoal } = useDailyGoal('puzzle');
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

const gridSize = computed(() => {
  const fromOverride = levelOverride.value?.gridSize;
  if (typeof fromOverride === 'number') {
    return Math.min(Math.max(Math.round(fromOverride), 2), 6);
  }
  return defaultLevelConfig('puzzle', currentLevel.value).gridSize;
});

// 本关时限（不低于 60 秒，避免高关卡出现 0 秒）
const levelTimeLimit = computed(() => {
  const fromOverride = levelOverride.value?.timeLimit;
  if (typeof fromOverride === 'number') {
    return Math.max(Math.round(fromOverride), 10);
  }
  return Math.round(
    defaultLevelConfig('puzzle', currentLevel.value).timeLimit * (1 + 0.3 * assist.level())
  );
});

const applyLevelConfig = async (level: number) => {
  // 后台难度覆盖最高；每日挑战规则次之（盖住内置公式与自适应补偿）
  const remote = await getLevelOverride('puzzle', level);
  const daily = getActiveDailyRule('puzzle');
  levelOverride.value = daily ? { ...daily.config, ...(remote || {}) } : remote;
};
const currentImage = computed(() => images[(currentLevel.value - 1) % images.length]);

const adjacentToEmpty = computed(() => {
  const emptyIndex = pieces.value.findIndex((p) => p.isEmpty);
  const result = new Set<number>();
  const size = gridSize.value;
  const emptyRow = Math.floor(emptyIndex / size);
  const emptyCol = emptyIndex % size;

  // Check all 4 directions
  [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ].forEach(([dr, dc]) => {
    const r = emptyRow + dr;
    const c = emptyCol + dc;
    if (r >= 0 && r < size && c >= 0 && c < size) {
      result.add(r * size + c);
    }
  });
  return result;
});

const headerItems = computed(() => [
  { label: '关卡', value: currentLevel.value },
  { label: '时间', value: `${timeLeft.value}s`, valueClass: timeLeft.value <= 30 ? 'warning' : '' },
  { label: '步数', value: moves.value },
]);

const initGame = () => {
  const size = gridSize.value;
  const total = size * size;

  // 创建拼图块（切片窗口在模板里按百分比定位，与实际渲染尺寸无关）
  const newPieces: PuzzlePiece[] = [];
  for (let i = 0; i < total - 1; i++) {
    newPieces.push({
      id: i,
      isEmpty: false,
      image: currentImage.value,
      correctPosition: i,
    });
  }

  // 添加空格
  newPieces.push({
    id: total - 1,
    isEmpty: true,
    image: '',
    correctPosition: total - 1,
  });

  // 打乱（确保可解）
  pieces.value = shufflePuzzle(newPieces);

  moves.value = 0;
  timeLeft.value = levelTimeLimit.value;
  selectedPiece.value = null;
  showResult.value = false;
  gameWon.value = false;
  stars.value = 0;
  gameEnded = false;
  paused.value = false;

  startTimer();
};

const shufflePuzzle = (arr: PuzzlePiece[]): PuzzlePiece[] => {
  const result = [...arr];
  const size = gridSize.value;
  const total = size * size;

  // Start from solved state and make random valid moves
  let emptyIdx = total - 1;
  const moveCount = total * 20; // enough shuffling

  for (let i = 0; i < moveCount; i++) {
    const emptyRow = Math.floor(emptyIdx / size);
    const emptyCol = emptyIdx % size;
    const neighbors: number[] = [];

    if (emptyRow > 0) neighbors.push(emptyIdx - size);
    if (emptyRow < size - 1) neighbors.push(emptyIdx + size);
    if (emptyCol > 0) neighbors.push(emptyIdx - 1);
    if (emptyCol < size - 1) neighbors.push(emptyIdx + 1);

    const randomNeighbor = neighbors[Math.floor(Math.random() * neighbors.length)];
    [result[emptyIdx], result[randomNeighbor]] = [result[randomNeighbor], result[emptyIdx]];
    emptyIdx = randomNeighbor;
  }

  return result;
};

const stopTimer = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};

const startTimer = () => {
  stopTimer();
  timer = setInterval(() => {
    if (timeLeft.value > 0) {
      timeLeft.value--;
    } else {
      endGame(false);
    }
  }, 1000);
};

const pauseGame = () => {
  if (gameEnded) return;
  paused.value = true;
  stopTimer();
};

const resumeGame = () => {
  if (gameEnded) return;
  paused.value = false;
  startTimer();
};

const quitGame = () => {
  router.back();
};

// ─── 选关 ────────────────────────────────
const openLevelSelect = () => {
  if (!gameEnded && !paused.value) {
    levelSelectPaused = true;
    pauseGame();
  }
  showLevelSelect.value = true;
};

const closeLevelSelect = () => {
  showLevelSelect.value = false;
  if (levelSelectPaused) {
    levelSelectPaused = false;
    resumeGame();
  }
};

const chooseLevel = async (level: number) => {
  levelSelectPaused = false;
  showLevelSelect.value = false;
  currentLevel.value = level;
  await applyLevelConfig(level);
  initGame();
};

// 系统自动暂停（切后台 / 护眼休息）与用户主动暂停的区分
let autoPausedByRest = false;

// ─── 开场「准备-开始」门 ────────────────
// 挂载后只加载进度与关卡配置，切片打乱与计时延后到点「开始」
const started = ref(false);
let startRequested = false;

const tryBegin = () => {
  if (started.value || !startRequested) return;
  started.value = true;
  initGame();
  playVoice('puzzle_intro', '点一点小方块，把图片拼回原样');
};

const beginPlay = () => {
  startRequested = true;
  tryBegin();
};

const handlePause = () => {
  if (!started.value) return;
  if (!paused.value) {
    autoPausedByRest = true;
    pauseGame();
  }
};

const handleResume = () => {
  if (!started.value) return;
  if (autoPausedByRest) {
    autoPausedByRest = false;
    resumeGame();
  }
};

useGameLifecycle({ onPause: handlePause, onResume: handleResume });

const selectPiece = (index: number) => {
  const piece = pieces.value[index];
  if (piece.isEmpty || paused.value) return;

  const emptyIndex = pieces.value.findIndex((p) => p.isEmpty);

  // If clicked piece is adjacent to empty slot, swap immediately
  if (isAdjacent(index, emptyIndex)) {
    [pieces.value[index], pieces.value[emptyIndex]] = [
      pieces.value[emptyIndex],
      pieces.value[index],
    ];
    moves.value++;
    sounds.play('bounce');
    checkWin();
  } else {
    // Not adjacent — just show selection highlight briefly
    selectedPiece.value = index;
    sounds.play('click');
    // Clear selection after a moment
    setTimeout(() => {
      if (selectedPiece.value === index) {
        selectedPiece.value = null;
      }
    }, 300);
  }
};

const isAdjacent = (index1: number, index2: number): boolean => {
  const size = gridSize.value;
  const row1 = Math.floor(index1 / size);
  const col1 = index1 % size;
  const row2 = Math.floor(index2 / size);
  const col2 = index2 % size;

  return (
    (Math.abs(row1 - row2) === 1 && col1 === col2) || (Math.abs(col1 - col2) === 1 && row1 === row2)
  );
};

const checkWin = () => {
  const isComplete = pieces.value.every((piece, index) => piece.correctPosition === index);
  if (isComplete) {
    endGame(true);
  }
};

const endGame = (won: boolean) => {
  if (gameEnded) return;
  gameEnded = true;

  stopTimer();
  paused.value = false;
  gameWon.value = won;

  if (won) {
    sounds.play('success');
    const timeUsed = levelTimeLimit.value - timeLeft.value;
    const timeRatio = timeUsed / levelTimeLimit.value;

    if (timeRatio < 0.5 && moves.value < gridSize.value * gridSize.value * 2) {
      stars.value = 3;
    } else if (timeRatio < 0.7) {
      stars.value = 2;
    } else {
      stars.value = 1;
    }
    assist.record(true);
    saveProgress();
  } else {
    sounds.play('fail');
    assist.record(false);
    recordPlay();
  }

  showResult.value = true;
};

const saveProgress = () => {
  saveGameProgress({
    level: currentLevel.value,
    score: moves.value,
    stars: stars.value,
  });
};

const restartGame = () => {
  initGame();
};

const nextLevel = async () => {
  currentLevel.value++;
  sounds.play('levelUp');
  await applyLevelConfig(currentLevel.value);
  initGame();
};

onMounted(async () => {
  sounds.init();

  // 续关：从上次通关的关卡继续；每日挑战固定在第 1 关
  const startLevel = await loadStartLevel();
  currentLevel.value = getActiveDailyRule('puzzle') ? 1 : startLevel;
  await applyLevelConfig(currentLevel.value);
  tryBegin();
});

onUnmounted(() => {
  stopTimer();
});
</script>

<style scoped>
/* 纵向 flex：预览图 + 拼图板整体垂直居中，棋板吃满可用宽度 */
.puzzle-game {
  min-height: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #4facfe 0%, #00f2fe 100%);
  padding: 16px 14px 20px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  position: relative;
}

.puzzle-header {
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
  margin-bottom: 16px;
}

:deep(.puzzle-header .label) {
  color: rgba(255, 255, 255, 0.9);
}

:deep(.puzzle-header .value) {
  color: #fff;
}

:deep(.puzzle-header .value.warning) {
  color: #ffd700;
}

:deep(.puzzle-header .sound-btn) {
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
}

:deep(.puzzle-header .back-btn) {
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
}

.preview-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: auto 0 12px;
  padding-top: 8px;
}

.preview-image {
  width: 100px;
  height: 100px;
  border-radius: 12px;
  border: 3px solid rgba(255, 255, 255, 0.5);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.preview-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.9);
  margin-top: 6px;
  font-weight: 500;
}

.puzzle-board {
  display: grid;
  gap: 3px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 12px;
  padding: 10px;
  width: 100%;
  /* 棋板是正方形：只按可用高度封顶（顶栏 + 预览图约占 270px），手机上直接吃满宽度。
     原来手机上封顶 280px，长屏上下各空出一大截，切片白白小了 20% */
  max-width: min(480px, calc(100vh - 270px));
  max-width: min(480px, calc(100dvh - 270px));
  margin: 0 auto auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
}

.puzzle-piece {
  aspect-ratio: 1;
  background: rgba(255, 255, 255, 0.3);
  border-radius: 6px;
  overflow: hidden;
  position: relative;
  cursor: pointer;
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.puzzle-piece:hover {
  transform: scale(1.05);
}

.puzzle-piece.empty {
  background: rgba(0, 0, 0, 0.1);
}

.puzzle-piece.selected {
  box-shadow: 0 0 0 3px #ffe66d;
  transform: scale(1.05);
}

.puzzle-piece.movable {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.6);
  cursor: pointer;
}

.puzzle-piece.win-glow {
  animation: winGlow 1s ease;
}

@keyframes winGlow {
  0% {
    box-shadow: 0 0 0 0 rgba(255, 215, 0, 0.7);
  }
  50% {
    box-shadow: 0 0 15px 5px rgba(255, 215, 0, 0.4);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(255, 215, 0, 0);
  }
}

.piece-image {
  position: absolute;
  top: 0;
  left: 0;
}
</style>
