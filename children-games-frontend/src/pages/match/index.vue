<template>
  <div class="match-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="match-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    />

    <!-- 状态提示 -->
    <div class="status-bar">
      <span class="status-text">{{ statusText }}</span>
    </div>

    <!-- 连线棋盘：左列 + 连线 + 右列 -->
    <div ref="boardRef" class="match-board">
      <!-- 像素坐标系（不设 viewBox）：线宽恒定，端点按卡片槽位中心计算 -->
      <svg class="lines-svg">
        <line
          v-for="(line, i) in lines"
          :key="i"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
          :class="['match-line', { wrong: line.wrong }]"
          :style="{ '--len': `${line.len}px` }"
        />
      </svg>

      <div class="item-col left-col">
        <button
          v-for="item in leftItems"
          :key="item.id"
          v-press="(e) => tapItem(item, 'left', e)"
          class="match-item"
          :class="itemClass(item, 'left')"
        >
          <span v-if="item.emojiCount" class="emoji-count">
            <EmojiText v-for="n in item.emojiCount" :key="n" :text="item.emoji" />
          </span>
          <EmojiText v-else-if="item.emoji" class="item-emoji" :text="item.emoji" />
          <span v-else class="item-text">{{ item.text }}</span>
        </button>
      </div>

      <div class="col-gap" />

      <div class="item-col right-col">
        <button
          v-for="item in rightItems"
          :key="item.id"
          v-press="(e) => tapItem(item, 'right', e)"
          class="match-item"
          :class="itemClass(item, 'right')"
        >
          <span v-if="item.emojiCount" class="emoji-count">
            <EmojiText v-for="n in item.emojiCount" :key="n" :text="item.emoji" />
          </span>
          <EmojiText v-else-if="item.emoji" class="item-emoji" :text="item.emoji" />
          <span v-else class="item-text">{{ item.text }}</span>
        </button>
      </div>
    </div>

    <div class="tip-text">点击左边和右边一对好朋友的文字或图片！</div>

    <!-- 开场「准备-开始」门：点开始才生成题目并启动倒计时 -->
    <GameStartGate
      game="match"
      :show="!started"
      icon="🔗"
      :title="`第 ${currentLevel} 关`"
      :goal="dailyGoal"
      @begin="beginPlay"
    />

    <!-- 游戏结果弹窗（通关自动开始下一关） -->
    <ResultModal
      :show="showResult"
      :won="gameWon"
      :stars="stars"
      :icon="gameWon ? '🎉' : '💪'"
      :title="gameWon ? winTitle : '时间到了，再试一次！'"
      :info="`剩余 ${timeLeft} 秒`"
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
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { vPress } from '@/directives/press';
import { useGameSounds } from '@/composables/useGameSounds';
import { useGameProgress } from '@/composables/useGameProgress';
import { useGameLifecycle } from '@/composables/useGameLifecycle';
import { getLevelOverride } from '@/api/game';
import { speak, playVoice } from '@/utils/voice';
import { defaultLevelConfig } from '@/utils/levelDefaults';
import { getActiveDailyRule } from '@/utils/dailyChallenge';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import EmojiText from '@/components/EmojiText.vue';
import { floatText, pop } from '@/utils/fx';
import { haptic } from '@/utils/haptics';

interface Item {
  id: string; // 唯一键（左右两侧同 pair 的 id 相同）
  emoji?: string;
  emojiCount?: number;
  text?: string;
  bg?: string;
}

const router = useRouter();
const boardRef = ref<HTMLElement | null>(null);
const sounds = useGameSounds();
const { loadStartLevel, saveProgress: saveGameProgress, recordPlay } = useGameProgress('match');

const currentLevel = ref(1);
const timeLeft = ref(120);
const showResult = ref(false);
const gameWon = ref(false);
const stars = ref(0);
const showLevelSelect = ref(false);
const paused = ref(false);

const leftItems = ref<Item[]>([]);
const rightItems = ref<Item[]>([]);
const matchedIds = ref<Set<string>>(new Set());
const selected = ref<{ item: Item; side: 'left' | 'right' } | null>(null);
const wrongPair = ref<{ left: string; right: string } | null>(null);

const levelConfig = ref<Record<string, any>>({ pairs: 3, timeLimit: 120 });

let gameEnded = false;
let tickTimer: ReturnType<typeof setInterval> | null = null;

// ── 内容池（三种类型按关卡轮换） ──
const COUNT_POOL = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const ANIMAL_PAIRS: [string, string][] = [
  ['🐰', '🥕'],
  ['🐼', '🎋'],
  ['🐱', '🐟'],
  ['🐭', '🧀'],
  ['🐶', '🦴'],
  ['🐒', '🍌'],
  ['🐘', '🍉'],
  ['🐿️', '🌰'],
];
const COLOR_PAIRS: [string, string][] = [
  ['🔴', '红'],
  ['🟡', '黄'],
  ['🟢', '绿'],
  ['🔵', '蓝'],
  ['🟣', '紫'],
  ['🟠', '橙'],
];

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const buildRound = (level: number, pairs: number) => {
  const typeIdx = Math.floor((level - 1) / 3) % 3;
  const left: Item[] = [];
  const right: Item[] = [];

  if (typeIdx === 0) {
    // 数字 ↔ 数量（左右两侧共用配对 id，判定按 id 相等）
    const nums = shuffle(COUNT_POOL).slice(0, pairs);
    for (const n of nums) {
      left.push({ id: `p-${n}`, text: String(n) });
      right.push({ id: `p-${n}`, emoji: '🍎', emojiCount: n });
    }
  } else if (typeIdx === 1) {
    // 动物 ↔ 爱吃的食物
    const ps = shuffle(ANIMAL_PAIRS).slice(0, pairs);
    for (const [animal, food] of ps) {
      left.push({ id: `p-${animal}`, emoji: animal });
      right.push({ id: `p-${animal}`, emoji: food });
    }
  } else {
    // 颜色圆点 ↔ 汉字
    const ps = shuffle(COLOR_PAIRS).slice(0, pairs);
    for (const [dot, label] of ps) {
      left.push({ id: `p-${label}`, emoji: dot });
      right.push({ id: `p-${label}`, text: label });
    }
  }

  leftItems.value = left;
  rightItems.value = shuffle(right);
  matchedIds.value = new Set();
  selected.value = null;
  wrongPair.value = null;
};

const headerItems = computed(() => [
  { label: '关卡', value: currentLevel.value },
  { label: '进度', value: `${matchedIds.value.size}/${levelConfig.value.pairs}` },
  { label: '时间', value: `${timeLeft.value}s` },
]);

const statusText = computed(() => {
  if (gameEnded) return gameWon.value ? '全部连对，太棒了！' : '时间到啦～';
  if (paused.value) return '游戏暂停中';
  if (selected.value) return '再点右边配对的小伙伴';
  return '点击左边和右边一对好朋友';
});

// ── 连线坐标（像素）──
// 两列卡片用 space-around 均匀铺满棋盘，第 i 张的中心恒在 (i + 0.5) / n 高度处，
// 因此只需要棋盘的实际宽高就能算出端点，无需读取每张卡片的位置。
const boardSize = ref({ w: 0, h: 0 });
let boardObserver: ResizeObserver | null = null;

const lines = computed(() => {
  const out: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    len: number;
    wrong?: boolean;
  }> = [];
  const li = leftItems.value.findIndex(
    (it) => matchedIds.value.has(it.id) || (wrongPair.value && wrongPair.value.left === it.id)
  );
  if (li === -1) return out;
  const rightIdx = rightItems.value.findIndex(
    (it) =>
      it.id ===
      (wrongPair.value ? selectedPairRightId.value : li >= 0 ? leftItems.value[li]?.id : '')
  );
  const n = Math.max(leftItems.value.length, rightItems.value.length);
  const { w, h } = boardSize.value;
  if (!n || !w || !h) return out;
  // 左列占 40% 宽、右列从 60% 开始；各向外让 6px 让线头探进卡片边缘
  const x1 = w * 0.4 - 6;
  const y1 = ((li + 0.5) / n) * h;
  const x2 = w * 0.6 + 6;
  const y2 = ((Math.max(rightIdx, 0) + 0.5) / n) * h;
  out.push({ x1, y1, x2, y2, len: Math.hypot(x2 - x1, y2 - y1), wrong: !!wrongPair.value });
  return out;
});

// 棋盘尺寸随视口变化（横竖屏切换/窗口缩放），连线坐标跟着重算
onMounted(() => {
  const board = boardRef.value;
  if (!board || typeof ResizeObserver === 'undefined') return;
  boardObserver = new ResizeObserver((entries) => {
    const rect = entries[0]?.contentRect;
    if (rect) boardSize.value = { w: rect.width, h: rect.height };
  });
  boardObserver.observe(board);
});

onUnmounted(() => {
  boardObserver?.disconnect();
  boardObserver = null;
});
const selectedPairRightId = ref('');

const itemClass = (item: Item, side: 'left' | 'right') => ({
  selected: selected.value?.side === side && selected.value.item.id === item.id,
  matched: matchedIds.value.has(item.id),
  wrong:
    !!wrongPair.value &&
    ((side === 'left' && wrongPair.value.left === item.id) ||
      (side === 'right' && wrongPair.value.right === item.id)),
});

// ── 交互 ──
const tapItem = (item: Item, side: 'left' | 'right', e?: Event) => {
  if (gameEnded || paused.value) return;
  if (matchedIds.value.has(item.id)) return;
  sounds.play('click');
  const el = e?.currentTarget as HTMLElement | null;

  if (side === 'left') {
    selected.value = { item, side };
    haptic('light');
    if (el) pop(el, 1.06);
    return;
  }
  if (!selected.value) return;

  if (selected.value.item.id === item.id) {
    // 配对成功
    matchedIds.value.add(item.id);
    selectedPairRightId.value = item.id;
    selected.value = null;
    sounds.play('match');
    haptic('success');
    // 在右侧卡片上方飘出「配对成功！」
    if (el && boardRef.value) {
      pop(el, 1.12);
      const r = el.getBoundingClientRect();
      const br = boardRef.value.getBoundingClientRect();
      floatText(boardRef.value, r.left - br.left + r.width / 2, r.top - br.top, '配对成功！', {
        color: '#27ae60',
        size: 20,
      });
    }
    if (matchedIds.value.size >= levelConfig.value.pairs) {
      endGame(true);
    }
  } else {
    // 配对失败：闪红
    wrongPair.value = { left: selected.value.item.id, right: item.id };
    selectedPairRightId.value = item.id;
    sounds.play('fail');
    haptic('warning');
    setTimeout(() => {
      wrongPair.value = null;
      selected.value = null;
    }, 500);
  }
};

// ── 计时 ──
const tick = () => {
  if (paused.value || gameEnded) return;
  timeLeft.value -= 1;
  if (timeLeft.value <= 0) {
    timeLeft.value = 0;
    endGame(false);
  }
};

// ── 生命周期流程 ──
const initGame = () => {
  gameEnded = false;
  showResult.value = false;
  gameWon.value = false;
  stars.value = 0;
  timeLeft.value = levelConfig.value.timeLimit;
  buildRound(currentLevel.value, levelConfig.value.pairs);
  sounds.play('click');
  playVoice('match_intro', '把左边和右边一对好朋友连起来吧！');
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(tick, 1000);
  nextTick(() => renderFonts());
};

const renderFonts = () => void 0;

const endGame = (won: boolean) => {
  if (gameEnded) return;
  gameEnded = true;
  gameWon.value = won;
  if (tickTimer) clearInterval(tickTimer);
  if (won) {
    sounds.play('match');
    const ratio = timeLeft.value / levelConfig.value.timeLimit;
    stars.value = ratio >= 0.5 ? 3 : ratio >= 0.25 ? 2 : 1;
    // 胜局计入场次与胜场（保存进度）；失败局由 else 分支记一局游玩
    saveGameProgress({ level: currentLevel.value + 1, score: timeLeft.value, stars: stars.value });
  } else {
    sounds.play('fail');
    recordPlay();
  }
  showResult.value = true;
};

const restartGame = () => initGame();

const nextLevel = async () => {
  currentLevel.value += 1;
  sounds.play('levelUp');
  await applyLevelConfig(currentLevel.value);
  initGame();
};

const applyLevelConfig = async (level: number) => {
  const base = defaultLevelConfig('match', level);
  levelConfig.value = { ...base };
  // 每日挑战规则（普通游玩时返回 null，行为完全不变）
  const daily = getActiveDailyRule('match');
  if (daily) {
    levelConfig.value = { ...levelConfig.value, ...daily.config };
  }
  const override = await getLevelOverride('match', level);
  if (override && currentLevel.value === level) {
    levelConfig.value = { ...levelConfig.value, ...override };
  }
};

// ── 暂停（手动 + 护眼） ──
const pauseGame = () => (paused.value = true);
const resumeGame = () => (paused.value = false);

// ─── 开场「准备-开始」门 ────────────────
// 挂载后只加载进度与关卡配置，生成题目与倒计时延后到点「开始」
const started = ref(false);
let startRequested = false;

const tryBegin = () => {
  if (started.value || !startRequested) return;
  started.value = true;
  initGame();
};

const beginPlay = () => {
  startRequested = true;
  tryBegin();
};

const handlePause = () => {
  if (!started.value) return;
  paused.value = true;
};

const handleResume = () => {
  if (!started.value) return;
  paused.value = false;
};

useGameLifecycle({ onPause: handlePause, onResume: handleResume });

const openLevelSelect = () => {
  // 每日挑战固定在第 1 关，跳关会破坏「人人同一局」
  if (getActiveDailyRule('match')) return;
  if (!gameEnded) paused.value = true;
  showLevelSelect.value = true;
};

const chooseLevel = async (level: number) => {
  showLevelSelect.value = false;
  paused.value = false;
  currentLevel.value = level;
  await applyLevelConfig(level);
  initGame();
};

const quitGame = () => {
  router.back();
};

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const dailyRule = getActiveDailyRule('match');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '全部连对啦！';

onMounted(async () => {
  sounds.init();

  // 续关：从上次通关的关卡继续；每日挑战固定在第 1 关
  const startLevel = await loadStartLevel();
  currentLevel.value = getActiveDailyRule('match') ? 1 : startLevel;
  await applyLevelConfig(currentLevel.value);
  tryBegin();
});

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer);
});
</script>

<style scoped>
.match-game {
  min-height: 100vh;
  background: linear-gradient(180deg, #fdeff4 0%, #e8ecf1 100%);
  padding: 16px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.status-bar {
  text-align: center;
  margin: 12px 0 8px;
}

.status-text {
  background: rgba(255, 255, 255, 0.85);
  border-radius: 999px;
  padding: 8px 20px;
  font-size: 15px;
  font-weight: 600;
  color: #555;
  display: inline-block;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
}

/* 棋盘吃满「顶栏 ~ 提示语」之间的全部高度，左右两列在其中均匀铺开 */
.match-board {
  position: relative;
  display: flex;
  justify-content: space-between;
  width: 100%;
  max-width: 480px;
  margin: 0 auto;
  flex: 1;
  min-height: 0;
}

.lines-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1;
}

.match-line {
  stroke: #27ae60;
  stroke-width: 5;
  stroke-linecap: round;
  stroke-dasharray: var(--len);
  filter: drop-shadow(0 1px 0 rgba(255, 255, 255, 0.8));
  animation: lineDraw 0.32s ease-out;
}

/* 连线从左「画」到右，而不是瞬间出现（虚线长度 = 线的实际长度） */
@keyframes lineDraw {
  from {
    stroke-dashoffset: var(--len);
  }
  to {
    stroke-dashoffset: 0;
  }
}

.match-line.wrong {
  stroke: #e74c3c;
}

/* space-around：每张卡片居中在各自的 1/n 等高槽位里，与连线坐标（槽位中心）严格对齐 */
.item-col {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  align-items: stretch;
  width: 40%;
  z-index: 2;
}

.col-gap {
  width: 20%;
}

.match-item {
  border: 2px solid #e3e8ef;
  background: #fff;
  border-radius: 18px;
  padding: 10px 8px;
  min-height: clamp(64px, 12vh, 112px);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background-color 0.12s ease,
    box-shadow 0.12s ease;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.match-item:active {
  transform: scale(0.96);
}

.match-item.selected {
  border-color: #667eea;
  background: #eef1fd;
  transform: scale(1.03);
  box-shadow: 0 6px 18px rgba(102, 126, 234, 0.35);
}

.match-item.matched {
  border-color: #27ae60;
  background: #e9f7ef;
  opacity: 0.75;
}

.match-item.wrong {
  border-color: #e74c3c;
  background: #fdecea;
  animation: shake 0.4s;
}

@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-5px);
  }
  75% {
    transform: translateX(5px);
  }
}

.item-emoji {
  font-size: clamp(46px, 14vw, 66px);
  line-height: 1.1;
}

.item-text {
  font-size: clamp(22px, 6.5vw, 32px);
  font-weight: 800;
  color: #333;
}

.emoji-count {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-content: center;
  font-size: clamp(28px, 8.4vw, 42px);
  line-height: 1.1;
  max-width: 100%;
  gap: 2px;
}

.tip-text {
  text-align: center;
  font-size: 12px;
  color: #a4adb8;
  margin-top: 10px;
  padding-bottom: 8px;
}
</style>
