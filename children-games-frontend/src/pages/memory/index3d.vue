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
         近端一排卡片上有整条横带被牌桌「盖住」点不到，真机上点卡片边缘会没反应。
         行列数与牌桌尺寸都以 .scene 为准（尺寸容器）：牌桌的宽高按场景的 cqw/cqh 反推，见样式 -->
    <div ref="sceneRef" class="scene" :style="sceneStyle" @click="onSceneClick">
      <div class="table-top"></div>
      <div
        class="board3d"
        :style="{
          gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
          gridTemplateRows: `repeat(${rowCount}, 1fr)`,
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

// 牌桌的行列数：样式按它们把牌桌宽高反推成 1:1.28 的竖版牌面（与 2D 版同一口径）
const rowCount = computed(() => Math.ceil(totalCards.value / gridSize.value));
const sceneStyle = computed(() => ({
  '--cols': String(gridSize.value),
  '--rows': String(rowCount.value),
}));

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
/* 场景是尺寸容器，牌桌与桌面的尺寸都按它的 cqw/cqh（内容盒）反推：
   - 卡面保持 1:1.28 的竖版比例（与 2D 版同一口径），宽屏按高度反推、窄屏按宽度反推——
     原来牌桌直接铺满场景，桌面/横屏上卡片被拉成横条、底排与两侧被裁出屏幕
   - 牌桌绕横轴立起 10°、透视距离 1100px（与下方 transform / perspective 一致），
     透视原点在牌桌中心的上方：近端一排被放大、远端一排被缩小。下面几个系数都由这组几何推出 */
.scene {
  --gap: 10px;
  --card-ratio: 1.28;
  /* 三个透视系数先给固定的近似值兜底（不支持三角函数的旧内核），支持时在下面的 @supports 里换成精确值——
     精确式里任何一个失效都会让 --board-w 整条作废、牌桌塌成 0×0 */
  --h-fit: calc(100cqh / 1.04 * 0.985);
  --near: 1.075;
  --board-sink: calc(var(--board-h) * 0.024);
  /* 行列数由模板写入 */
  --board-w: min(
    calc(100cqw / var(--near)),
    calc(
      (var(--h-fit) - (var(--rows) - 1) * var(--gap)) / var(--rows) / var(--card-ratio) *
        var(--cols) + (var(--cols) - 1) * var(--gap)
    ),
    /* 大屏上卡片别无限放大 */ calc(var(--cols) * 220px + (var(--cols) - 1) * var(--gap))
  );
  --card-w: calc((var(--board-w) - (var(--cols) - 1) * var(--gap)) / var(--cols));
  --board-h: calc(var(--card-w) * var(--card-ratio) * var(--rows) + (var(--rows) - 1) * var(--gap));
  /* 桌面比牌桌两侧各宽一点；牌桌几乎占满时收到场景宽 */
  --table-w: min(96%, calc(var(--board-w) + 72px));
  flex: 1;
  min-height: 0;
  position: relative;
  perspective: 1100px;
  perspective-origin: 50% 18%;
  display: flex;
  align-items: center;
  justify-content: center;
  container: scene / size;
  padding: 10px 4px 22px;
}

/* 透视系数的精确值。牌桌高要先折成纯数字才能平方或相除：CSS 里长度不能直接做这两种运算，
   用 tan(atan2(长度, 1px))（支持容器查询单位的浏览器基本都支持，个别旧内核走上面的兜底值）。
   条件里要写成合法的声明：tan() 返回的是数字，直接当 width 会被判为不支持 */
@supports (width: calc(1px * tan(atan2(1px, 1px)))) {
  .scene {
    /* 透视把整块牌桌拉长约 (0.9855 + 0.5% × 场景高) 倍 */
    --stretch: tan(atan2(0.9855px + 0.00505cqh, 1px));
    /* 牌桌允许的最大高度：按拉伸系数反推，再留 1.5% 给抬起（悬停/配对）的卡片 */
    --h-fit: calc(100cqh / var(--stretch) * 0.985);
    /* 近端一排的放大倍数 = 1 / (1 − 牌桌高 / 12670px)。按「最大允许高度」算是偏保守的上界，不随牌桌变矮反复迭代 */
    --h-fit-num: tan(atan2(var(--h-fit), 1px));
    --near: calc(1 / (1 - var(--h-fit-num) / 12670));
    /* 透视还会把整块牌桌往下带（近端放大、远端缩小都朝下）：位移 ≈ 牌桌高² × sin(20°) / (8 × 1100px) */
    --board-h-num: tan(atan2(var(--board-h), 1px));
    --board-sink: calc(var(--board-h) * var(--board-h-num) * 0.0000389);
  }
}

/* 桌面：一块微亮的斜面，给卡牌一个"搁在上面"的基准。
   远端渐隐而不是一条硬边：硬边会从牌与牌的间隙里露出来，看着像接缝 */
.table-top {
  position: absolute;
  left: 50%;
  top: 4%;
  bottom: 0;
  width: var(--table-w);
  margin-left: calc(var(--table-w) / -2);
  background: linear-gradient(180deg, rgba(59, 77, 120, 0) 0%, #3b4d78 24%, #2e3d62 100%);
  border-radius: 26px 26px 0 0;
  box-shadow: inset 0 -10px 30px rgba(0, 0, 0, 0.4);
  transform: rotateX(16deg);
  transform-origin: 50% 100%;
}

.board3d {
  position: relative;
  display: grid;
  gap: var(--gap);
  width: var(--board-w);
  height: var(--board-h);
  /* 以中心为轴微微立起，再整体上移 --board-sink 抵消透视下移，牌桌投影正好居中 */
  transform: rotateX(10deg);
  translate: 0 calc(var(--board-sink) * -1);
  transform-style: preserve-3d;
}

.card3d {
  position: relative;
  min-height: 0;
  cursor: pointer;
  transform-style: preserve-3d;
  /* 卡面细节（圆角、徽记、投影）按卡片自身宽度缩放 */
  container-type: inline-size;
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
  border-radius: 8.4cqw;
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
  border-radius: 8.4cqw;
  border: clamp(1px, 1.2cqw, 2px) solid rgba(185, 152, 92, 0.4);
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
  inset: 3.6cqw;
  border: clamp(1px, 1.2cqw, 2px) dashed rgba(255, 255, 255, 0.55);
  border-radius: 6cqw;
}

/* 徽记跟随卡片宽度（原来按视口 vmin 定：横条卡片上星星会溢出卡面） */
.back-emblem {
  font-size: 44cqw;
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
  border-radius: 13cqw;
  background: rgba(8, 12, 26, 0.5);
  filter: blur(4.8cqw);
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
