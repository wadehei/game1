/**
 * 通用游戏特效（纯 DOM/CSS/Canvas，零依赖）
 *
 * - floatText      飘字（+1、太棒了！、连击 x3）
 * - confettiBurst  全屏彩带（通关庆祝）
 * - shake          元素抖动（答错/受击）
 * - pop            元素弹一下（点中反馈）
 *
 * 全部为「装饰性」效果：系统开启「减少动态效果」时自动降级，
 * 任何异常都不影响游戏逻辑。
 */

const STYLE_ID = 'game-fx-keyframes';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.fx-float {
  position: absolute;
  transform: translate(-50%, -50%);
  font-weight: 900;
  white-space: nowrap;
  line-height: 1;
  pointer-events: none;
  user-select: none;
  z-index: 60;
  text-shadow:
    0 2px 0 rgba(0, 0, 0, 0.22),
    0 0 8px rgba(0, 0, 0, 0.22);
  animation-name: fxFloatUp;
  animation-timing-function: ease-out;
  animation-fill-mode: forwards;
}
.fx-float.fx-static {
  animation-name: fxFade;
  animation-timing-function: ease;
}
.fx-shake {
  animation: fxShake 0.38s ease both;
}
.fx-shake-strong {
  animation: fxShakeStrong 0.5s ease both;
}
.fx-pop {
  animation: fxPop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
@keyframes fxFloatUp {
  0% {
    opacity: 0;
    transform: translate(-50%, -50%) translateY(6px) scale(0.6);
  }
  18% {
    opacity: 1;
    transform: translate(-50%, -50%) translateY(-4px) scale(1.18);
  }
  35% {
    transform: translate(-50%, -50%) translateY(-10px) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) translateY(var(--fx-rise, -52px)) scale(0.92);
  }
}
@keyframes fxFade {
  0% { opacity: 0; }
  20% { opacity: 1; }
  80% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxShake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-6px); }
  40% { transform: translateX(6px); }
  60% { transform: translateX(-4px); }
  80% { transform: translateX(4px); }
}
@keyframes fxShakeStrong {
  0%, 100% { transform: translate(0, 0) rotate(0); }
  15% { transform: translate(-10px, -3px) rotate(-1.2deg); }
  30% { transform: translate(10px, 2px) rotate(1.2deg); }
  45% { transform: translate(-9px, -2px) rotate(-0.9deg); }
  60% { transform: translate(8px, 2px) rotate(0.9deg); }
  75% { transform: translate(-5px, 0) rotate(-0.4deg); }
}
@keyframes fxPop {
  0% { transform: scale(1); }
  38% { transform: scale(var(--fx-pop-scale, 1.16)); }
  100% { transform: scale(1); }
}`;
  document.head.appendChild(style);
}

// ─── 飘字 ──────────────────────────────────────────────

export interface FloatTextOptions {
  /** 文字颜色，默认白色（带深色描边阴影，任何底色上都看得清） */
  color?: string;
  /** 字号 px，默认 22 */
  size?: number;
  /** 持续时间 ms，默认 900 */
  duration?: number;
  /** 上浮距离 px，默认 52 */
  rise?: number;
}

/**
 * 在 container 内的 (x, y) 处生成一个上浮渐隐的文字。
 * container 需要是定位元素（relative/absolute）；若是 static 则自动按视口坐标定位。
 */
export function floatText(
  container: HTMLElement | null | undefined,
  x: number,
  y: number,
  text: string,
  options: FloatTextOptions = {}
): void {
  if (!container || !text || typeof document === 'undefined') return;
  ensureStyles();
  const { color = '#fff', size = 22, duration = 900, rise = 52 } = options;

  const el = document.createElement('div');
  el.className = `fx-float${prefersReducedMotion() ? ' fx-static' : ''}`;
  el.textContent = text;

  // 只有定位元素（relative/absolute/fixed/sticky）才能承载 absolute 飘字，其余一律退回视口坐标
  const position = getComputedStyle(container).position;
  const isStatic = !/^(relative|absolute|fixed|sticky)$/.test(position);
  if (isStatic) {
    // 未定位的容器：退回视口坐标，保证飘字出现在点击位置附近
    const rect = container.getBoundingClientRect();
    el.style.position = 'fixed';
    el.style.left = `${rect.left + x}px`;
    el.style.top = `${rect.top + y}px`;
  } else {
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }
  el.style.color = color;
  el.style.fontSize = `${size}px`;
  el.style.animationDuration = `${duration}ms`;
  el.style.setProperty('--fx-rise', `-${rise}px`);

  container.appendChild(el);
  window.setTimeout(() => el.remove(), duration + 80);
}

// ─── 抖动 / 弹一下 ──────────────────────────────────────

/** 重启 CSS 动画的小工具：移除类 → 强制回流 → 加回类 */
function replayClass(el: HTMLElement, names: string[], cls: string): void {
  el.classList.remove(...names);
  void el.offsetWidth;
  el.classList.add(cls);
  const done = () => el.classList.remove(cls);
  el.addEventListener('animationend', done, { once: true });
  // 兜底：动画被跳过（后台标签页）时也要把类清掉，避免卡在位移状态
  window.setTimeout(done, 700);
}

/** 元素抖动：light = 答错轻晃；strong = 受击重晃 */
export function shake(
  el: HTMLElement | null | undefined,
  level: 'light' | 'strong' = 'light'
): void {
  if (!el || prefersReducedMotion()) return;
  ensureStyles();
  replayClass(
    el,
    ['fx-shake', 'fx-shake-strong'],
    level === 'strong' ? 'fx-shake-strong' : 'fx-shake'
  );
}

/** 元素弹一下（squash & stretch 风格的点中反馈） */
export function pop(el: HTMLElement | null | undefined, scale = 1.16): void {
  if (!el || prefersReducedMotion()) return;
  ensureStyles();
  el.style.setProperty('--fx-pop-scale', String(scale));
  replayClass(el, ['fx-pop'], 'fx-pop');
}

// ─── 全屏彩带 ──────────────────────────────────────────

export interface ConfettiOptions {
  /** 粒子数量，默认 110 */
  count?: number;
  /** 发射位置：top = 顶边飘落；center = 屏幕中部炸开 */
  origin?: 'top' | 'center';
}

const CONFETTI_COLORS = [
  '#FFD166',
  '#EF476F',
  '#06D6A0',
  '#118AB2',
  '#FF9F1C',
  '#9B5DE5',
  '#FF6B6B',
  '#4ECDC4',
];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rot: number;
  vr: number;
  wobble: number;
  wobbleSpeed: number;
  born: number;
  ttl: number;
}

class ConfettiSystem {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private raf = 0;
  private lastTs = 0;
  private onResize = () => this.resize();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      pointerEvents: 'none',
      zIndex: '9999',
    } as Partial<CSSStyleDeclaration>);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D 不可用');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', this.onResize);
    document.body.appendChild(this.canvas);
  }

  /** 覆盖层是否仍在文档中（被外部清空 body 时视为失效） */
  isConnected(): boolean {
    return this.canvas.isConnected;
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  emit(options: ConfettiOptions): void {
    const count = options.count ?? 110;
    const center = options.origin !== 'top';
    const W = window.innerWidth;
    const H = window.innerHeight;
    const now = performance.now();
    for (let i = 0; i < count; i += 1) {
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      let x: number;
      let y: number;
      let vx: number;
      let vy: number;
      if (center) {
        // 以正上方为中心、约 137° 扇形内随机方向喷出
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const speed = 420 + Math.random() * 620;
        x = W / 2 + (Math.random() - 0.5) * 60;
        y = H * 0.38;
        vx = Math.cos(angle) * speed;
        vy = Math.sin(angle) * speed;
      } else {
        x = Math.random() * W;
        y = -12 - Math.random() * 40;
        vx = (Math.random() - 0.5) * 160;
        vy = 120 + Math.random() * 220;
      }
      this.particles.push({
        x,
        y,
        vx,
        vy,
        w: 6 + Math.random() * 5,
        h: 9 + Math.random() * 6,
        color,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 9,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 5 + Math.random() * 7,
        born: now,
        ttl: 2400 + Math.random() * 1200,
      });
    }
    if (!this.raf) {
      this.lastTs = now;
      this.raf = requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  private tick = (ts: number): void => {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;
    const H = window.innerHeight;
    const now = ts;

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.particles = this.particles.filter((p) => {
      const age = now - p.born;
      if (age > p.ttl || p.y > H + 40) return false;

      // 重力 + 空气阻力 + 左右飘摆
      p.vy += 620 * dt;
      p.vx *= 1 - 1.4 * dt;
      p.vy *= 1 - 0.6 * dt;
      p.wobble += p.wobbleSpeed * dt;
      p.x += (p.vx + Math.sin(p.wobble) * 40) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;

      // 生命末段渐隐
      const fade = Math.min(1, (p.ttl - age) / 500);
      this.ctx.globalAlpha = Math.max(0, fade);
      this.ctx.fillStyle = p.color;
      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rot);
      this.ctx.scale(1, Math.abs(Math.cos(p.wobble * 1.3)) * 0.8 + 0.2); // 纸片翻面
      this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      this.ctx.restore();
      return true;
    });
    this.ctx.globalAlpha = 1;

    if (this.particles.length === 0) {
      this.destroy();
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  private destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.particles = [];
    window.removeEventListener('resize', this.onResize);
    this.canvas.remove();
  }
}

let confetti: ConfettiSystem | null = null;

/** 全屏彩带（通关庆祝）。同一时刻只会有一个覆盖层，连续调用会并入同一批粒子。 */
export function confettiBurst(options: ConfettiOptions = {}): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  // jsdom 等无 Canvas 实现的测试环境直接跳过（getContext 返回 null）
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
  try {
    if (!confetti || !confetti.isConnected()) {
      confetti = new ConfettiSystem();
    }
    confetti.emit(options);
  } catch {
    confetti = null;
  }
}
