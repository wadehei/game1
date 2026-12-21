<template>
  <div class="simon3d-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="simon3d-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button class="mode-switch-btn" title="切换 2D 模式" @click="go2d">2D</button>
      </template>
    </GameHeader>

    <!-- 竖屏街机柜：招牌灯带 → 状态屏 → 按键台 → 喇叭格栅 -->
    <div class="cabinet">
      <div class="marquee" aria-hidden="true">
        <span
          v-for="n in 4"
          :key="`l${n}`"
          class="bulb"
          :style="{ animationDelay: `${n * 0.2}s` }"
        ></span>
        <EmojiText class="marquee-icon" text="🎵" />
        <span class="marquee-title">音乐记忆</span>
        <span
          v-for="n in 4"
          :key="`r${n}`"
          class="bulb"
          :style="{ animationDelay: `${0.8 + n * 0.2}s` }"
        ></span>
      </div>

      <div class="screen">
        <span class="status-text"><EmojiText :text="statusText" /></span>
        <div class="dots" aria-hidden="true">
          <span
            v-for="n in levelConfig.seqLength"
            :key="n"
            class="dot"
            :class="{ on: n <= inputIndex }"
          ></span>
        </div>
      </div>

      <!-- 指针事件接在没做变换的 .deck 上，按下时按各按键投影到屏幕上的盒子判定按的是哪一枚。
           面板是三层 preserve-3d 嵌套，Chromium 对其中后代的命中测试不稳：上排两枚键整片点不到、
           下排呈条纹状丢点，真机上点了没反应。不能把事件直接绑在 .key3d 上 -->
      <div ref="deckRef" class="deck" @pointerdown.stop.prevent="onDeckPointerDown">
        <div class="console3d">
          <div class="console-panel">
            <div
              v-for="pad in PADS"
              :key="pad.id"
              :data-pad="pad.id"
              class="key3d"
              :class="[
                pad.color,
                {
                  lit: litPad === pad.id,
                  wrong: wrongPad === pad.id,
                  pressed: pressedPad === pad.id,
                },
              ]"
            >
              <span class="icon-shadow" aria-hidden="true"></span>
              <EmojiText class="key-icon" :text="pad.emoji" />
            </div>
          </div>
          <div class="console-front" aria-hidden="true"></div>
        </div>
      </div>

      <div class="grille" aria-hidden="true"></div>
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
import { ref, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import { useSimonGame, PADS } from './useSimonGame';
import { setGameMode } from '@/utils/modePreference';

import { useDailyGoal } from '@/composables/useDailyGoal';

const router = useRouter();

// 同一颗逻辑心脏：只换渲染层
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
  inputIndex,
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

// ── 按键命中：见模板里 .deck 的注释 ──
const deckRef = ref<HTMLElement | null>(null);
const pressedPad = ref<number | null>(null);
let pressTimer: ReturnType<typeof setTimeout> | null = null;

const onDeckPointerDown = (e: PointerEvent) => {
  const keys = Array.from(deckRef.value?.querySelectorAll<HTMLElement>('.key3d') ?? []);
  for (const key of keys) {
    const r = key.getBoundingClientRect();
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) continue;
    const id = Number(key.dataset.pad);
    // 按下下沉的反馈由自己管：:active 要靠浏览器命中到键本身，这里命中不稳
    pressedPad.value = id;
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      pressedPad.value = null;
    }, 150);
    tapPad(id);
    return;
  }
};

onUnmounted(() => {
  if (pressTimer) clearTimeout(pressTimer);
});

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const { isDaily, dailyGoal } = useDailyGoal('simon');
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

const go2d = () => {
  setGameMode('simon', '2d');
  router.push('/simon');
};
</script>

<style scoped>
.simon3d-game {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: radial-gradient(120% 80% at 50% 0%, #34346a 0%, #1b1b38 55%, #12122a 100%);
  padding: calc(12px + var(--sat, 0px)) 16px calc(12px + var(--sab, 0px));
  position: relative;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  overflow: hidden;
}

.simon3d-header {
  background: rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(10px);
  border-radius: 16px;
  margin-bottom: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
}

:deep(.simon3d-header .label) {
  color: rgba(255, 255, 255, 0.6);
}

:deep(.simon3d-header .value) {
  color: #fff;
}

:deep(.simon3d-header .sound-btn),
:deep(.simon3d-header .back-btn) {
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

/* ─── 机柜：占满顶栏与提示之间的全部高度 ─────────────────────── */
.cabinet {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 480px;
  margin: 0 auto;
  padding: 14px;
  border-radius: 28px;
  background: linear-gradient(180deg, #2c2c58 0%, #1d1d3c 100%);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.14),
    inset 0 -14px 30px rgba(0, 0, 0, 0.45),
    0 24px 50px rgba(0, 0, 0, 0.55);
}

/* 招牌：一排追逐的小灯 + 游戏名 */
.marquee {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 46px;
  flex-shrink: 0;
  border-radius: 14px;
  background: linear-gradient(180deg, #15152f 0%, #1e1e40 100%);
  box-shadow:
    inset 0 4px 12px rgba(0, 0, 0, 0.6),
    inset 0 0 0 2px rgba(255, 230, 109, 0.14);
  margin-bottom: 12px;
}

.marquee-title {
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 3px;
  color: #ffe66d;
  text-shadow: 0 0 12px rgba(255, 230, 109, 0.55);
}

.marquee-icon {
  font-size: 24px;
}

.bulb {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ffe66d;
  box-shadow: 0 0 8px #ffe66d;
  animation: bulbChase 1.6s ease-in-out infinite;
}

@keyframes bulbChase {
  0%,
  100% {
    opacity: 0.22;
  }
  50% {
    opacity: 1;
  }
}

/* 状态屏：内凹的 LED 屏，显示提示语与本关输入进度 */
.screen {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-shrink: 0;
  min-height: 104px;
  padding: 12px;
  border-radius: 16px;
  background:
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.03) 0 2px, transparent 2px 4px),
    linear-gradient(180deg, #0d1b2a 0%, #10243a 100%);
  box-shadow:
    inset 0 6px 16px rgba(0, 0, 0, 0.7),
    inset 0 0 0 2px rgba(120, 220, 255, 0.08);
  margin-bottom: 14px;
}

.status-text {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 1px;
  color: #ffe66d;
  text-shadow: 0 0 14px rgba(255, 230, 109, 0.5);
}

.dots {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  transition:
    background 0.2s ease,
    box-shadow 0.2s ease;
}

.dot.on {
  background: #63e0d6;
  box-shadow: 0 0 8px #63e0d6;
}

/* ─── 3D 按键台 ─────────────────────────── */
/* 容器查询单位随按键台的剩余空间走：面板在宽与高两个方向都不会溢出 */
.deck {
  flex: 1;
  min-height: 0;
  container-type: size;
  perspective: 900px;
  perspective-origin: 50% -12%;
  display: flex;
  justify-content: center;
  align-items: center;
  /* 指针事件接在这一层（见模板注释） */
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.console3d {
  position: relative;
  width: min(94cqw, 88cqh, 460px);
  transform-style: preserve-3d;
}

/* 面板本体：斜面朝向玩家 */
.console-panel {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 18px;
  padding: 22px;
  border-radius: 26px;
  background: linear-gradient(165deg, #33335e 0%, #232348 100%);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow:
    inset 0 10px 24px rgba(255, 255, 255, 0.08),
    inset 0 -8px 20px rgba(0, 0, 0, 0.45),
    0 18px 40px rgba(0, 0, 0, 0.5);
  transform: rotateX(24deg);
  transform-style: preserve-3d;
}

/* 面板前缘厚度：让控制台"立"起来 */
.console-front {
  position: absolute;
  left: 2%;
  right: 2%;
  bottom: -20px;
  height: 22px;
  border-radius: 0 0 20px 20px;
  background: linear-gradient(180deg, #1d1d3e 0%, #12122a 100%);
  transform: rotateX(-68deg);
  transform-origin: 50% 0;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.45);
}

/* ─── 厚实按键 ─────────────────────────── */
.key3d {
  position: relative;
  aspect-ratio: 1 / 1.28;
  border-radius: 26px;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  /* 堆叠出按键的厚度台阶 */
  box-shadow:
    0 8px 0 var(--key-side),
    0 14px 0 var(--key-bottom),
    0 20px 26px rgba(0, 0, 0, 0.5);
  transition:
    transform 0.14s ease,
    box-shadow 0.14s ease;
  transform-style: preserve-3d;
}

.key3d.red {
  --key-face: linear-gradient(160deg, #ff7a7a 0%, #ee5253 100%);
  --key-side: #b03a3c;
  --key-bottom: #7e2628;
}
.key3d.yellow {
  --key-face: linear-gradient(160deg, #ffec8a 0%, #feca57 100%);
  --key-side: #c99a2e;
  --key-bottom: #8f6d1c;
}
.key3d.teal {
  --key-face: linear-gradient(160deg, #63e0d6 0%, #1dd1a1 100%);
  --key-side: #169a76;
  --key-bottom: #0e6e53;
}
.key3d.green {
  --key-face: linear-gradient(160deg, #a9e9da 0%, #7acbb8 100%);
  --key-side: #549c8b;
  --key-bottom: #38705f;
}

.key3d::before {
  /* 键帽顶面 */
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 26px;
  background: var(--key-face);
  box-shadow:
    inset 0 4px 6px rgba(255, 255, 255, 0.45),
    inset 0 -5px 8px rgba(0, 0, 0, 0.22);
}

/* 点亮 / 点错时盖在键面上的一层，与键帽同圆角。
   这里不能用 filter：带 filter 的元素会被拍平出 3D 斜面，高亮会裁成方角矩形 */
.key3d::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 26px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.14s ease;
}

/* 按下：键帽下沉（真实按下走 .pressed，见 .deck 的指针处理；:active 留给键盘等直接命中键的情况） */
.key3d:active,
.key3d.pressed {
  transform: translateY(8px);
  box-shadow:
    0 0 0 var(--key-side),
    0 4px 0 var(--key-bottom),
    0 8px 14px rgba(0, 0, 0, 0.45);
}

/* 播放点亮：键帽弹起 + 泛光。
   弹起用 2D 缩放而不是 translateZ：带景深位移的图层上，边框盒外的 box-shadow
   在软件光栅化下会被按瓦片裁掉（白环和泛光缺一大块，不同像素密度缺的位置还不一样） */
.key3d.lit {
  transform: translateY(-3px) scale(1.03);
  box-shadow:
    0 10px 0 var(--key-side),
    0 16px 0 var(--key-bottom),
    0 0 0 4px rgba(255, 255, 255, 0.85),
    0 0 34px rgba(255, 255, 255, 0.55),
    0 24px 30px rgba(0, 0, 0, 0.5);
}

.key3d.lit::after {
  opacity: 1;
  background: radial-gradient(
    circle at 50% 42%,
    rgba(255, 255, 255, 0.8) 0%,
    rgba(255, 255, 255, 0.38) 55%,
    rgba(255, 255, 255, 0.14) 100%
  );
}

/* 点错：抖动 + 压暗 */
.key3d.wrong {
  animation: keyShake 0.4s ease;
}

.key3d.wrong::after {
  opacity: 1;
  background: rgba(20, 20, 30, 0.52);
}

.key3d.wrong .key-icon {
  opacity: 0.6;
}

@keyframes keyShake {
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

/* 键帽上的图腾：立在键面上的小立牌。
   图标自己不带 drop-shadow：投影画在悬空的图标平面里，会和倾斜的键面相交，
   越过交线的部分被键面挡住，星角之间会切出一条直线 */
.key-icon {
  position: absolute;
  left: 50%;
  top: 44%;
  transform: translate(-50%, -50%) rotateX(-24deg) translateZ(14px);
  font-size: min(24cqw, 96px);
  line-height: 1;
  pointer-events: none;
}

/* 图标落在键面上的影子：贴着图标脚下的一小片椭圆，留在键面平面里 */
.icon-shadow {
  position: absolute;
  left: 50%;
  top: calc(44% + min(24cqw, 96px) * 0.36);
  width: min(15cqw, 60px);
  height: min(3.6cqw, 15px);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: radial-gradient(
    ellipse,
    rgba(30, 14, 40, 0.38) 0%,
    rgba(30, 14, 40, 0.24) 50%,
    rgba(30, 14, 40, 0) 74%
  );
  transition: opacity 0.14s ease;
  pointer-events: none;
}

/* 点亮时键面自己发光，影子跟着变淡 */
.key3d.lit .icon-shadow {
  opacity: 0.45;
}

/* 底部喇叭格栅 */
.grille {
  flex-shrink: 0;
  height: 34px;
  margin-top: 16px;
  border-radius: 12px;
  background: repeating-linear-gradient(
    90deg,
    rgba(255, 255, 255, 0.16) 0 4px,
    transparent 4px 10px
  );
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.5);
}

.tip-text {
  text-align: center;
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
  margin-top: 12px;
}

@media (max-width: 380px) {
  .console-panel {
    gap: 12px;
    padding: 16px;
  }
}

/* 矮屏：收起装饰件，把高度让给按键台 */
@media (max-height: 700px) {
  .grille {
    display: none;
  }

  .marquee {
    height: 40px;
    margin-bottom: 10px;
  }

  .screen {
    min-height: 84px;
    margin-bottom: 10px;
  }

  /* 面板再收一点，底部给提示文字留出空隙 */
  .console3d {
    width: min(90cqw, 80cqh, 460px);
  }
}
</style>
