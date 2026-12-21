<template>
  <div class="claw-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="claw-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    >
      <template #actions>
        <button
          class="mode-switch-btn"
          title="切换 3D 模式"
          @pointerdown="prefetch3d('claw')"
          @click="go3d"
        >
          3D
        </button>
      </template>
    </GameHeader>

    <!-- 状态提示 -->
    <div class="status-bar">
      <span class="status-text">{{ statusText }}</span>
    </div>

    <!-- 娃娃机 -->
    <div ref="machineRef" class="machine" :class="{ dropping: isDropping }">
      <!-- 爪子导轨 + 爪子 -->
      <div ref="railRef" class="rail">
        <div
          class="claw"
          :class="{ dropping: isDropping, holding: isHolding }"
          :style="{ left: clawX * 100 + '%', top: clawY + 'px', '--rope': clawY + 'px' }"
        >
          <div class="claw-arm"><EmojiText text="🪝" /></div>
        </div>
      </div>
      <!-- 奖品台 -->
      <div ref="shelfRef" class="shelf">
        <button
          v-for="prize in prizes"
          :key="prize.id"
          class="prize"
          :class="{ gone: prize.grabbed, 'back-row': prize.row === 1 }"
          :style="{ left: prize.x * 100 + '%' }"
          :disabled="prize.grabbed"
        >
          <EmojiText :text="prize.emoji" />
        </button>
      </div>
      <!-- 出口 -->
      <div class="chute">
        <EmojiText
          v-for="(p, i) in collectedPrizes.slice(-6)"
          :key="i"
          class="chute-prize"
          :text="p"
        />
      </div>
      <!-- 抓取按钮 -->
      <button class="drop-btn" :disabled="isDropping || showResult || paused" @click="dropClaw">
        抓！
      </button>
    </div>

    <div class="tip-text">爪子左右移动，看准了按「抓！」——把小礼物都抓出来吧！</div>

    <!-- 开场「准备-开始」门：点开始才放奖品并启动倒计时（爪子照常巡航） -->
    <GameStartGate
      game="claw"
      :show="!started"
      icon="🧸"
      :title="`第 ${currentLevel} 关`"
      :goal="dailyGoal"
      @begin="beginPlay"
    />

    <!-- 游戏结果弹窗（通关自动开始下一关） -->
    <ResultModal
      :show="showResult"
      :won="gameWon"
      :stars="stars"
      :icon="gameWon ? '🧸' : '💪'"
      :title="gameWon ? winTitle : '时间到了，再试一次！'"
      :info="gameWon ? `抓到 ${collected} 只礼物` : '看准再按，不着急'"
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
      @close="showLevelSelect = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { prefetch3d } from '@/utils/prefetch';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import { useClawGame } from './useClawGame';
import { useDailyGoal } from '@/composables/useDailyGoal';
import { onMounted } from 'vue';
import { getGameMode, setGameMode, maybeShow3dHint } from '@/utils/modePreference';
import { showToast } from '@/utils/toastBus';
import { floatText } from '@/utils/fx';
import { haptic } from '@/utils/haptics';

const router = useRouter();
const { isDaily, dailyGoal } = useDailyGoal('claw');
const winTitle = isDaily ? '挑战完成！' : '全部抓到啦！';

// 逻辑层（2D/3D 共用）：巡航/下爪判定/计时/进度上报；巡航宽度注入导轨 DOM 宽
const railRef = ref<HTMLElement | null>(null);
const machineRef = ref<HTMLElement | null>(null);

// 爪子下探到奖品中心所需的额外行程（奖品立在导轨下方的奖品台上）
const PRIZE_REACH = 62;
const {
  sounds,
  currentLevel,
  showResult,
  gameWon,
  stars,
  showLevelSelect,
  paused,
  clawX,
  isDropping,
  isReleasing,
  isHolding,
  prizes,
  collected,
  collectedPrizes,
  headerItems,
  statusText,
  started,
  dropClaw,
  beginPlay,
  pauseGame,
  resumeGame,
  openLevelSelect,
  chooseLevel,
  quitGame,
  restartGame,
  nextLevel,
} = useClawGame(() => railRef.value?.offsetWidth || 300);

// 渲染细节：下爪/收爪位移只属 2D CSS（450ms 与逻辑层下爪时序对齐）
// 下爪行程 = 导轨实际高度 + 伸进奖品台的距离，爪子真正落到奖品上而不是停在导轨底边
const clawY = ref(0);
watch(isDropping, (dropping) => {
  if (dropping) clawY.value = (railRef.value?.offsetHeight || 150) + PRIZE_REACH;
});

// 抓到手感：计数 +1 时在出口上方飘字 + 成功震动（重开关卡归零不触发）
watch(collected, (now, before) => {
  if (now <= (before ?? 0)) return;
  haptic('success');
  const machine = machineRef.value;
  const chute = machine?.querySelector<HTMLElement>('.chute');
  if (!machine || !chute) return;
  const r = chute.getBoundingClientRect();
  const mr = machine.getBoundingClientRect();
  floatText(machine, r.left - mr.left + r.width / 2, r.top - mr.top, '抓到啦！', {
    color: '#e8447f',
    size: 24,
  });
});
watch(isReleasing, (releasing) => {
  if (releasing) clawY.value = 0;
});

const go3d = () => {
  setGameMode('claw', '3d');
  router.push('/claw-3d');
};
// 默认模式：家长中心设为 3D 或本游戏上次切到 3D → 直接进 3D 版
onMounted(() => {
  if (getGameMode('claw') === '3d') {
    router.replace('/claw-3d');
    return;
  }
  if (maybeShow3dHint('claw')) {
    showToast('试试右上角「3D」按钮，切换立体画面～', 'info');
  }
});
</script>

<style scoped>
.claw-game {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 16px 24px;
  background: linear-gradient(160deg, #fdeff4 0%, #f9e0ec 55%, #f3d2e3 100%);
  box-sizing: border-box;
  overflow-x: hidden;
}

/* 娃娃机整体垂直居中（提示语上方、说明下方各吃一半剩余高度） */
.status-bar {
  margin: auto 0 12px;
  padding-top: 8px;
}

.status-text {
  font-size: 16px;
  color: #a05a7c;
  font-weight: 700;
}

/* ── 娃娃机 ── */
.machine {
  position: relative;
  width: min(94vw, 440px);
  background: #fff;
  border-radius: 20px;
  padding: 14px;
  box-shadow: 0 10px 28px rgba(190, 110, 150, 0.22);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rail {
  position: relative;
  /* 不裁剪：爪子下探时要越过导轨底边落到奖品台上 */
  overflow: visible;
  z-index: 2;
  /* 高屏上导轨更高，爪子行程随之变长（下爪位移按实际高度计算） */
  height: clamp(150px, 26vh, 240px);
  background: linear-gradient(180deg, #fdf2f7 0%, #fbe4ef 100%);
  border-radius: 12px;
}

.claw {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  transition: top 0.45s ease-in-out;
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
}

/* 吊绳：从导轨顶垂到爪子，长度随下爪行程变化 */
.claw::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: calc(100% - 6px);
  transform: translateX(-50%);
  width: 3px;
  height: var(--rope, 0px);
  background: linear-gradient(180deg, rgba(160, 90, 125, 0.25) 0%, #b97a9a 100%);
  border-radius: 2px;
}

.claw-arm {
  font-size: 52px;
  line-height: 1;
  filter: drop-shadow(0 3px 4px rgba(160, 90, 125, 0.35));
}

.claw.holding .claw-arm {
  transform: rotate(-12deg);
}

/* ── 奖品台 ── */
.shelf {
  /* 奖品图案大小（窄屏调小）与后排台阶的高度，两处要跟着一起变 */
  --prize-size: 52px;
  --step-h: calc(var(--prize-size) * 0.6);
  position: relative;
  z-index: 1;
  height: clamp(116px, 15vh, 150px);
  background: repeating-linear-gradient(90deg, #fce8f1 0, #fce8f1 22px, #f9dceb 22px, #f9dceb 24px);
  border-radius: 12px;
  overflow: hidden;
}

/* 池尾的台阶：一条比池底高的台面，后排奖品坐在上面 */
.shelf::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: var(--step-h);
  box-sizing: border-box;
  border-top: 2px solid #f3b3ce;
  background: linear-gradient(180deg, #ffdcee 0%, #fbd6e6 100%);
}

.prize {
  position: absolute;
  bottom: 8px;
  z-index: 1;
  transform: translateX(-50%);
  font-size: var(--prize-size);
  line-height: 1;
  background: none;
  border: none;
  cursor: default;
  padding: 0;
  filter: drop-shadow(0 2px 3px rgba(160, 90, 125, 0.3));
}

/* 后排：坐在台阶上，略小，画在前排后面 */
.prize.back-row {
  bottom: calc(8px + var(--step-h));
  z-index: 0;
  transform: translateX(-50%) scale(0.9);
}

.prize.gone {
  visibility: hidden;
}

/* ── 出口 ── */
.chute {
  min-height: 34px;
  background: #fbe4ef;
  border-radius: 10px;
  padding: 4px 10px;
  display: flex;
  gap: 6px;
  align-items: center;
  overflow: hidden;
}

.chute-prize {
  font-size: 26px;
}

/* ── 抓取按钮 ── */
.drop-btn {
  align-self: center;
  width: 148px;
  height: 58px;
  border: none;
  border-radius: 26px;
  background: linear-gradient(135deg, #f66d9b 0%, #e8447f 100%);
  color: #fff;
  font-size: 22px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(232, 68, 127, 0.4);
  transition:
    transform 0.1s ease,
    opacity 0.15s ease;
}

.drop-btn:active {
  transform: scale(0.94);
}

.drop-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.mode-switch-btn {
  background: rgba(232, 68, 127, 0.12);
  color: #c2416e;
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
  background: rgba(232, 68, 127, 0.24);
  transform: scale(1.1);
}

.mode-switch-btn:active {
  transform: scale(0.95);
}

.tip-text {
  margin-top: 14px;
  margin-bottom: auto;
  padding-bottom: 8px;
  font-size: 14px;
  color: #b5788f;
  text-align: center;
}

@media (max-width: 420px) {
  .rail {
    height: clamp(140px, 26vh, 220px);
  }

  .shelf {
    --prize-size: 36px;
  }
}
</style>
