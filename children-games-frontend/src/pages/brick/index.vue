<template>
  <div class="brick-game">
    <!-- 游戏头部 -->
    <GameHeader
      :items="headerItems"
      :muted="sounds.isMuted.value"
      header-class="brick-header"
      :level-selectable="!isDaily"
      @toggle-sound="sounds.toggleSound"
      @go-back="router.back()"
      @select-level="openLevelSelect"
    />

    <!-- 连击徽章：连打 3 块以上才出现 -->
    <ComboBadge :count="combo.count.value" />

    <!-- 游戏画布：鼠标/触摸移动球拍 -->
    <canvas
      id="brickCanvas"
      ref="canvasRef"
      class="game-canvas"
      @mousemove="movePaddle"
      @touchmove="movePaddleTouch"
    />

    <!-- 开场「准备-开始」门：点开始才砌砖并发球 -->
    <GameStartGate
      game="brick"
      :show="!started"
      icon="🧱"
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
      :title="gameWon ? winTitle : '球掉啦，再来一次！'"
      :info="`得分: ${score}`"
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
import { useCombo } from '@/composables/useCombo';
import { createFrameThrottle } from '@/utils/frameThrottle';
import GameHeader from '@/components/GameHeader.vue';
import ComboBadge from '@/components/ComboBadge.vue';
import ResultModal from '@/components/ResultModal.vue';
import GameStartGate from '@/components/GameStartGate.vue';
import LevelSelectModal from '@/components/LevelSelectModal.vue';
import PauseMenu from '@/components/PauseMenu.vue';
import { shake } from '@/utils/fx';
import { haptic } from '@/utils/haptics';

const router = useRouter();
const sounds = useGameSounds();

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  points: number;
  alive: boolean;
}

const currentLevel = ref(1);
const score = ref(0);
const lives = ref(3);
const showResult = ref(false);
const gameWon = ref(false);
const stars = ref(0);
const showLevelSelect = ref(false);
const paused = ref(false);
let levelSelectPaused = false;

const canvasRef = ref<HTMLCanvasElement | null>(null);
const gameCanvas = useGameCanvas();
const canvasWidth = gameCanvas.canvasWidth;
const canvasHeight = gameCanvas.canvasHeight;
const { loadStartLevel, saveProgress: saveGameProgress, recordPlay } = useGameProgress('brick');
const assist = useAdaptiveAssist('brick');
let ctx: CanvasRenderingContext2D | null = null;
let animationId: number | null = null;
let gameEnded = false;
let lastFrameTime = Date.now();
// 高刷屏（120/144Hz）压到 60fps：logic 已 dt 化，跳帧不改变球速
const frameThrottle = createFrameThrottle(60);
// 连击：一次发球内连续打掉砖块；球回到拍上即重新计数（纯表现，不加分）
const combo = useCombo({ windowMs: 4000 });

// 渲染资源缓存：渐变对象每帧重建是纯浪费（砖块最多 40 块/帧）
const brickGradients = new Map<string, CanvasGradient>();
let bgGradient: CanvasGradient | null = null;
let bgGradientH = 0;
let paddleGradient: CanvasGradient | null = null;

// 球体辉光预渲染一次：shadowBlur 是 Canvas2D 最贵的属性之一，改成贴图后每帧只是 drawImage
const BALL_GLOW_SIZE = 72;
let ballGlow: HTMLCanvasElement | null = null;
const getBallGlow = (): HTMLCanvasElement | null => {
  if (ballGlow) return ballGlow;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = BALL_GLOW_SIZE;
  canvas.height = BALL_GLOW_SIZE;
  const g2 = canvas.getContext('2d');
  if (!g2) return null;
  const r = BALL_GLOW_SIZE / 2;
  const grad = g2.createRadialGradient(r, r, r * 0.25, r, r, r);
  grad.addColorStop(0, 'rgba(160, 220, 255, 0.95)');
  grad.addColorStop(0.45, 'rgba(160, 220, 255, 0.45)');
  grad.addColorStop(1, 'rgba(160, 220, 255, 0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, BALL_GLOW_SIZE, BALL_GLOW_SIZE);
  ballGlow = canvas;
  return canvas;
};

// 砖块配色（按行循环，彩虹排布）
const BRICK_COLORS = [
  '#FF6B6B',
  '#FFD93D',
  '#6BCB77',
  '#4D96FF',
  '#a18cd1',
  '#ff9966',
  '#4ECDC4',
  '#e84393',
];
const BRICK_H = 22;

let bricks: Brick[] = [];
let particles: Array<{
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  vx: number;
  vy: number;
}> = [];

const paddleHeight = 12;
let paddleX = 140;
let paddleWidth = 110;
let paddleY = 0;

let ballX = 200;
let ballY = 300;
let ballVX = 2.2;
let ballVY = -3;
// 球比原来略大（7→9），小朋友更容易看清和接住
const BALL_R = 9;
// 球的拖尾（最近若干帧位置）
let trail: Array<{ x: number; y: number }> = [];
// 背景星空：按画布尺寸惰性生成一次（starField，避免与本关星级 stars 重名）
let starField: Array<{ x: number; y: number; r: number; a: number }> = [];
let starFieldW = 0;
let starFieldH = 0;

/** 颜色明暗调整：amt > 0 提亮（向白靠），amt < 0 压暗 */
const shade = (hex: string, amt: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number): number =>
    Math.max(0, Math.min(255, Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

const buildStars = (): void => {
  const W = canvasWidth.value;
  const H = canvasHeight.value;
  starFieldW = W;
  starFieldH = H;
  starField = Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 0.6 + Math.random() * 1.4,
    a: 0.2 + Math.random() * 0.5,
  }));
};

const levelConfig = ref<Record<string, any>>({
  rows: 3,
  ballSpeed: 170,
  paddleWidth: 110,
  lives: 3,
});

const headerItems = computed(() => [
  { label: '关卡', value: currentLevel.value },
  { label: '分数', value: score.value },
  { label: '生命', value: '❤️'.repeat(Math.max(lives.value, 0)) },
  { label: '砖块', value: bricks.filter((b) => b.alive).length },
]);

const resetBall = () => {
  ballX = canvasWidth.value / 2;
  ballY = canvasHeight.value - 60;
  // 每次发球给一点随机横向角度，避免死循环轨迹
  const speed = levelConfig.value.ballSpeed / 60;
  const angle = (-60 - Math.random() * 40) * (Math.PI / 180);
  ballVX = Math.cos(angle) * speed * (Math.random() < 0.5 ? -1 : 1);
  ballVY = Math.sin(angle) * speed;
  trail = []; // 重新发球不拖出上一球的残影
  paddleX = canvasWidth.value / 2 - paddleWidth / 2;
};

const buildBricks = () => {
  bricks = [];
  const rows = levelConfig.value.rows ?? 3;
  const cols = 6;
  const gap = 6;
  const marginX = 14;
  const top = 70;
  const w = (canvasWidth.value - marginX * 2 - gap * (cols - 1)) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      bricks.push({
        x: marginX + c * (w + gap),
        y: top + r * (BRICK_H + gap),
        w,
        h: BRICK_H,
        color: BRICK_COLORS[r % BRICK_COLORS.length],
        // 越靠上的行分值越高
        points: (rows - r) * 10,
        alive: true,
      });
    }
  }
};

const initGame = async () => {
  score.value = 0;
  combo.reset();
  lives.value = levelConfig.value.lives ?? 3;
  paddleWidth = levelConfig.value.paddleWidth ?? 110;
  particles = [];
  bricks = [];
  showResult.value = false;
  gameWon.value = false;
  stars.value = 0;
  gameEnded = false;

  await gameCanvas.whenReady();
  ctx = gameCanvas.getCtx();
  paddleY = canvasHeight.value - 34;
  buildBricks();
  resetBall();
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
// 挂载后只加载进度与关卡配置，砌砖与球循环延后到点「开始」
const started = ref(false);
let startRequested = false;

const tryBegin = () => {
  if (started.value || !startRequested) return;
  started.value = true;
  void initGame().then(() => playVoice('brick_intro', '移动球拍接住小球，把砖块全部打掉吧'));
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
const dailyRule = getActiveDailyRule('brick');
const isDaily = !!dailyRule;
const dailyGoal = dailyRule ? `🎯 每日挑战：${dailyRule.title}` : '';
const winTitle = isDaily ? '挑战完成！' : '砖块全清！';

const spawnParticles = (x: number, y: number, color: string) => {
  for (let i = 0; i < 6; i += 1) {
    if (particles.length < 30) {
      particles.push({
        x,
        y,
        radius: 2 + Math.random() * 4,
        alpha: 1,
        color,
        vx: (Math.random() - 0.5) * 3,
        vy: -(1 + Math.random() * 2.5),
      });
    }
  }
};

const gameLoop = () => {
  // 终局/暂停后：当前帧里调用的 pauseLoop 取消的是已执行的旧 rAF id，
  // 必须在这里拦住，否则本函数末尾又会排下一帧，球掉落会持续扣命成负数
  if (gameEnded || paused.value) {
    animationId = null;
    return;
  }
  const now = Date.now();
  // 高刷屏压到 60fps：下面是 dt 步进，跳帧不影响球速
  if (!frameThrottle(now)) {
    animationId = requestAnimationFrame(gameLoop);
    return;
  }
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  update(dt);
  render();
  animationId = requestAnimationFrame(gameLoop);
};

const update = (dt: number) => {
  if (gameEnded || paused.value) return;
  // 球运动
  ballX += ballVX * dt * 60;
  ballY += ballVY * dt * 60;
  trail.push({ x: ballX, y: ballY });
  if (trail.length > 8) trail.shift();

  // 墙壁反弹
  if (ballX < BALL_R) {
    ballX = BALL_R;
    ballVX = Math.abs(ballVX);
  }
  if (ballX > canvasWidth.value - BALL_R) {
    ballX = canvasWidth.value - BALL_R;
    ballVX = -Math.abs(ballVX);
  }
  if (ballY < BALL_R) {
    ballY = BALL_R;
    ballVY = Math.abs(ballVY);
  }

  // 球拍反弹（命中位置影响横向角度，有"打弧线"的手感）
  if (
    ballVY > 0 &&
    ballY + BALL_R >= paddleY &&
    ballY - BALL_R <= paddleY + paddleHeight &&
    ballX >= paddleX - BALL_R &&
    ballX <= paddleX + paddleWidth + BALL_R
  ) {
    ballY = paddleY - BALL_R;
    const hit = (ballX - (paddleX + paddleWidth / 2)) / (paddleWidth / 2); // -1~1
    const speed = Math.max(Math.sqrt(ballVX * ballVX + ballVY * ballVY), 3);
    const angle = hit * 1.05; // 最大约 60°
    ballVX = Math.sin(angle) * speed;
    ballVY = -Math.abs(Math.cos(angle) * speed);
    // 球回到拍上 = 这一轮连击结束
    combo.reset();
    sounds.play('click');
    haptic('light');
  }

  // 砖块碰撞（AABB，命中即反弹并消砖）
  for (const b of bricks) {
    if (!b.alive) continue;
    if (
      ballX + BALL_R >= b.x &&
      ballX - BALL_R <= b.x + b.w &&
      ballY + BALL_R >= b.y &&
      ballY - BALL_R <= b.y + b.h
    ) {
      b.alive = false;
      score.value += b.points;
      combo.hit();
      spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color);
      sounds.play('collect');
      haptic('medium');
      // 按穿透深度选择反弹轴（简单可靠）
      const overlapX = Math.min(ballX + BALL_R - b.x, b.x + b.w - (ballX - BALL_R));
      const overlapY = Math.min(ballY + BALL_R - b.y, b.y + b.h - (ballY - BALL_R));
      if (overlapX < overlapY) ballVX = -ballVX;
      else ballVY = -ballVY;
      break; // 一帧只碰一块
    }
  }

  // 全清 → 通关
  if (bricks.every((b) => !b.alive)) {
    endGame(true);
    return;
  }

  // 掉球 → 扣生命
  if (ballY > canvasHeight.value + 20) {
    lives.value -= 1;
    sounds.play('fail');
    haptic('error');
    shake(canvasRef.value, 'strong');
    trail = [];
    if (lives.value <= 0) {
      endGame(false);
      return;
    }
    resetBall();
  }

  // 粒子
  particles = particles.filter((p) => p.alpha > 0.05);
  for (const p of particles) {
    p.x += p.vx * dt * 60;
    p.y += p.vy * dt * 60;
    p.vy += 0.08 * dt * 60;
    p.alpha -= 0.03 * dt * 60;
  }
};

const render = () => {
  if (!ctx) return;
  const c = ctx;
  const W = canvasWidth.value;
  const H = canvasHeight.value;

  c.clearRect(0, 0, W, H);

  // 背景：深夜蓝渐变 + 会闪烁的星空（渐变只在高度变化时重建）
  if (!bgGradient || bgGradientH !== H) {
    bgGradient = c.createLinearGradient(0, 0, 0, H);
    bgGradient.addColorStop(0, '#161d33');
    bgGradient.addColorStop(1, '#0c101c');
    bgGradientH = H;
  }
  c.fillStyle = bgGradient;
  c.fillRect(0, 0, W, H);
  if (starField.length === 0 || starFieldW !== W || starFieldH !== H) buildStars();
  const twinkle = performance.now() / 1000;
  c.fillStyle = '#ffffff';
  for (const s of starField) {
    c.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(twinkle * 1.5 + s.x));
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  // 砖块：糖果质感（竖向渐变 + 顶部高光条 + 大圆角）
  // 渐变按颜色缓存（同一关只有几种颜色），靠 translate 复用，避免每块砖每帧新建
  for (const b of bricks) {
    if (!b.alive) continue;
    let g = brickGradients.get(b.color);
    if (!g) {
      g = c.createLinearGradient(0, 0, 0, BRICK_H);
      g.addColorStop(0, shade(b.color, 0.38));
      g.addColorStop(0.45, b.color);
      g.addColorStop(1, shade(b.color, -0.28));
      brickGradients.set(b.color, g);
    }
    c.save();
    c.translate(b.x, b.y);
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(0, 0, b.w, b.h, 7);
    c.fill();
    c.fillStyle = 'rgba(255, 255, 255, 0.38)';
    c.beginPath();
    c.roundRect(3, 3, b.w - 6, 4, 2);
    c.fill();
    c.restore();
  }

  // 球拍：白→浅蓝渐变 + 冷色辉光（渐变缓存，靠 translate 复用）
  if (!paddleGradient) {
    paddleGradient = c.createLinearGradient(0, 0, 0, paddleHeight);
    paddleGradient.addColorStop(0, '#ffffff');
    paddleGradient.addColorStop(1, '#bfe3ff');
  }
  c.shadowColor = 'rgba(120, 190, 255, 0.85)';
  c.shadowBlur = 14;
  c.fillStyle = paddleGradient;
  c.save();
  c.translate(paddleX, paddleY);
  c.beginPath();
  c.roundRect(0, 0, paddleWidth, paddleHeight, 7);
  c.fill();
  c.restore();
  c.shadowBlur = 0;

  // 球：拖尾（越早越淡越小）+ 发光球体
  trail.forEach((p, i) => {
    const k = (i + 1) / trail.length;
    c.globalAlpha = k * 0.3;
    c.fillStyle = '#9fd8ff';
    c.beginPath();
    c.arc(p.x, p.y, BALL_R * k * 0.9, 0, Math.PI * 2);
    c.fill();
  });
  c.globalAlpha = 1;
  const glow = getBallGlow();
  if (glow) {
    const glowSize = BALL_R * 7;
    c.drawImage(glow, ballX - glowSize / 2, ballY - glowSize / 2, glowSize, glowSize);
  }
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(ballX, ballY, BALL_R, 0, Math.PI * 2);
  c.fill();

  // 粒子
  for (const p of particles) {
    c.globalAlpha = Math.max(p.alpha, 0);
    c.fillStyle = p.color;
    c.beginPath();
    c.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
};

const movePaddle = (e: MouseEvent) => {
  if (paused.value) return;
  const canvas = document.querySelector('#brickCanvas') as HTMLCanvasElement;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  paddleX = Math.max(0, Math.min(x - paddleWidth / 2, canvasWidth.value - paddleWidth));
};

const movePaddleTouch = (e: TouchEvent) => {
  e.preventDefault();
  if (paused.value) return;
  const canvas = document.querySelector('#brickCanvas') as HTMLCanvasElement;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = e.touches[0].clientX - rect.left;
  paddleX = Math.max(0, Math.min(x - paddleWidth / 2, canvasWidth.value - paddleWidth));
};

const endGame = (won: boolean) => {
  if (gameEnded) return;
  gameEnded = true;

  pauseLoop();

  gameWon.value = won;

  if (won) {
    sounds.play('success');
    const ratio = lives.value / (levelConfig.value.lives ?? 3);
    if (ratio >= 1 && score.value >= bricksTotalPoints() * 0.6) {
      stars.value = 3;
    } else if (ratio >= 0.66) {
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

// 全部砖块的理论总分（用于星级）
const bricksTotalPoints = (): number => {
  const rows = levelConfig.value.rows ?? 3;
  const cols = 6;
  let sum = 0;
  for (let r = 0; r < rows; r += 1) sum += (rows - r) * 10 * cols;
  return sum;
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
  const base = defaultLevelConfig('brick', level);
  levelConfig.value = {
    ...base,
    ballSpeed: Math.round(base.ballSpeed * (1 + 0.12 * a)),
    paddleWidth: Math.round(base.paddleWidth * (1 - 0.12 * a)),
    lives: Math.max(2, (base.lives ?? 3) - (a >= 2 ? 1 : 0)),
  };
  // 每日挑战规则（普通游玩时返回 null，行为完全不变）
  const daily = getActiveDailyRule('brick');
  if (daily) {
    levelConfig.value = { ...levelConfig.value, ...daily.config };
  }
  // 后台难度覆盖优先（离线/未配置时用内置公式）
  const override = await getLevelOverride('brick', level);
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
  // 画布尺寸变化后重新锚定球拍
  gameCanvas.onResize(() => {
    paddleY = gameCanvas.canvasHeight.value - 34;
    paddleX = Math.max(0, Math.min(paddleX, gameCanvas.canvasWidth.value - paddleWidth));
    buildBricks();
    resetBall();
  });

  // 续关：从上次通关的关卡继续；每日挑战固定在第 1 关
  const startLevel = await loadStartLevel();
  currentLevel.value = getActiveDailyRule('brick') ? 1 : startLevel;
  await applyLevelConfig(currentLevel.value);
  tryBegin();
});

onUnmounted(() => {
  pauseLoop();
});
</script>

<style scoped>
.brick-game {
  min-height: 100vh;
  background: #0f131b;
  position: relative;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.brick-header {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  /* 深色顶栏：按钮图标随文字色（SVG 用 currentColor） */
  color: #e6eaf2;
  background: rgba(28, 35, 48, 0.95);
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  z-index: 10;
}

:deep(.brick-header .label) {
  color: #8b95a8;
}

:deep(.brick-header .value) {
  color: #e6eaf2;
}

.game-canvas {
  width: 100%;
  height: calc(100vh - 80px);
  margin-top: 80px;
  display: block;
  touch-action: none;
}
</style>
