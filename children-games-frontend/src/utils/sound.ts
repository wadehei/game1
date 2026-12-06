/**
 * SoundManager — Web Audio API 合成音效系统
 * 为儿童游戏生成合成音效，无需外部音频文件
 */
import { storage } from '@/utils/storage';

interface ToneOptions {
  /** 波形，默认 sine */
  type?: OscillatorType;
  /** 峰值增益，默认 0.25 */
  gain?: number;
  /** 起音时间（秒），默认 0.02 */
  attack?: number;
  /** 结束频率（设置则做滑音） */
  glideTo?: number;
  /** 相对当前时间的起始偏移（秒） */
  at?: number;
}

interface NoiseOptions {
  /** 滤波类型，默认 bandpass */
  filter?: BiquadFilterType;
  /** 滤波起始频率 */
  from?: number;
  /** 滤波结束频率（设置则扫频） */
  to?: number;
  /** 峰值增益，默认 0.2 */
  gain?: number;
  /** 相对当前时间的起始偏移（秒） */
  at?: number;
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private masterGain: GainNode | null = null;

  /** 初始化 AudioContext（必须在用户交互后调用） */
  init(): void {
    if (this.ctx) {
      this.resume();
      return;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio API 不可用');
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volumeFromStorage();
      this.masterGain.connect(this.ctx.destination);
      // 移动端浏览器要求首次用户手势后才能出声
      const unlock = () => this.resume();
      document.addEventListener('pointerdown', unlock, { once: true });
      document.addEventListener('touchstart', unlock, { once: true });
      document.addEventListener('keydown', unlock, { once: true });
    } catch {
      console.warn('Web Audio API 不可用');
    }
  }

  /** 恢复被浏览器暂停的音频上下文 */
  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * 所有音效的统一出口（主音量节点）。
   * 任何新音效都必须经由此节点，否则音量滑条对它无效。
   */
  private out(): AudioNode {
    return this.masterGain ?? (this.ctx?.destination as AudioNode);
  }

  /** 音量（0~1），家长中心可调，localStorage 持久化 */
  setVolume(volume: number): void {
    const v = Math.max(0, Math.min(1, volume));
    try {
      storage.setItem('games_volume', String(v));
    } catch {
      // ignore
    }
    if (this.masterGain) {
      this.masterGain.gain.value = v;
    }
  }

  getVolume(): number {
    try {
      const v = parseFloat(storage.getItem('games_volume') || '');
      if (Number.isFinite(v) && v >= 0 && v <= 1) return v;
    } catch {
      // ignore
    }
    return 0.8;
  }

  private volumeFromStorage(): number {
    return this.getVolume();
  }

  // ─── 合成基元 ──────────────────────────────────────

  /** 单音：起音 → 指数衰减；可滑音 */
  private tone(freq: number, duration: number, o: ToneOptions = {}): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (o.at ?? 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const peak = o.gain ?? 0.25;
    const attack = o.attack ?? 0.02;

    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.glideTo) {
      osc.frequency.exponentialRampToValueAtTime(o.glideTo, t + duration);
    }

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain).connect(this.out());
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** 噪声：线性衰减的白噪 + 可扫频滤波 */
  private noise(duration: number, o: NoiseOptions = {}): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (o.at ?? 0);
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = o.filter ?? 'bandpass';
    filter.frequency.setValueAtTime(o.from ?? 2400, t);
    if (o.to) {
      filter.frequency.exponentialRampToValueAtTime(o.to, t + duration);
    }

    gain.gain.setValueAtTime(o.gain ?? 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    source.buffer = buffer;
    source.connect(filter).connect(gain).connect(this.out());
    source.start(t);
  }

  /** 依次播放一串音（每个音含频率/时长/偏移） */
  private arpeggio(
    notes: { freq: number; dur: number; at?: number; gain?: number; type?: OscillatorType }[]
  ): void {
    notes.forEach((n) => this.tone(n.freq, n.dur, { at: n.at ?? 0, gain: n.gain, type: n.type }));
  }

  /** 可用的 AudioContext（未静音且已初始化） */
  private ready(): AudioContext | null {
    if (this.muted || !this.ctx) return null;
    this.resume();
    return this.ctx;
  }

  // ─── 预定义游戏音效 ────────────────────────────────

  /** 短促 UI 点击音 — 440Hz sine, 50ms, 快速衰减 */
  playClick(): void {
    if (!this.ready()) return;
    this.tone(440, 0.05, { gain: 0.3, attack: 0.004 });
  }

  /** 胜利音效 — C5-E5-G5 三个上升音，每个 100ms */
  playSuccess(): void {
    if (!this.ready()) return;
    this.arpeggio([523.25, 659.25, 783.99].map((freq, i) => ({ freq, dur: 0.1, at: i * 0.1 })));
  }

  /** 失败音效 — E4-C4 两个下降音，每个 150ms，triangle wave */
  playFail(): void {
    if (!this.ready()) return;
    this.arpeggio(
      [329.63, 261.63].map((freq, i) => ({ freq, dur: 0.15, at: i * 0.15, type: 'triangle' }))
    );
  }

  /** 配对成功音 — C5+G5 和弦，200ms，sine */
  playMatch(pitch = 1): void {
    if (!this.ready()) return;
    this.arpeggio([523.25 * pitch, 783.99 * pitch].map((freq) => ({ freq, dur: 0.2 })));
  }

  /** 爆破音 — 白噪声 burst, 30ms, 快速衰减 */
  playPop(): void {
    if (!this.ready()) return;
    this.noise(0.03, { gain: 0.3 });
  }

  /** 射击音 — 频率扫描 800Hz→200Hz, 100ms, sawtooth */
  playShoot(): void {
    if (!this.ready()) return;
    this.tone(800, 0.1, { type: 'sawtooth', gain: 0.15, glideTo: 200, attack: 0.004 });
  }

  /** 爆炸音 — 低频噪声 100-200Hz, 300ms */
  playExplosion(): void {
    if (!this.ready()) return;
    this.tone(150, 0.3, { type: 'sawtooth', gain: 0.3, glideTo: 50, attack: 0.004 });
    this.noise(0.3, { filter: 'lowpass', from: 200, gain: 0.2 });
  }

  /** 升级音效 — C5-D5-E5-G5 四个上升音，每个 120ms */
  playLevelUp(): void {
    if (!this.ready()) return;
    this.arpeggio(
      [523.25, 587.33, 659.25, 783.99].map((freq, i) => ({ freq, dur: 0.12, at: i * 0.12 }))
    );
  }

  /** 弹跳音 — sine 扫频 300Hz→600Hz→300Hz, 100ms */
  playBounce(): void {
    if (!this.ready()) return;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.linearRampToValueAtTime(600, t + 0.05);
    osc.frequency.linearRampToValueAtTime(300, t + 0.1);

    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

    osc.connect(gain).connect(this.out());
    osc.start(t);
    osc.stop(t + 0.1);
  }

  /** 指定频率纯音 — 用于音乐记忆游戏的音符（C5/E5/G5/C6 等） */
  playTone(freq: number, duration = 0.35): void {
    if (!this.ready()) return;
    this.tone(freq, duration, { gain: 0.28 });
  }

  /** 轮到你行动提醒 — G5→C6 双短音，清脆不打扰 */
  playTurn(): void {
    if (!this.ready()) return;
    this.arpeggio(
      [783.99, 1046.5].map((freq, i) => ({ freq, dur: 0.12, at: i * 0.09, gain: 0.22 }))
    );
  }

  /** 法语口音播报 — 设备装有 fr-FR 语音时念出「法国人说中文」的热梗效果；
   *  无法语语音时不强制 lang（否则部分浏览器直接静音），退回默认音色保证一定有声 */
  speakFrench(text: string): void {
    if (this.muted) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const u = new SpeechSynthesisUtterance(text);
      const fr = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith('fr'));
      if (fr) {
        u.voice = fr;
        u.lang = 'fr-FR';
        u.rate = 0.85;
        u.pitch = 1.05;
      }
      u.volume = this.getVolume();
      synth.speak(u);
    } catch {
      // 语音不可用不影响对局
    }
  }

  /** 发牌音 — 快速下滑白噪"唰"，120ms */
  playDeal(): void {
    if (!this.ready()) return;
    this.noise(0.12, { gain: 0.22, from: 2400, to: 800 });
  }

  /** 翻牌音 — 快速上滑 500→900Hz，90ms */
  playFlip(): void {
    if (!this.ready()) return;
    this.tone(500, 0.09, { type: 'triangle', gain: 0.18, glideTo: 900, attack: 0.004 });
  }

  /** 筹码音 — 两声短促高频 click（筹码碰撞） */
  playChip(): void {
    if (!this.ready()) return;
    this.arpeggio([
      { freq: 1800, dur: 0.04, at: 0, gain: 0.12, type: 'square' },
      { freq: 1400, dur: 0.04, at: 0.055, gain: 0.12, type: 'square' },
    ]);
  }

  /** 收集音 — 铃铛效果 A5 + 泛音, 150ms */
  playCollect(): void {
    if (!this.ready()) return;
    this.arpeggio([
      { freq: 880, dur: 0.15, at: 0, gain: 0.2 },
      { freq: 1760, dur: 0.15, at: 0, gain: 0.1 },
      { freq: 2640, dur: 0.15, at: 0, gain: 0.05 },
    ]);
  }

  // ─── 手感扩充音效 ──────────────────────────────────

  /** 星星弹出音 — 结算页逐颗点亮；index 越大音越高（C6/E6/G6 + 上方五度闪烁） */
  playStar(index = 0): void {
    if (!this.ready()) return;
    const base = [1046.5, 1318.51, 1567.98][Math.max(0, Math.min(2, index))] ?? 1046.5;
    this.arpeggio([
      { freq: base, dur: 0.22, at: 0, gain: 0.26 },
      { freq: base * 1.5, dur: 0.26, at: 0.06, gain: 0.18 },
      { freq: base * 2, dur: 0.2, at: 0.12, gain: 0.1 },
    ]);
  }

  /** 通关号角 — 四音上行 + 饱满收尾和弦，约 0.9s */
  playFanfare(): void {
    if (!this.ready()) return;
    this.arpeggio(
      [523.25, 659.25, 783.99, 1046.5].map((freq, i) => ({
        freq,
        dur: 0.14,
        at: i * 0.11,
        gain: 0.24,
        type: 'triangle',
      }))
    );
    // 收尾和弦（三角波铺底 + 正弦提亮）
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
      this.tone(freq, 0.6, { at: 0.46, gain: 0.09, type: 'triangle', attack: 0.03 });
      this.tone(freq * 2, 0.5, { at: 0.46, gain: 0.04, attack: 0.03 });
    });
  }

  /** 倒计时音 — final=false 短促滴答；final=true 上扬的「开始！」 */
  playCountdown(final = false): void {
    if (!this.ready()) return;
    if (final) {
      this.tone(523.25, 0.26, { gain: 0.26, glideTo: 1046.5, attack: 0.01 });
      this.tone(783.99, 0.22, { at: 0.06, gain: 0.16 });
      return;
    }
    this.tone(880, 0.08, { gain: 0.2, type: 'triangle', attack: 0.004 });
  }

  /** 连击音 — level 越高音阶越高（封顶一个八度），两连音更「跳」 */
  playCombo(level = 1): void {
    if (!this.ready()) return;
    const step = Math.max(0, Math.min(12, level - 1));
    const base = 523.25 * Math.pow(2, step / 12);
    this.arpeggio([
      { freq: base, dur: 0.1, at: 0, gain: 0.22, type: 'triangle' },
      { freq: base * 1.25, dur: 0.14, at: 0.07, gain: 0.2, type: 'triangle' },
    ]);
  }

  /** 挥动/滑过音 — 带通噪声上扫再下落，220ms */
  playWhoosh(): void {
    if (!this.ready()) return;
    this.noise(0.22, { gain: 0.16, from: 500, to: 2600 });
  }

  /** 温和的「答错了」 — 低音三角波小幅下滑，不刺耳不吓人 */
  playBuzz(): void {
    if (!this.ready()) return;
    this.tone(220, 0.2, { type: 'triangle', gain: 0.18, glideTo: 180, attack: 0.01 });
  }

  /** 紧张滴答 — 倒计时最后几秒，短促高频 */
  playTick(): void {
    if (!this.ready()) return;
    this.tone(1320, 0.045, { gain: 0.14, type: 'square', attack: 0.003 });
  }

  /** 接住/溅落音 — 高频下滑 + 细碎水花噪声 */
  playSplash(): void {
    if (!this.ready()) return;
    this.tone(900, 0.12, { gain: 0.2, glideTo: 320, attack: 0.004 });
    this.noise(0.1, { gain: 0.12, from: 5200, to: 2200, at: 0.02 });
  }

  /** 宝箱/奖励音 — 金币双击 + 上行铃音 */
  playReward(): void {
    if (!this.ready()) return;
    this.arpeggio([
      { freq: 988, dur: 0.07, at: 0, gain: 0.14, type: 'square' },
      { freq: 1318.51, dur: 0.09, at: 0.08, gain: 0.14, type: 'square' },
      { freq: 1567.98, dur: 0.3, at: 0.18, gain: 0.2 },
      { freq: 2093, dur: 0.3, at: 0.18, gain: 0.1 },
    ]);
  }
}

export const soundManager = new SoundManager();
