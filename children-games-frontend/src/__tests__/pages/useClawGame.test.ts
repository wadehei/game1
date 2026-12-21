/**
 * 抓娃娃机逻辑层单测（2D/3D 共用的 useClawGame）
 * 覆盖：开局状态/奖池前后两排布局/下爪命中判定/未命中/达标胜利/巡航移动与边界反弹/暂停冻结
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';

vi.mock('@/composables/useGameSounds', () => ({
  useGameSounds: () => ({
    init: vi.fn(),
    play: vi.fn(),
    toggleSound: vi.fn(),
    isMuted: { value: false },
  }),
}));

vi.mock('@/composables/useGameProgress', () => ({
  useGameProgress: () => ({
    loadStartLevel: vi.fn().mockResolvedValue(1),
    saveProgress: vi.fn(),
    recordPlay: vi.fn(),
  }),
}));

vi.mock('@/composables/useGameLifecycle', () => ({
  useGameLifecycle: vi.fn(),
}));

vi.mock('@/api/game', () => ({
  getLevelOverride: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/utils/voice', () => ({
  speak: vi.fn(),
  playVoice: vi.fn(),
}));

vi.mock('@/composables/useAdaptiveAssist', () => ({
  useAdaptiveAssist: () => ({
    level: () => 0,
    record: vi.fn(),
  }),
}));

import {
  useClawGame,
  CLAW_MIN_X,
  CLAW_MAX_X,
  PRIZE_MIN_X,
  PRIZE_MAX_X,
  PRIZE_GAP,
} from '../../pages/claw/useClawGame';

let game: ReturnType<typeof useClawGame>;

// 奖池里还没被抓走的奖品
const livePrizes = () => game.prizes.value.filter((p) => !p.grabbed);
// 奖池布局的两条规矩：每排最多 3 个；同排任意两个至少隔开 PRIZE_GAP（图案才不会压在一起）
const expectPrizesSpread = () => {
  const live = livePrizes();
  for (const row of [0, 1] as const) {
    const xs = live.filter((p) => p.row === row).map((p) => p.x);
    expect(xs.length).toBeLessThanOrEqual(3);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(PRIZE_MIN_X);
      expect(x).toBeLessThanOrEqual(PRIZE_MAX_X);
    }
    for (let a = 0; a < xs.length; a += 1)
      for (let b = a + 1; b < xs.length; b += 1)
        expect(Math.abs(xs[a] - xs[b])).toBeGreaterThanOrEqual(PRIZE_GAP);
  }
};

// 手动驱动的 rAF 管线（时间戳跨 pump 调用连续，与真实 rAF 一致）
let rafCallbacks: ((ts: number) => void)[] = [];
let pumpTs = 0;
const installFakeRaf = () => {
  rafCallbacks = [];
  pumpTs = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: (ts: number) => void) => {
    rafCallbacks.push(cb);
    return rafCallbacks.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
};
const pump = (ms: number) => {
  const step = 1000 / 60;
  while (ms > 0) {
    pumpTs += step;
    ms -= step;
    const cbs = rafCallbacks;
    rafCallbacks = [];
    for (const cb of cbs) cb(pumpTs);
  }
};

const mountGame = async () => {
  const Host = defineComponent({
    setup() {
      game = useClawGame(() => 300); // 巡航宽度 300 → 速度 120/300=0.4 归一化/秒
      return () => h('div');
    },
  });
  mount(Host);
  await flushPromises();
  // 开始门：显式开局（真正的「开局」语义 = 按下开始之后）
  game.beginPlay();
  await flushPromises();
};

describe('useClawGame', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installFakeRaf();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('开局补足 6 个奖品，爪心居中，限时 75s', async () => {
    await mountGame();
    expect(game.prizes.value).toHaveLength(6);
    expect(game.clawX.value).toBe(0.5);
    expect(game.timeLeft.value).toBe(75);
    expect(game.prizes.value.every((p) => !p.grabbed)).toBe(true);
  });

  it('奖池分前后两排：开局各 3 个，同排奖品互不挨着', async () => {
    // 回归背景：奖品位置纯随机、6 个挤在一排，会叠成一团（3D 里两个独角兽摞成「双头」）
    for (let round = 0; round < 30; round += 1) {
      game.restartGame();
      const live = livePrizes();
      expect(live.filter((p) => p.row === 0)).toHaveLength(3);
      expect(live.filter((p) => p.row === 1)).toHaveLength(3);
      expectPrizesSpread();
    }
  });

  it('连抓 40 次不断补位：奖池始终是 6 个，布局不乱', async () => {
    await mountGame();
    game.levelConfig.value.targetGrabs = 999; // 别中途通关
    for (let i = 0; i < 40; i += 1) {
      const target = livePrizes()[i % 3];
      game.clawX.value = target.x; // 爪心对准
      game.dropClaw();
      vi.advanceTimersByTime(450 + 180 + 450); // 下爪 → 抓持 → 收爪完成（此时已补位）
      expect(game.collected.value).toBe(i + 1);
      expect(livePrizes()).toHaveLength(6);
      expectPrizesSpread();
    }
  });

  it('爪心对准奖品下爪必中：collected+1、奖品标记 grabbed', async () => {
    await mountGame();
    const prize = game.prizes.value[0];
    game.clawX.value = prize.x; // 爪心对准
    game.dropClaw();
    expect(game.isDropping.value).toBe(true);

    vi.advanceTimersByTime(450); // 下爪到位 → 判定
    expect(game.collected.value).toBe(1);
    expect(prize.grabbed).toBe(true);
    expect(game.isHolding.value).toBe(true);

    vi.advanceTimersByTime(180 + 450); // 抓持 → 收爪完成
    expect(game.isDropping.value).toBe(false);
    expect(game.isHolding.value).toBe(false);
  });

  it('爪心无奖品下爪落空：collected 不变', async () => {
    await mountGame();
    // 爪心挪到所有奖品都够不着的地方
    game.clawX.value = CLAW_MAX_X;
    for (const p of game.prizes.value) {
      if (Math.abs(p.x - CLAW_MAX_X) < 0.09) p.x = 0.5;
    }
    game.dropClaw();
    vi.advanceTimersByTime(450 + 180 + 450);
    expect(game.collected.value).toBe(0);
    expect(game.prizes.value.every((p) => !p.grabbed)).toBe(true);
  });

  it('抓满 targetGrabs 即胜利（临时调低目标为 1 → 3 星）', async () => {
    await mountGame();
    game.levelConfig.value.targetGrabs = 1;
    const prize = game.prizes.value[0];
    game.clawX.value = prize.x;
    game.dropClaw();
    vi.advanceTimersByTime(450 + 180 + 450);
    expect(game.gameWon.value).toBe(true);
    expect(game.showResult.value).toBe(true);
    // 满时间通关 → 3 星
    expect(game.stars.value).toBe(3);
  });

  it('巡航：爪子按 clawSpeed/宽度 速度移动并边界反弹', async () => {
    await mountGame();
    expect(game.clawX.value).toBeCloseTo(0.5, 5);
    pump(1000); // 1 秒 → 0.5 + 0.4 = 0.9
    expect(game.clawX.value).toBeCloseTo(0.9, 1);
    pump(1000); // 撞右边界 0.94 反弹，回落
    expect(game.clawX.value).toBeLessThan(CLAW_MAX_X);
    expect(game.clawDir.value).toBe(-1);
  });

  it('暂停时爪子冻结，下爪在暂停中被拦', async () => {
    await mountGame();
    game.pauseGame();
    const frozen = game.clawX.value;
    pump(500);
    expect(game.clawX.value).toBe(frozen);
    game.dropClaw();
    vi.advanceTimersByTime(1000);
    expect(game.isDropping.value).toBe(false);
    game.resumeGame();
    pump(500);
    expect(game.clawX.value).not.toBe(frozen);
  });
});
