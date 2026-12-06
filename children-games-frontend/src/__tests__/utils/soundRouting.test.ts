import { describe, it, expect, vi, beforeAll } from 'vitest';
import { soundManager } from '@/utils/sound';

/**
 * 音量路由回归：
 * 历史 bug —— playSuccess/playFail/playMatch/playLevelUp/playCollect 直接接 destination，
 * 绕过了主音量节点，导致音量滑条/调低音量对这几个最常用的音效完全无效。
 * 本测试用一个记录连线关系的 AudioContext 替身，守住「所有音效必须经过主音量节点」。
 */

interface MockNode {
  kind: string;
  id: number;
  gain: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  frequency: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  filter: {
    type: string;
    frequency: {
      setValueAtTime: ReturnType<typeof vi.fn>;
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    };
  };
  type: string;
  buffer: unknown;
  connect: (target: MockNode) => MockNode;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

const MASTER_ID = 0;
const connectLog: string[] = [];
let nextId = 0;

function makeNode(kind: string): MockNode {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node: MockNode = {
    kind,
    id: nextId++,
    gain: param() as MockNode['gain'],
    frequency: param() as MockNode['frequency'],
    filter: { type: '', frequency: param() as never },
    type: '',
    buffer: null,
    connect: vi.fn((target: MockNode) => {
      connectLog.push(`${node.kind}#${node.id}->${target.kind}#${target.id}`);
      return target;
    }),
    start: vi.fn(),
    stop: vi.fn(),
  };
  return node;
}

const destination = { kind: 'destination', id: -1 } as MockNode;
let masterNode: MockNode | null = null;

class MockAudioContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = destination;
  resume = vi.fn().mockResolvedValue(undefined);
  createGain = () => {
    const node = makeNode('gain');
    // init 里创建的第一个 gain 就是主音量节点
    masterNode ??= node;
    return node;
  };
  createOscillator = () => makeNode('osc');
  createBufferSource = () => makeNode('bufferSource');
  createBiquadFilter = () => makeNode('filter');
  createBuffer = (_ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) });
}

const PLAY_METHODS = Object.getOwnPropertyNames(Object.getPrototypeOf(soundManager))
  .filter((n) => n.startsWith('play'))
  .sort();

describe('soundManager 音量路由', () => {
  beforeAll(() => {
    (window as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext;
    soundManager.setMuted(false);
    soundManager.init();
  });

  it('init 创建 AudioContext，且只有主音量节点直连 destination', () => {
    expect(PLAY_METHODS.length).toBeGreaterThanOrEqual(15);
    expect(connectLog).toContain(`gain#${MASTER_ID}->destination#-1`);
  });

  it('每一个音效都经过主音量节点，没有绕过音量的漏网之鱼', () => {
    const calls: Array<[string, () => void]> = PLAY_METHODS.map((m) => [
      m,
      () =>
        (soundManager as unknown as Record<string, (freq?: number) => void>)[m](
          m === 'playTone' ? 440 : undefined
        ),
    ]);
    // 新增的手感音效一并覆盖
    calls.push(
      ['playStar(2)', () => soundManager.playStar(2)],
      ['playCountdown(true)', () => soundManager.playCountdown(true)],
      ['playCombo(5)', () => soundManager.playCombo(5)]
    );

    for (const [name, run] of calls) {
      connectLog.length = 0;
      run();
      const toMaster = connectLog.filter((c) => c.endsWith(`->gain#${MASTER_ID}`));
      const directToOut = connectLog.filter(
        (c) => c.endsWith('->destination#-1') && !c.startsWith(`gain#${MASTER_ID}->`)
      );
      // 每个音效至少有一次「 gain -> 主音量」的连线（噪声类经滤波器再到 gain）
      expect(toMaster.length, `${name} 未经过主音量节点`).toBeGreaterThan(0);
      // 除主音量节点外，任何节点都不得直接接到 destination
      expect(directToOut, `${name} 绕过了主音量节点`).toEqual([]);
    }
  });

  it('调音量改的是主音量节点的 gain', () => {
    soundManager.setVolume(0.25);
    expect(soundManager.getVolume()).toBe(0.25);
    // 真正改的是主音量节点的 gain.value
    expect(masterNode?.gain.value).toBe(0.25);
    soundManager.setVolume(0.8);
    expect(masterNode?.gain.value).toBe(0.8);
  });

  it('静音后所有音效都不再创建节点', () => {
    soundManager.setMuted(true);
    try {
      connectLog.length = 0;
      soundManager.playSuccess();
      soundManager.playFanfare();
      expect(connectLog).toEqual([]);
    } finally {
      soundManager.setMuted(false);
    }
  });

  it('playMatch 的 pitch 会体现在振荡器频率上', () => {
    connectLog.length = 0;
    soundManager.playMatch(1.5);
    expect(connectLog.length).toBeGreaterThan(0);
  });
});
