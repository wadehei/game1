<template>
  <div class="memory3d-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="memory3d-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button class="mode-switch-btn" title="切换 2D 模式" @click="go2d">2D</button>
      </template>
    </GameHeader>

    <!-- 3D 场景：卡牌摆在微倾的桌面上。
         点击接在没做变换的 .scene 上、按每张卡投影到屏幕上的盒子判命中：
         牌桌是 preserve-3d 斜面，Chromium 在透视 3D 上下文里对卡牌的命中测试不稳——
         近端一排卡片上有整条横带被牌桌「盖住」点不到，真机上点卡片边缘会没反应 -->
    <div ref="sceneRef" class="scene" @click="onSceneClick">
      <div class="table-top"></div>
      <div
        class="board3d"
        :style="{
          gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
          gridTemplateRows: `repeat(${Math.ceil(totalCards / gridSize)}, 1fr)`,
        }"
      >
        <div
          v-for="(card, index) in cards"
          :key="index"
          class="card3d"
          :data-card="index"
          :class="{ flipped: card.flipped || card.matched, matched: card.matched }"
          :style="{ animationDelay: `${index * 0.05}s` }"
        >
          <div class="card-body">
            <div class="card-face card-front">
              <span class="front-edge" aria-hidden="true"></span>
              <img :src="getAnimalImage(card.emoji)" class="card-image" alt="animal" />
            </div>
            <div class="card-face card-back">
              <EmojiText class="back-emblem" text="⭐" />
            </div>
          </div>
          <div class="card-shadow" aria-hidden="true"></div>
        </div>
      </div>
    </div>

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
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import { useMemoryGame } from './useMemoryGame';
import { getAnimalImage } from './animalImages';
import { computed, ref } from 'vue';
import { setGameMode } from '@/utils/modePreference';
import { useDailyGoal } from '@/composables/useDailyGoal';

const router = useRouter();
const { isDaily, dailyGoal } = useDailyGoal('memory');
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

// 同一颗逻辑心脏：只换渲染层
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
  beginPlay,
  flipCard,
  pauseGame,
  resumeGame,
  openLevelSelect,
  closeLevelSelect,
  chooseLevel,
  restartGame,
  nextLevel,
} = useMemoryGame();

const quitGame = () => {
  router.back();
};

// ── 卡牌命中：见模板里 .scene 的注释 ──
const sceneRef = ref<HTMLElement | null>(null);

const onSceneClick = (e: MouseEvent) => {
  const cardEls = Array.from(sceneRef.value?.querySelectorAll<HTMLElement>('.card3d') ?? []);
  // 先按坐标找：坐标对应的就是孩子眼里的那张卡，不受浏览器 3D 命中测试影响
  for (const el of cardEls) {
    const r = el.getBoundingClientRect();
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside) {
      flipCard(Number(el.dataset.card));
      return;
    }
  }
  // 坐标不在任何卡上（比如测试里不带坐标的合成事件）：退回到事件目标所在的卡
  const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('.card3d');
  if (target?.dataset.card != null) flipCard(Number(target.dataset.card));
};

// 差一点：时间用完时告诉孩子还剩几对没配上（比「时间到」更有方向）
const nearMissText = computed(() => {
  const rest = Math.ceil(cards.value.filter((c) => !c.matched).length / 2);
  return rest > 0 ? `还剩 ${rest} 对没配上，再找找看` : '';
});

const go2d = () => {
  setGameMode('memory', '2d');
  router.push('/memory');
};
</script>

<style scoped>
.memory3d-game {
  height: 100vh;
  /* 桌面深蓝夜色，与卡牌奶油色拉开层次 */
  background: linear-gradient(180deg, #2c3a58 0%, #1e2a44 100%);
  padding: 20px;
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
}

.memory3d-header {
  background: rgba(255, 255, 255, 0.12);
  margin-bottom: 12px;
  flex-shrink: 0;
}

:deep(.memory3d-header .label) {
  color: rgba(255, 255, 255, 0.65);
}

:deep(.memory3d-header .value) {
  color: #fff;
}

:deep(.memory3d-header .value.warning) {
  color: #ffb347;
}

:deep(.memory3d-header .sound-btn),
:deep(.memory3d-header .back-btn) {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}

.mode-switch-btn {
  background: rgba(255, 255, 255, 0.18);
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
  background: rgba(255, 255, 255, 0.32);
  transform: scale(1.1);
}

.mode-switch-btn:active {
  transform: scale(0.95);
}

/* ─── 3D 场景 ─────────────────────────── */
.scene {
  flex: 1;
  min-height: 0;
  position: relative;
  perspective: 1100px;
  perspective-origin: 50% 18%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px 4px 22px;
}

/* 桌面：一块微亮的斜面，给卡牌一个"搁在上面"的基准。
   远端渐隐而不是一条硬边：硬边会从牌与牌的间隙里露出来，看着像接缝 */
.table-top {
  position: absolute;
  inset: 4% 2% 0;
  background: linear-gradient(180deg, rgba(59, 77, 120, 0) 0%, #3b4d78 24%, #2e3d62 100%);
  border-radius: 26px 26px 0 0;
  box-shadow: inset 0 -10px 30px rgba(0, 0, 0, 0.4);
  transform: rotateX(16deg);
  transform-origin: 50% 100%;
}

.board3d {
  position: relative;
  display: grid;
  gap: 10px;
  width: 100%;
  height: 100%;
  transform: rotateX(10deg);
  transform-style: preserve-3d;
}

.card3d {
  position: relative;
  min-height: 0;
  cursor: pointer;
  transform-style: preserve-3d;
  animation: cardLand 0.45s cubic-bezier(0.2, 1.3, 0.4, 1) backwards;
  -webkit-tap-highlight-color: transparent;
}

@keyframes cardLand {
  from {
    transform: translateZ(120px) rotateX(24deg);
    opacity: 0;
  }
  to {
    transform: translateZ(0) rotateX(0);
    opacity: 1;
  }
}

.card3d:hover .card-body {
  transform: translateZ(14px);
}

/* 卡片本体：翻转 + 厚度感（多层投影叠出侧边）。
   「浮起」一律写成 translateZ(...) rotateY(180deg)：translateZ 排在 rotateY 之后的话，
   是在已经翻转 180° 的坐标系里位移，正的 z 朝屏幕里——卡片其实是往桌子里沉 */
.card-body {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transition: transform 0.55s cubic-bezier(0.3, 1.35, 0.45, 1);
}

.card3d.flipped .card-body {
  transform: rotateY(180deg);
}

/* 翻开后底面朝观众，悬停改为浮起不动（避免 hover 与翻转打架） */
.card3d.flipped:hover .card-body {
  transform: translateZ(10px) rotateY(180deg);
}

/* 配对成功：持久浮起（动画终点 = 类终态，避免回弹） */
.card3d.matched .card-body {
  transform: translateZ(22px) rotateY(180deg);
  animation: matchedPop 0.55s cubic-bezier(0.3, 1.5, 0.5, 1);
}

.card3d.matched:hover .card-body {
  transform: translateZ(22px) rotateY(180deg);
}

@keyframes matchedPop {
  0% {
    transform: translateZ(0) rotateY(180deg);
  }
  45% {
    transform: translateZ(46px) rotateY(180deg);
  }
  100% {
    transform: translateZ(22px) rotateY(180deg);
  }
}

.card-face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.card-front {
  background: linear-gradient(160deg, #fffdf6 0%, #f4ecd8 100%);
  transform: rotateY(180deg);
  /* 卡面只留内侧的厚度线；朝外的投影由 .card-shadow 画（见下） */
  box-shadow:
    inset 0 3px 0 rgba(255, 255, 255, 0.9),
    inset 0 -4px 0 rgba(120, 96, 60, 0.28);
}

/* 卡面边缘的"厚度"高光条 */
.front-edge {
  position: absolute;
  inset: 0;
  border-radius: 14px;
  border: 2px solid rgba(185, 152, 92, 0.4);
  pointer-events: none;
}

.card-back {
  background:
    radial-gradient(circle at 50% 42%, rgba(255, 236, 170, 0.5) 0%, transparent 34%),
    linear-gradient(155deg, #8d6cc4 0%, #6a4fae 58%, #553c92 100%);
  box-shadow:
    inset 0 3px 0 rgba(255, 255, 255, 0.35),
    inset 0 -5px 0 rgba(30, 16, 66, 0.5);
}

.card-back::after {
  content: '';
  position: absolute;
  inset: 6px;
  border: 2px dashed rgba(255, 255, 255, 0.55);
  border-radius: 10px;
}

.back-emblem {
  font-size: clamp(42px, 16vmin, 80px);
  filter: drop-shadow(0 3px 4px rgba(30, 16, 66, 0.55));
}

/* 卡片投在桌面上的影子：翻起/悬停时影子随高度变化。
   - 必须待在卡片后面（负 z）：正的 translateZ 会让它浮到卡面上方，在每张卡正中盖出一团椭圆
   - 卡片朝外的投影统一由它画：它是独立合成层；卡面自己的模糊 box-shadow 画在倾斜的牌桌
     图层里，会被裁在牌桌边界附近，外侧一圈基本显示不出来 */
.card-shadow {
  position: absolute;
  /* 左右比卡片略宽、下沿探出一点：四周一圈淡晕，下沿最重（光从上方来） */
  inset: 2% -1.5% -2.5%;
  border-radius: 22px;
  background: rgba(8, 12, 26, 0.5);
  filter: blur(8px);
  transform: translateZ(-2px) translateY(2px);
  transition:
    transform 0.3s ease,
    opacity 0.3s ease;
}

/* 卡片离桌面越高，影子越大、越淡 */
.card3d:hover .card-shadow {
  transform: translateZ(-2px) translateY(4px) scale(1.06);
  opacity: 0.7;
}

.card3d.matched .card-shadow {
  transform: translateZ(-2px) translateY(6px) scale(1.1);
  opacity: 0.55;
}

.card-image {
  width: 92%;
  height: 92%;
  object-fit: contain;
  filter: drop-shadow(0 3px 3px rgba(90, 70, 30, 0.3));
}
</style>
