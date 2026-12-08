<template>
  <div class="fruit-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="fruit-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    />

    <!-- 游戏画布 -->
    <canvas
      id="fruitCanvas"
      ref="canvasRef"
      class="game-canvas"
      @mousemove="moveBasket"
      @touchmove="moveBasketTouch"
    />

    <!-- 开场「准备-开始」门：点开始才加载图片资源并启动游戏循环 -->
    <GameStartGate
      game="fruit"
      :show="!started"
      icon="🍎"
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
      :title="gameWon ? winTitle : '差一点点，再来一次！'"
      :info="`得分: ${score}`"
      :near-miss="nearMissText"
      :show-next="!isDaily"
      :auto-next="!isDaily"
      @retry="restartGame"
      @next="nextLevel"
    />

    <!-- 暂停（悬浮钮自动停靠进顶栏） -->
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
import { useGameSounds } from '@/composables/useGameSounds';
import { useGameCanvas } from '@/composables/useGameCanvas';
import { useGameProgress } from '@/composables/useGameProgress';
import { useGameLifecycle } from '@/composables/useGameLifecycle';
import { getLevelOverride } from '@/api/game';
import { speak, playVoice } from '@/utils/voice';
import { useAdaptiveAssist } from '@/composables/useAdaptiveAssist';
import { defaultLevelConfig } from '@/utils/levelDefaults';
import { getActiveDailyRule } from '@/utils/dailyChallenge';
import { createFrameThrottle } from '@/utils/frameThrottle';
import GameHeader from '@/components/GameHeader.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import { nearMissGap } from '@/utils/nearMiss';
import appleSvg from '@/static/images/games/fruit/apple.svg';
import bananaSvg from '@/static/images/games/fruit/banana.svg';
import orangeSvg from '@/static/images/games/fruit/orange.svg';
import grapeSvg from '@/static/images/games/fruit/grape.svg';
import bombSvg from '@/static/images/games/fruit/bomb.svg';
import basketSvg from '@/static/images/games/fruit/basket.svg';
import cloudSvg from '@/static/images/games/fruit/cloud.svg';
import { ImageLoader } from '@/utils/imageLoader';
import { floatText, shake } from '@/utils/fx';
import { haptic } from '@/utils/haptics';
import { soundManager } from '@/utils/sound';

const router = useRouter();
const sounds = useGameSounds();

const fruitImages = new ImageLoader();
const imagesLoaded = ref(false);

interface Fruit {
  x: number;
  y: number;
  size: number;
  speed: number;
  type: 'apple' | 'banana' | 'orange' | 'grape' | 'bomb';
  emoji: string;
  points: number;
}

interface Particle {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  speed: number;
}

const fruitTypes = [
  { type: 'apple' as const, emoji: '🍎', points: 10 },
  { type: 'banana' as const, emoji: '🍌', points: 15 },
  { type: 'orange' as const, emoji: '🍊', points: 12 },
  { type: 'grape' as const, emoji: '🍇', points: 20 },
];

const currentLevel = ref(1);
const score = ref(0);
const lives = ref(3);
const targetScore = ref(100);
const showResult = ref(false);
const gameWon = ref(false);
const stars = ref(0);
const showLevelSelect = ref(false);
const paused = ref(false);
let levelSelectPaused = false;

// 差一点：差距不大才说（差距超过目标 25% 就保持沉默，免得像打击）
const nearMissText = computed(() => nearMissGap(score.value, targetScore.value, '分'));

const canvasRef = ref<HTMLCanvasElement | null>(null);
const gameCanvas = useGameCanvas();
const canvasWidth = gameCanvas.canvasWidth;
const canvasHeight = gameCanvas.canvasHeight;
const { loadStartLevel, saveProgress: saveGameProgress, recordPlay } = useGameProgress('fruit');
const assist = useAdaptiveAssist('fruit');
let ctx: CanvasRenderingContext2D | null = null;
let animationId: number | null = null;
// 生成改在 rAF 循环内按时间判定（原 setInterval 独立于游戏循环：
// 窗口被遮挡时 rAF 停而 interval 继续，水果会在顶边无限堆积）
let lastSpawnAt = 0;
let bgGradient: CanvasGradient | null = null;
let gameEnded = false;
let lastFrameTime = Date.now();
// 高刷屏压到 60fps：下落/生成全部按时间判定，跳帧不影响节奏
const frameThrottle = createFrameThrottle(60);

let basketX = 150;
// 篮子尺寸随画布宽度自适应（手机约 100px，宽屏略大）；原来固定 70px 对小朋友太小
let basketWidth = 100;
let basketHeight = 62;
let basketY = 0;
// 连击：2.5s 内连续接住水果则累加，飘字与音阶随之升级
let combo = 0;
let lastCatchAt = 0;

let fruits: Fruit[] = [];
let particles: Particle[] = [];

const levelConfig = ref<Record<string, any>>({
  spawnRate: 1000,
  fallSpeed: 2,
  bombChance: 0.15,
  targetScore: 100,
  lives: 3,
});

const headerItems = computed(() => [
  { label: '关卡', value: currentLevel.value },
  { label: '分数', value: `${score.value}/${targetScore.value}` },
  { label: '生命', value: '❤️'.repeat(lives.value) },
]);

const initGame = async () => {
  score.value = 0;
  lives.value = levelConfig.value.lives ?? 3;
  targetScore.value = levelConfig.value.targetScore;
  fruits = [];
  lastSpawnAt = Date.now(); // 开局先等一个 spawnRate 再掉第一只（与旧 setInterval 节奏一致）
  showResult.value = false;
  gameWon.value = false;
  stars.value = 0;
  bgGradient = null;
  gameEnded = false;
  combo = 0;
  lastCatchAt = 0;

  // 加载图片资源
  if (!imagesLoaded.value) {
    await fruitImages.loadAll({
      apple: appleSvg,
      banana: bananaSvg,
      orange: orangeSvg,
      grape: grapeSvg,
      bomb: bombSvg,
      basket: basketSvg,
      cloud: cloudSvg,
    });
    imagesLoaded.value = true;
  }

  await gameCanvas.whenReady();
  ctx = gameCanvas.getCtx();

  basketWidth = Math.round(Math.max(96, Math.min(canvasWidth.value * 0.26, 150)));
  basketHeight = Math.round(basketWidth * 0.62);
  basketX = canvasWidth.value / 2 - basketWidth / 2;
  basketY = canvasHeight.value - basketHeight - 16;
  startGame();
};

const pauseLoop = () => {
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
};

const resumeLoop = () => {
  if (gameEnded || animationId !== null) return;
  gameLoop();
};

const startGame = () => resumeLoop();

const handlePause = () => {
  if (!started.value) return;
  pauseLoop();
};

const handleResume = () => {
  if (!started.value) return;
  if (!paused.value) resumeLoop();
};

useGameLifecycle({ onPause: handlePause, onResume: handleResume });

// ─── 开场「准备-开始」门 ────────────────
// 挂载后只加载进度与关卡配置，图片资源与游戏循环延后到点「开始」（掉水果从按下那刻才开始）
const started = ref(false);
let startRequested = false;

const tryBegin = () => {
  if (started.value || !startRequested) return;
  started.value = true;
  void initGame().then(() => playVoice('fruit_intro', '移动篮子，接住水果，小心炸弹哦'));
};

const beginPlay = () => {
  startRequested = true;
  tryBegin();
};

// ─── 手动暂停 ────────────────────────────────
const pauseGame = () => {
  if (gameEnded || paused.value) return;
  paused.value = true;
  pauseLoop();
};

const resumeGame = () => {
  if (gameEnded || !paused.value) return;
  paused.value = false;
  resumeLoop();
};

const quitGame = () => {
  router.back();
};

// 每日挑战：进入页面瞬间读一次（挑战局固定第 1 关 + 规则覆盖）
const dailyRule = getActiveDailyRule('fruit');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '恭喜通关！';

const spawnFruit = () => {
  const isBomb = Math.random() < levelConfig.value.bombChance;

  if (isBomb) {
    fruits.push({
      x: Math.random() * (canvasWidth.value - 40) + 20,
      y: -30,
      size: 44,
      speed: levelConfig.value.fallSpeed + Math.random() * 0.5,
      type: 'bomb',
      emoji: '💣',
      points: 0,
    });
  } else {
    const fruitType = fruitTypes[Math.floor(Math.random() * fruitTypes.length)];
    fruits.push({
      x: Math.random() * (canvasWidth.value - 40) + 20,
      y: -30,
      size: 40,
      speed: levelConfig.value.fallSpeed + Math.random() * 0.5,
      type: fruitType.type,
      emoji: fruitType.emoji,
      points: fruitType.points,
    });
  }
};

const gameLoop = () => {
  const now = Date.now();
  if (!frameThrottle(now)) {
    animationId = requestAnimationFrame(gameLoop);
    return;
  }
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  // 生成与游戏循环同生命周期：rAF 停（窗口遮挡/后台/暂停）则不生成，
  // 恢复后最多补 1 只，不再出现遮挡期水果堆积
  if (now - lastSpawnAt >= levelConfig.value.spawnRate) {
    lastSpawnAt = now;
    spawnFruit();
  }
  update(dt);
  render(dt);
  animationId = requestAnimationFrame(gameLoop);
};

const update = (dt: number) => {
  fruits = fruits.filter((fruit) => {
    fruit.y += fruit.speed * dt * 60;

    // 检查是否被篮子接住
    const basketCenterX = basketX + basketWidth / 2;
    const dx = Math.abs(fruit.x - basketCenterX);
    const dy = Math.abs(fruit.y - basketY);

    if (dx < basketWidth / 2 + fruit.size / 2 && dy < basketHeight / 2) {
      if (fruit.type === 'bomb') {
        sounds.play('explosion');
        haptic('error');
        shake(canvasRef.value, 'strong');
        combo = 0;
        lives.value--;
        if (lives.value <= 0) {
          endGame(false);
        }
      } else {
        sounds.play('collect');
        haptic('medium');
        score.value += fruit.points;
        // 连击飘字：+分值，连击 3 次以上额外标出连击数并升调
        const now = Date.now();
        combo = now - lastCatchAt < 2500 ? combo + 1 : 1;
        lastCatchAt = now;
        if (combo >= 3) soundManager.playCombo(combo);
        const canvas = canvasRef.value;
        if (canvas) {
          floatText(
            canvas,
            fruit.x,
            fruit.y - 10,
            combo >= 3 ? `连击 x${combo}  +${fruit.points}` : `+${fruit.points}`,
            {
              color: combo >= 3 ? '#ffd166' : '#ffffff',
              size: combo >= 3 ? 26 : 22,
            }
          );
        }
        // 接住水果时的粒子效果
        for (let i = 0; i < 10; i++) {
          if (particles.length < 40) {
            particles.push({
              x: fruit.x,
              y: fruit.y,
              radius: 3 + Math.random() * 5,
              alpha: 1,
              color: ['#FFD700', '#FF6B6B', '#4ECDC4'][Math.floor(Math.random() * 3)],
              speed: 1 + Math.random() * 2,
            });
          }
        }
        if (score.value >= targetScore.value) {
          endGame(true);
        }
      }
      return false;
    }

    // 水果掉出屏幕（只有水果扣分，炸弹不扣）
    if (fruit.y > canvasHeight.value + 30) {
      if (fruit.type !== 'bomb') {
        // 错过水果不扣分，但也不加分
      }
      return false;
    }

    return true;
  });
};

const render = (dt: number) => {
  if (!ctx) return;
  const c = ctx;

  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value);

  // 绘制背景渐变（按当前画布尺寸惰性缓存）
  if (!bgGradient) {
    bgGradient = ctx.createLinearGradient(0, 0, 0, canvasHeight.value);
    bgGradient.addColorStop(0, '#87CEEB');
    bgGradient.addColorStop(1, '#E0F7FA');
  }
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value);

  // 草坡 + 云朵装饰：云按画布宽度分布并缓慢飘动，不再是挤在左侧的三朵静云
  drawHills();
  const W = canvasWidth.value;
  const t = performance.now() / 1000;
  drawCloud(W * 0.14 + Math.sin(t * 0.25) * 14, 70, 30);
  drawCloud(W * 0.52 + Math.sin(t * 0.18 + 1.3) * 18, 125, 25);
  drawCloud(W * 0.84 + Math.sin(t * 0.22 + 2.6) * 12, 85, 20);

  // 绘制水果和炸弹
  fruits.forEach((fruit) => {
    const img = fruitImages.get(fruit.type);
    if (img) {
      const s = fruit.size * 2;
      c.drawImage(img, fruit.x - s / 2, fruit.y - s / 2, s, s);
    } else {
      // emoji fallback
      c.font = `${fruit.size}px Arial`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(fruit.emoji, fruit.x, fruit.y);
    }
  });

  // 绘制篮子
  drawBasket();

  // 绘制并更新粒子
  if (particles.length > 0) {
    particles = particles.filter((p) => {
      p.radius += p.speed * dt * 60;
      p.alpha -= 0.03 * dt * 60;
      if (p.alpha <= 0) return false;
      ctx!.beginPath();
      ctx!.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx!.fillStyle = p.color;
      ctx!.globalAlpha = p.alpha;
      ctx!.fill();
      ctx!.globalAlpha = 1;
      return true;
    });
  }
};

/** 底部草坡：三层由浅到深的绿色弧形，给画面一个「地面」 */
const drawHills = () => {
  if (!ctx) return;
  const W = canvasWidth.value;
  const H = canvasHeight.value;
  ctx.fillStyle = 'rgba(150, 208, 128, 0.55)';
  ctx.beginPath();
  ctx.ellipse(W * 0.2, H + 34, W * 0.58, 120, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(118, 190, 104, 0.65)';
  ctx.beginPath();
  ctx.ellipse(W * 0.82, H + 44, W * 0.62, 150, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(92, 166, 84, 0.8)';
  ctx.fillRect(0, H - 12, W, 12);
};

const drawCloud = (x: number, y: number, size: number) => {
  if (!ctx) return;
  const img = fruitImages.get('cloud');
  if (img) {
    ctx.drawImage(img, x - size, y - size * 0.5, size * 2.5, size * 1.2);
  } else {
    // fallback: 原来的云朵绘制
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.arc(x + size, y - size * 0.3, size * 0.8, 0, Math.PI * 2);
    ctx.arc(x + size * 1.5, y, size * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
};

const drawBasket = () => {
  if (!ctx) return;
  const img = fruitImages.get('basket');
  if (img) {
    ctx.drawImage(img, basketX, basketY, basketWidth, basketHeight);
  } else {
    // fallback: 原来的篮子绘制
    const x = basketX;
    const y = basketY;

    // 篮子主体
    ctx.fillStyle = '#8B4513';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + basketWidth, y);
    ctx.lineTo(x + basketWidth - 8, y + basketHeight);
    ctx.lineTo(x + 8, y + basketHeight);
    ctx.closePath();
    ctx.fill();

    // 篮子边缘
    ctx.strokeStyle = '#654321';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 5, y);
    ctx.lineTo(x + basketWidth + 5, y);
    ctx.stroke();

    // 篮子纹理
    ctx.strokeStyle = '#A0522D';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 8 + i * 2, y + i * 10);
      ctx.lineTo(x + basketWidth - 8 - i * 2, y + i * 10);
      ctx.stroke();
    }
  }
};

const moveBasket = (e: MouseEvent) => {
  if (paused.value) return;
  const canvas = document.querySelector('#fruitCanvas') as HTMLCanvasElement;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  basketX = Math.max(0, Math.min(x - basketWidth / 2, canvasWidth.value - basketWidth));
};

const moveBasketTouch = (e: TouchEvent) => {
  e.preventDefault();
  if (paused.value) return;
  const canvas = document.querySelector('#fruitCanvas') as HTMLCanvasElement;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.touches[0].clientX - rect.left;
  basketX = Math.max(0, Math.min(x - basketWidth / 2, canvasWidth.value - basketWidth));
};

const endGame = (won: boolean) => {
  if (gameEnded) return;
  gameEnded = true;

  pauseLoop();

  gameWon.value = won;

  if (won) {
    sounds.play('success');
    const ratio = score.value / targetScore.value;
    if (ratio >= 1.5 && lives.value === 3) {
      stars.value = 3;
    } else if (ratio >= 1.2 && lives.value >= 2) {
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
  saveGameProgress({ level: currentLevel.value, score: score.value, stars: stars.value });
};

const restartGame = () => {
  initGame();
};

// ─── 选关 ────────────────────────────────
const openLevelSelect = () => {
  // 每日挑战固定在第 1 关，跳关会让「人人同一局」的公平性失效
  if (isDaily) return;
  if (!gameEnded) {
    levelSelectPaused = true;
    pauseLoop();
  }
  showLevelSelect.value = true;
};

const closeLevelSelect = () => {
  showLevelSelect.value = false;
  if (levelSelectPaused) {
    levelSelectPaused = false;
    resumeLoop();
  }
};

const chooseLevel = async (level: number) => {
  levelSelectPaused = false;
  showLevelSelect.value = false;
  currentLevel.value = level;
  await applyLevelConfig(level);
  initGame();
};

const applyLevelConfig = async (level: number) => {
  const a = assist.level();
  const base = defaultLevelConfig('fruit', level);
  levelConfig.value = {
    ...base,
    spawnRate: Math.round(base.spawnRate * (1 + 0.15 * a)),
    targetScore: Math.round(base.targetScore * (1 - 0.2 * a)),
  };
  // 每日挑战规则（普通游玩时返回 null，行为完全不变）
  const daily = getActiveDailyRule('fruit');
  if (daily) {
    levelConfig.value = { ...levelConfig.value, ...daily.config };
  }
  // 后台难度覆盖优先（离线/未配置时用内置公式）
  const override = await getLevelOverride('fruit', level);
  if (override && currentLevel.value === level) {
    levelConfig.value = { ...levelConfig.value, ...override };
  }
};

const nextLevel = async () => {
  currentLevel.value++;
  sounds.play('levelUp');
  await applyLevelConfig(currentLevel.value);
  initGame();
};

onMounted(async () => {
  sounds.init();
  gameCanvas.bind(canvasRef.value);
  // 画布尺寸变化后重建背景渐变、重新锚定篮子
  gameCanvas.onResize(() => {
    bgGradient = null;
    basketY = gameCanvas.canvasHeight.value - basketHeight - 20;
    basketX = Math.max(0, Math.min(basketX, gameCanvas.canvasWidth.value - basketWidth));
  });

  // 续关：从上次通关的关卡继续；每日挑战固定在第 1 关
  const startLevel = await loadStartLevel();
  currentLevel.value = getActiveDailyRule('fruit') ? 1 : startLevel;
  await applyLevelConfig(currentLevel.value);
  tryBegin();
});

onUnmounted(() => {
  pauseLoop();
});
</script>

<style scoped>
.fruit-game {
  min-height: 100vh;
  background: linear-gradient(180deg, #87ceeb 0%, #e0f7fa 100%);
  position: relative;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.fruit-header {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  z-index: 10;
}

:deep(.fruit-header .label) {
  color: #666;
}

:deep(.fruit-header .value) {
  color: #333;
}

.game-canvas {
  width: 100%;
  height: calc(100vh - 80px);
  margin-top: 80px;
  display: block;
  touch-action: none;
}
</style>
