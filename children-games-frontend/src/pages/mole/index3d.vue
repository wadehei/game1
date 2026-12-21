<template>
  <div ref="gameRef" class="mole3d-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="mole3d-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button class="mode-switch-btn" title="切换 2D 模式" @click="go2d">2D</button>
      </template>
    </GameHeader>

    <!-- 3D 草坪场景：草坪占满顶栏以下的整块高度——远处栅栏、立体洞口、近处草地带 -->
    <div class="scene">
      <div class="lawn">
        <div class="fence" aria-hidden="true">
          <span v-for="i in 9" :key="i" class="fence-post"></span>
        </div>
        <div class="mole-board3d">
          <div v-for="(hole, index) in holes" :key="index" class="hole">
            <div class="hole-rim" aria-hidden="true"></div>
            <!-- 活动井用 clip-path 裁剪，不能用 overflow:hidden：
                 3D 上下文（preserve-3d + 旋转的草坪）里被 overflow 裁剪的后代，Chromium 的命中测试几何是错的——
                 地鼠画在洞里却点不到（真机 GPU 路径下完全没有可点区域）。详见 .well 的注释 -->
            <div class="well">
              <div
                v-if="hole.state !== 'empty'"
                class="critter"
                :class="[hole.kind, hole.state, { tempt: hole.kind === 'bunny' }]"
              >
                <!-- 点击目标收窄到地鼠脸：整个 .critter 盒子有洞口高度的 1.36 倍，会伸进上一排洞里 -->
                <!-- .critter-body 贴着地鼠脸：锤子与爆炸跟着头走（相对整个 .critter 盒子定位会飘到洞口上方一百多像素） -->
                <div class="critter-body">
                  <EmojiText
                    class="critter-face"
                    :text="hole.kind === 'bunny' ? '🐰' : '🐹'"
                    :variant="hole.state === 'whacked' ? 'dizzy' : undefined"
                    @pointerdown.stop.prevent="onWhack($event, index)"
                  />
                  <span v-if="hole.state === 'whacked'" class="hammer"
                    ><EmojiText text="🔨"
                  /></span>
                  <span v-if="hole.state === 'whacked'" class="hit-effect"
                    ><EmojiText text="💥"
                  /></span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="meadow" aria-hidden="true">
          <div class="meadow-inner">
            <EmojiText
              v-for="(flora, i) in FLORA"
              :key="i"
              class="flora"
              :class="{ lush: flora.lush }"
              :text="flora.emoji"
              :style="flora.style"
            />
          </div>
        </div>
        <div class="lawn-edge" aria-hidden="true"></div>
      </div>
    </div>

    <!-- 开场「准备-开始」门：点开始才生成地鼠并启动倒计时 -->
    <GameStartGate
      game="mole"
      :show="!started"
      icon="🐹"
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
      :title="gameWon ? winTitle : failReason"
      :info="`击中 ${hits} 只地鼠`"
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
import EmojiText from '@/components/EmojiText.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import { useMoleGame } from './useMoleGame';
import { setGameMode } from '@/utils/modePreference';
import { ref, computed } from 'vue';
import { nearMissGap } from '@/utils/nearMiss';
import { useDailyGoal } from '@/composables/useDailyGoal';
import { floatText, shake } from '@/utils/fx';
import { haptic } from '@/utils/haptics';
import { soundManager } from '@/utils/sound';

const router = useRouter();

// 同一颗逻辑心脏：只换渲染层
const {
  sounds,
  currentLevel,
  hits,
  hearts,
  timeLeft,
  showResult,
  gameWon,
  stars,
  failReason,
  paused,
  showLevelSelect,
  holes,
  levelConfig,
  headerItems,
  started,
  beginPlay,
  whack,
  pauseGame,
  resumeGame,
  openLevelSelect,
  closeLevelSelect,
  chooseLevel,
  restartGame,
  nextLevel,
} = useMoleGame();

const quitGame = () => {
  router.back();
};

// 差一点：没打够但差得不多时，结算里说清还差几只
const nearMissText = computed(() =>
  nearMissGap(hits.value, levelConfig.value.targetHits ?? 0, '只')
);

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const { isDaily, dailyGoal } = useDailyGoal('mole');
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

const go2d = () => {
  setGameMode('mole', '2d');
  router.push('/mole');
};

// ── 命中手感：飘字 + 震动 + 连击音阶（与 2D 版保持同一套反馈）──
const gameRef = ref<HTMLElement | null>(null);
let combo = 0;
let lastHitAt = 0;

const onWhack = (e: PointerEvent, index: number) => {
  const hitsBefore = hits.value;
  const heartsBefore = hearts.value;
  const target = e.currentTarget as HTMLElement | null;
  whack(index);

  if (hits.value > hitsBefore) {
    // 1.4s 内连续命中算连击，飘字与音阶随连击升级
    const now = performance.now();
    combo = now - lastHitAt < 1400 ? combo + 1 : 1;
    lastHitAt = now;
    haptic('medium');
    if (combo >= 2) soundManager.playCombo(combo);
    const root = gameRef.value;
    if (target && root) {
      const r = target.getBoundingClientRect();
      const br = root.getBoundingClientRect();
      floatText(
        root,
        r.left - br.left + r.width / 2,
        r.top - br.top + r.height * 0.25,
        combo >= 2 ? `连击 x${combo}` : '+1',
        { color: combo >= 3 ? '#ffd166' : '#ffffff', size: combo >= 2 ? 26 : 22 }
      );
    }
  } else if (hearts.value < heartsBefore) {
    // 打到小兔子：连击清零，重震 + 场景抖一下
    combo = 0;
    lastHitAt = 0;
    haptic('warning');
    shake(gameRef.value, 'strong');
  }
};

// 近处草地带的小花小草（纯装饰，按百分比撒在空出来的地面上，轻轻摆动）
// 尺寸用 em：跟随 .meadow-inner 的字号，草地带越高花草越大（近处的东西本来就该更大）
// lush 的几株只在草地带够高（长屏）时才出现，矮草地带不拥挤，见样式里的容器查询
const FLORA: Array<{ emoji: string; style: Record<string, string>; lush?: boolean }> = [
  { emoji: '🌼', style: { left: '5%', bottom: '26%', fontSize: '1.7em', animationDelay: '0s' } },
  { emoji: '🌷', style: { left: '18%', bottom: '60%', fontSize: '1.5em', animationDelay: '0.7s' } },
  { emoji: '🦋', style: { left: '31%', bottom: '40%', fontSize: '1.4em', animationDelay: '1.1s' } },
  { emoji: '🍀', style: { left: '31%', bottom: '6%', fontSize: '1.7em', animationDelay: '1.3s' } },
  { emoji: '🌻', style: { left: '45%', bottom: '14%', fontSize: '2.1em', animationDelay: '0.4s' } },
  { emoji: '🌼', style: { left: '62%', bottom: '50%', fontSize: '1.5em', animationDelay: '1.6s' } },
  { emoji: '🌸', style: { left: '76%', bottom: '8%', fontSize: '1.7em', animationDelay: '0.9s' } },
  { emoji: '🌷', style: { left: '89%', bottom: '54%', fontSize: '1.6em', animationDelay: '1.9s' } },
  {
    emoji: '🌸',
    style: { left: '10%', bottom: '74%', fontSize: '1.3em', animationDelay: '1.5s' },
    lush: true,
  },
  {
    emoji: '🌻',
    style: { left: '24%', bottom: '20%', fontSize: '1.9em', animationDelay: '0.2s' },
    lush: true,
  },
  {
    emoji: '🌵',
    style: { left: '43%', bottom: '62%', fontSize: '1.5em', animationDelay: '0s' },
    lush: true,
  },
  {
    emoji: '🍀',
    style: { left: '55%', bottom: '36%', fontSize: '1.5em', animationDelay: '1.8s' },
    lush: true,
  },
  {
    emoji: '🍁',
    style: { left: '66%', bottom: '6%', fontSize: '1.8em', animationDelay: '1.2s' },
    lush: true,
  },
  {
    emoji: '🌼',
    style: { left: '70%', bottom: '80%', fontSize: '1.3em', animationDelay: '0.6s' },
    lush: true,
  },
  {
    emoji: '🦋',
    style: { left: '84%', bottom: '30%', fontSize: '1.5em', animationDelay: '1.4s' },
    lush: true,
  },
  {
    emoji: '🌷',
    style: { left: '94%', bottom: '78%', fontSize: '1.4em', animationDelay: '2.1s' },
    lush: true,
  },
];
</script>

<style scoped>
.mole3d-game {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  /* 天空到草地的纵深底色 */
  background: linear-gradient(180deg, #7ec8f0 0%, #bfe6a0 42%, #8fce62 100%);
  padding: calc(12px + var(--sat, 0px)) 16px calc(12px + var(--sab, 0px));
  position: relative;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  overflow: hidden;
}

.mole3d-header {
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(10px);
  border-radius: 16px;
  margin-bottom: 14px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
}

:deep(.mole3d-header .label) {
  color: #4a7c2a;
  font-weight: 600;
}

:deep(.mole3d-header .value) {
  color: #2d5a12;
}

:deep(.mole3d-header .value.warning) {
  color: #e67e22;
}

:deep(.mole3d-header .sound-btn),
:deep(.mole3d-header .back-btn) {
  background: rgba(86, 171, 47, 0.15);
}

.mode-switch-btn {
  background: rgba(86, 171, 47, 0.15);
  color: #2d5a12;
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
  background: rgba(86, 171, 47, 0.3);
  transform: scale(1.1);
}

.mode-switch-btn:active {
  transform: scale(0.95);
}

/* ─── 3D 场景 ─────────────────────────── */
/* 草坪占满顶栏以下的全部高度。场景与草坪各是一层尺寸容器：
   - 草坪的宽、高按场景的 cqw/cqh 反推（宽屏最宽 460px；高度里预留透视放大与土沿）
   - 洞口的行高、行距按草坪自己的 cqw/cqh 反推
   九个洞在任何屏幕比例下都完整落在屏内（宽屏不再撑满整行，横屏不再裁掉下两排） */
.scene {
  flex: 1;
  min-height: 0;
  container: scene / size;
  perspective: 1800px;
  perspective-origin: 50% 0%;
  display: flex;
  justify-content: center;
}

.lawn {
  /* 草坪布局高：草坪以远端为轴立起 12°，近端被透视放大约 7.5%，再留 20px 给底部土沿，
     这样整块草坪（含土沿）刚好收在场景内，底边不再被屏幕裁掉 */
  --fit-h: calc((100cqh - 20px) / 1.075);
  /* 宽度：三排洞（1.22 倍行高）+ 内边距 + 至少 64px 草地带能放进 --fit-h 时的最大宽度 */
  --lawn-w: min(100cqw, 460px, calc((var(--fit-h) - 75px) / 1.22));
  position: relative;
  flex: 0 1 auto;
  width: var(--lawn-w);
  height: var(--fit-h);
  container: lawn / size;
  display: flex;
  flex-direction: column;
  padding: 46px 12px 18px;
  border-radius: 22px;
  background: linear-gradient(180deg, #79b850 0%, #5d9e3a 100%);
  box-shadow:
    inset 0 12px 26px rgba(255, 255, 255, 0.22),
    inset 0 -8px 22px rgba(24, 60, 12, 0.35);
  /* 以远端边为轴微微立起：近处略大、远处略小 */
  transform: rotateX(12deg);
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}

/* 草坪厚度侧面：让"地块"立起来 */
.lawn-edge {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -16px;
  height: 16px;
  border-radius: 0 0 18px 18px;
  background: linear-gradient(180deg, #4a2d18 0%, #38210f 100%);
  transform: rotateX(-72deg);
  transform-origin: 50% 0;
  box-shadow: 0 6px 14px rgba(20, 40, 10, 0.35);
}

/* 远处一排栅栏：立在草坪的远端边内侧（不再探出草坪、被顶栏压住） */
.fence {
  position: absolute;
  top: 8px;
  left: 10px;
  right: 10px;
  height: 32px;
  display: flex;
  justify-content: space-between;
  opacity: 0.9;
}

/* 两道横档 */
.fence::before,
.fence::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(180deg, #d8b27c 0%, #b98c55 100%);
  box-shadow: 0 2px 3px rgba(60, 40, 16, 0.25);
}

.fence::before {
  top: 8px;
}

.fence::after {
  top: 19px;
}

.fence-post {
  position: relative;
  z-index: 1;
  width: 10px;
  background: linear-gradient(90deg, #c9a06a 0%, #a87e4c 100%);
  border-radius: 3px 3px 0 0;
  box-shadow: 0 3px 5px rgba(60, 40, 16, 0.3);
}

.mole-board3d {
  /* 以下 cqw/cqh 都是草坪的内容盒：扣过内边距，直接按三等分算 */
  --gap: 12px;
  /* 列宽 = （草坪内容宽 − 两道列间距）÷ 3 */
  --col: calc((100cqw - 2 * var(--gap)) / 3);
  /* 行高：矮屏取 1.22 倍列宽；长屏按「草地带只留 150px」反推，最多拉到 1.36 倍 */
  --row: clamp(
    calc(var(--col) * 1.22),
    calc((100cqh - 156px - 2 * var(--gap)) / 3),
    calc(var(--col) * 1.36)
  );
  /* 行高到了上限还剩的高度交给行距（列间距~34px），网格整体更舒展 */
  --row-gap: clamp(var(--gap), calc((100cqh - 156px - 3 * var(--row)) / 2), 34px);
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--row-gap) var(--gap);
}

/* 近处草地带：吃掉洞口下方多出来的地面，撒几株小花 */
.meadow {
  flex: 1;
  min-height: 20px;
  position: relative;
  margin-top: 6px;
  container: meadow / size;
  background: radial-gradient(ellipse at 50% 100%, rgba(255, 255, 160, 0.2) 0%, transparent 70%);
}

/* 花草字号跟随草地带自身的高度：长屏上草地带更高，花草同步变大 */
.meadow-inner {
  position: absolute;
  inset: 0;
  font-size: clamp(17px, 17cqh, 34px);
}

.flora {
  position: absolute;
  line-height: 1;
  transform-origin: 50% 100%;
  animation: floraSway 3.2s ease-in-out infinite;
  filter: drop-shadow(0 2px 2px rgba(20, 50, 10, 0.3));
}

/* 第二批花草只在草地带够高时出现（矮草地带保持清爽） */
.flora.lush {
  display: none;
}

@container meadow (min-height: 140px) {
  .flora.lush {
    display: block;
  }
}

@keyframes floraSway {
  0%,
  100% {
    transform: rotate(-6deg);
  }
  50% {
    transform: rotate(6deg);
  }
}

/* ─── 立体洞口 ─────────────────────────── */
.hole {
  position: relative;
  /* 高度由 .lawn 上的 --row 给（矮屏略高于宽：立起的草坪上看着仍是圆洞；长屏再拉长铺开） */
  height: var(--row);
  /* 容器查询单位：地鼠插画尺寸跟随洞口宽度 */
  container-type: inline-size;
}

/* 洞口土圈：微微凸起的环形边 */
.hole-rim {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(ellipse at 50% 42%, #2c1b0e 0%, #4d3117 58%, #7a5124 100%);
  box-shadow:
    inset 0 10px 18px rgba(0, 0, 0, 0.62),
    inset 0 -3px 8px rgba(255, 226, 160, 0.22),
    0 4px 0 rgba(46, 82, 24, 0.9),
    0 7px 12px rgba(20, 40, 10, 0.3);
}

/* 坑口上沿高光：洞是"凹下去"的关键暗示 */
.hole-rim::before {
  content: '';
  position: absolute;
  inset: 7%;
  border-radius: 50%;
  background: radial-gradient(
    ellipse at 50% 20%,
    rgba(0, 0, 0, 0.75) 0%,
    #33200f 64%,
    #58391a 100%
  );
  box-shadow: inset 0 6px 12px rgba(0, 0, 0, 0.6);
}

/* 地鼠活动井：只允许地鼠出现在洞口中心线以上，钻出时被井口裁剪。
   裁剪必须用 clip-path 而不是 overflow:hidden——草坪是 preserve-3d 的 3D 上下文，
   Chromium 对其中被 overflow 裁剪的后代做命中测试时几何算错（地鼠画在洞里、可点区域却跑到别处，
   GPU 路径下干脆没有可点区域）。clip-path 的命中测试是对的，两种渲染路径都验证过 */
.well {
  position: absolute;
  bottom: 50%;
  left: 13%;
  right: 13%;
  top: -105%;
  clip-path: inset(0);
  pointer-events: none;
}

.critter {
  pointer-events: none;
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 84%;
  height: 88%;
  transform: translateX(-50%) translateY(102%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

/* 地鼠冒头：带一点向后仰的立体感 */
.critter.up {
  animation: critterRise3d 0.22s cubic-bezier(0.25, 1.4, 0.5, 1) forwards;
}

@keyframes critterRise3d {
  from {
    transform: translateX(-50%) translateY(102%) rotateX(38deg) scale(0.92);
  }
  to {
    transform: translateX(-50%) translateY(8%) rotateX(0deg) scale(1);
  }
}

.critter.whacked {
  animation: critterSquash3d 0.25s ease-in forwards;
}

@keyframes critterSquash3d {
  0% {
    transform: translateX(-50%) translateY(8%) scale(1, 1);
  }
  55% {
    transform: translateX(-50%) translateY(26%) scale(1.22, 0.68);
  }
  100% {
    transform: translateX(-50%) translateY(96%) scale(0.8, 0.5);
    opacity: 0;
  }
}

.critter.bunny.tempt .critter-face {
  animation: temptWiggle 0.8s ease-in-out infinite;
}

/* 贴着地鼠脸的一层：锤子、爆炸以它为定位基准 */
.critter-body {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.critter-face {
  position: relative;
  z-index: 1;
  /* 插画自带身体：比地鼠点击盒更宽，冒头时占满洞口上半圈（多余的被活动井裁掉） */
  font-size: 76cqw;
  line-height: 1;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.3));
  /* 点击目标 = 地鼠脸本身（.critter 盒子不接事件） */
  pointer-events: auto;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

/* 敲击锤子：从右上抡下来 */
.hammer {
  position: absolute;
  right: -8px;
  top: -16px;
  font-size: 40cqw;
  transform-origin: 85% 85%;
  animation: hammerSmack 0.28s ease-out forwards;
  pointer-events: none;
  z-index: 2;
}

@keyframes hammerSmack {
  0% {
    transform: rotate(-70deg) scale(1.15);
    opacity: 1;
  }
  55% {
    transform: rotate(6deg) scale(1);
    opacity: 1;
  }
  100% {
    transform: rotate(6deg) translateY(5px);
    opacity: 0;
  }
}

.hit-effect {
  position: absolute;
  top: 20%;
  font-size: 46cqw;
  animation: hitPop 0.25s ease-out forwards;
}

@keyframes temptWiggle {
  0%,
  100% {
    transform: rotate(-6deg);
  }
  50% {
    transform: rotate(6deg);
  }
}

@keyframes hitPop {
  0% {
    transform: scale(0.5);
    opacity: 1;
  }
  100% {
    transform: scale(1.6);
    opacity: 0;
  }
}

@media (max-width: 480px) {
  .lawn {
    --lawn-w: min(100cqw, 460px, calc((var(--fit-h) - 99px) / 1.22));
    padding: 42px 10px 16px;
  }

  .mole-board3d {
    --gap: 10px;
  }
}

/* 很矮的窗口（横屏/桌面小窗）：收掉栅栏与草地装饰，草坪收成一块方块，保证三排都在屏内 */
@media (max-height: 560px) {
  .fence,
  .meadow {
    display: none;
  }

  .lawn {
    /* 方块草坪：高 = 场景高 − 土沿；宽按「网格正好填满内容高」反推 */
    --fit-h: calc(100cqh - 16px);
    --lawn-w: min(100cqw, calc(100cqh - 20px));
    padding: 12px 10px;
  }

  .mole-board3d {
    --gap: 10px;
    --row: var(--col);
    --row-gap: var(--gap);
  }
}
</style>
