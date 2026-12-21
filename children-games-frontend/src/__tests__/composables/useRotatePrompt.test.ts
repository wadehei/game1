import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useRotatePrompt, PORTRAIT_ONLY_ROUTES } from '../../composables/useRotatePrompt';
import { GAME_PAUSE_EVENT, GAME_RESUME_EVENT } from '../../utils/gameEvents';

// 换成真的监听：断言的是「文档上收到几次暂停/恢复事件」
vi.mock('../../utils/gameEvents', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/gameEvents')>('../../utils/gameEvents');
  return {
    ...actual,
    emitGamePause: vi.fn(() => document.dispatchEvent(new CustomEvent(actual.GAME_PAUSE_EVENT))),
    emitGameResume: vi.fn(() => document.dispatchEvent(new CustomEvent(actual.GAME_RESUME_EVENT))),
  };
});

type Mql = { matches: boolean; listeners: Set<() => void> };
let mql: Mql;
const originalMatchMedia = window.matchMedia;

const Host = defineComponent({
  setup() {
    const path = ref('/memory');
    const { show } = useRotatePrompt(() => path.value);
    return { path, show };
  },
  render: () => null,
});

describe('composables/useRotatePrompt（横屏提示）', () => {
  let pauseCount: number;
  let resumeCount: number;
  const onPause = () => {
    pauseCount += 1;
  };
  const onResume = () => {
    resumeCount += 1;
  };

  beforeEach(() => {
    pauseCount = 0;
    resumeCount = 0;
    mql = { matches: false, listeners: new Set() };
    window.matchMedia = ((query: string) => ({
      // matches 要跟着测试里的状态走（转屏后值会变），所以用 getter
      get matches() {
        return mql.matches;
      },
      media: query,
      onchange: null,
      addEventListener: (_: 'change', fn: () => void) => mql.listeners.add(fn),
      removeEventListener: (_: 'change', fn: () => void) => mql.listeners.delete(fn),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: () => true,
    })) as unknown as typeof window.matchMedia;
    document.addEventListener(GAME_PAUSE_EVENT, onPause);
    document.addEventListener(GAME_RESUME_EVENT, onResume);
  });

  afterEach(() => {
    document.removeEventListener(GAME_PAUSE_EVENT, onPause);
    document.removeEventListener(GAME_RESUME_EVENT, onResume);
    window.matchMedia = originalMatchMedia;
  });

  /** 模拟系统媒体查询状态变化（转屏 / 改窗口） */
  const setLandscapePhone = (matches: boolean) => {
    mql.matches = matches;
    mql.listeners.forEach((fn) => fn());
  };

  it('名单只收横屏下装不下的竖屏页，3D 页与横屏能玩的页面不在里面', () => {
    expect([...PORTRAIT_ONLY_ROUTES].sort()).toEqual(
      ['/claw', '/match', '/match3', '/math', '/mole', '/puzzle', '/simon', '/sudoku'].sort()
    );
  });

  it('竖屏下不提示，也不碰暂停/恢复', () => {
    const wrapper = mount(Host);
    expect(wrapper.vm.show).toBe(false);
    wrapper.unmount();
    expect(pauseCount + resumeCount).toBe(0);
  });

  it('横屏手机 + 名单内的页面：提示并叫停游戏；名单外的页面照玩', async () => {
    const wrapper = mount(Host);
    (wrapper.vm as unknown as { path: string }).path = '/math';
    await nextTick();
    expect(wrapper.vm.show).toBe(false);

    setLandscapePhone(true);
    expect(wrapper.vm.show).toBe(true);
    expect(pauseCount).toBe(1);

    // 从名单内切到名单外的页面（比如点了返回去首页再进别的游戏）：收起并恢复
    (wrapper.vm as unknown as { path: string }).path = '/memory';
    await nextTick();
    expect(wrapper.vm.show).toBe(false);
    expect(resumeCount).toBe(1);

    // 再进名单内的页面：又提示、又叫停
    (wrapper.vm as unknown as { path: string }).path = '/claw';
    await nextTick();
    expect(wrapper.vm.show).toBe(true);
    expect(pauseCount).toBe(2);

    // 转回竖屏：收起并恢复
    setLandscapePhone(false);
    expect(wrapper.vm.show).toBe(false);
    expect(resumeCount).toBe(2);
    wrapper.unmount();
  });

  it('平板横屏（媒体查询不命中）不提示', async () => {
    const wrapper = mount(Host);
    (wrapper.vm as unknown as { path: string }).path = '/math';
    await nextTick();
    expect(wrapper.vm.show).toBe(false);
    wrapper.unmount();
  });

  it('没有 matchMedia 的环境（旧内核 / 单测默认）静默不提示', () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia;
    const wrapper = mount(Host);
    expect(wrapper.vm.show).toBe(false);
    wrapper.unmount();
  });
});
