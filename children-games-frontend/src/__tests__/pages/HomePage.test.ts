import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import HomePage from '@/pages/index/index.vue';
import { getAllProgress, getDailyTask } from '@/api/game';
import { flushOfflineProgress } from '@/utils/offlineProgressSync';
import { reportOfflineFlush } from '@/utils/offlineFlushTelemetry';
import { useGameStore } from '@/store/game';
import { HALL_PROGRESS_SNAPSHOT_KEY, readHallProgressSnapshot } from '@/utils/hallProgressSnapshot';

// Mock dependencies
vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('@/api/user', () => ({
  getUserInfo: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/api/game', () => ({
  getAllProgress: vi.fn().mockResolvedValue([]),
  getDailyTask: vi.fn().mockResolvedValue({
    completedGames: 0,
    playedGames: [],
    taskGoal: 3,
    rewardStars: 10,
    claimed: false,
  }),
}));

// 保留在底层 mock：竞态回归要验证「回传结束后再拉取」的真实时序，
// 若直接 mock progressAfterFlush 会把这段时序连同被测逻辑一起替换掉。
vi.mock('@/utils/offlineProgressSync', () => ({
  flushOfflineProgress: vi.fn(() => Promise.resolve({ items: [] })),
  isOfflineFlushInFlight: vi.fn(() => false),
}));
vi.mock('@/utils/offlineFlushTelemetry', () => ({ reportOfflineFlush: vi.fn() }));

vi.mock('@/utils/sound', () => ({
  soundManager: {
    init: vi.fn(),
    playClick: vi.fn(),
    playSuccess: vi.fn(),
    getVolume: vi.fn().mockReturnValue(0.6),
    setVolume: vi.fn(),
  },
}));

vi.mock('@/utils/theme', () => ({
  getThemeChoice: vi.fn().mockReturnValue('auto'),
  setTheme: vi.fn(),
}));

// Mock SVG imports
vi.mock('@/static/images/games/lobby/icon-memory.svg', () => ({ default: 'icon-memory.svg' }));
vi.mock('@/static/images/games/lobby/icon-fruit.svg', () => ({ default: 'icon-fruit.svg' }));
vi.mock('@/static/images/games/lobby/icon-puzzle.svg', () => ({ default: 'icon-puzzle.svg' }));
vi.mock('@/static/images/games/lobby/icon-tank.svg', () => ({ default: 'icon-tank.svg' }));
vi.mock('@/static/images/games/lobby/icon-mole.svg', () => ({ default: 'icon-mole.svg' }));
vi.mock('@/static/images/games/lobby/icon-simon.svg', () => ({ default: 'icon-simon.svg' }));
vi.mock('@/static/images/games/lobby/icon-math.svg', () => ({ default: 'icon-math.svg' }));
vi.mock('@/static/images/games/lobby/icon-match.svg', () => ({ default: 'icon-match.svg' }));
vi.mock('@/static/images/games/lobby/icon-match3.svg', () => ({ default: 'icon-match3.svg' }));
vi.mock('@/static/images/games/lobby/icon-brick.svg', () => ({ default: 'icon-brick.svg' }));
vi.mock('@/static/images/games/lobby/icon-sudoku.svg', () => ({ default: 'icon-sudoku.svg' }));
vi.mock('@/static/images/games/lobby/icon-claw.svg', () => ({ default: 'icon-claw.svg' }));

describe('HomePage', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renders home page with game list', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.home-page').exists()).toBe(true);
    expect(wrapper.find('.game-list').exists()).toBe(true);
  });

  it('renders all 13 game cards', () => {
    const wrapper = mount(HomePage);
    const cards = wrapper.findAll('.game-card');
    expect(cards.length).toBe(13);
  });

  it('displays default nickname when no user info', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.nickname').text()).toBe('选个角色');
  });

  it('displays default level when no user info', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.level-text').text()).toBe('Lv.1');
  });

  it('displays default star count when no user info', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.star-num').text()).toBe('0');
  });

  it('shows settings panel when settings button clicked', async () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.settings-panel').exists()).toBe(false);
    await wrapper.find('.settings-btn').trigger('click');
    expect(wrapper.find('.settings-panel').exists()).toBe(true);
  });

  it('hides settings panel when settings button clicked again', async () => {
    const wrapper = mount(HomePage);
    await wrapper.find('.settings-btn').trigger('click');
    expect(wrapper.find('.settings-panel').exists()).toBe(true);
    await wrapper.find('.settings-btn').trigger('click');
    expect(wrapper.find('.settings-panel').exists()).toBe(false);
  });

  it('defaults to kids mode', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.mode-tab.kids.active').exists()).toBe(true);
    expect(wrapper.find('.game-list').exists()).toBe(true);
  });

  it('switches to battle mode when battle tab clicked', async () => {
    const wrapper = mount(HomePage);
    await wrapper.find('.mode-tab.battle').trigger('click');
    expect(wrapper.find('.mode-tab.battle.active').exists()).toBe(true);
    expect(wrapper.find('.battle-mode').exists()).toBe(true);
    expect(wrapper.find('.game-list').exists()).toBe(false);
  });

  it('persists mode choice to localStorage', async () => {
    const wrapper = mount(HomePage);
    await wrapper.find('.mode-tab.battle').trigger('click');
    expect(localStorage.getItem('home_mode')).toBe('battle');
  });

  it('shows daily task section in kids mode', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.daily-task').exists()).toBe(true);
    expect(wrapper.text()).toContain('每日任务');
  });

  it('每日任务接口返回残缺数据时按默认值显示，不出现 NaN', async () => {
    vi.mocked(getDailyTask).mockResolvedValueOnce([] as never);
    const wrapper = mount(HomePage);
    await flushPromises();
    const text = wrapper.find('.daily-task').text();
    expect(text).toContain('0/3');
    expect(text).toContain('今天完成 3 个不同的游戏');
    expect(text).not.toContain('NaN');
    expect(text).not.toContain('undefined');
  });

  it('每日任务完成数超过目标时进度封顶显示（不出现 6/3）', async () => {
    vi.mocked(getDailyTask).mockResolvedValueOnce({
      completedGames: 6,
      playedGames: [],
      taskGoal: 3,
      rewardStars: 10,
      claimed: false,
    });
    const wrapper = mount(HomePage);
    await flushPromises();
    const text = wrapper.find('.daily-task').text();
    expect(text).toContain('3/3');
    expect(text).not.toContain('6/3');
  });

  it('shows feedback entry button', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.find('.feedback-entry').exists()).toBe(true);
    expect(wrapper.text()).toContain('意见反馈');
  });

  it('renders mode tabs', () => {
    const wrapper = mount(HomePage);
    expect(wrapper.findAll('.mode-tab').length).toBe(2);
  });

  it('displays game names correctly', () => {
    const wrapper = mount(HomePage);
    const gameNames = wrapper.findAll('.game-name');
    // 3D 徽章会拼在名字后（has3d 卡片），断言以名字开头即可
    expect(gameNames[0].text()).toContain('记忆翻牌');
    expect(gameNames[1].text()).toBe('接水果');
  });

  it('离线首屏立即用大厅快照回填进度，不等网络请求', () => {
    localStorage.setItem(
      HALL_PROGRESS_SNAPSHOT_KEY,
      JSON.stringify([
        { gameId: 'memory', currentLevel: 7, highScore: 120, stars: 3, achievements: [] },
      ])
    );
    // 刻意不 await flushPromises：快照必须在 onMounted 的同步阶段就进 store
    mount(HomePage);
    expect(useGameStore().getProgress('memory')?.currentLevel).toBe(7);
  });

  it('联网成功后以云端进度为准，旧快照不覆盖新数据', async () => {
    localStorage.setItem(
      HALL_PROGRESS_SNAPSHOT_KEY,
      JSON.stringify([
        { gameId: 'memory', currentLevel: 7, highScore: 120, stars: 3, achievements: [] },
      ])
    );
    // getAllProgress 真实实现会先把云端结果写进 store；mock 需补上这一步，
    // 否则测不到「云端覆盖快照」这条约束
    vi.mocked(getAllProgress).mockImplementationOnce(async () => {
      const cloud = [
        { gameId: 'memory', currentLevel: 9, highScore: 200, stars: 3, achievements: [] },
      ];
      useGameStore().setProgress(cloud);
      return cloud;
    });
    const wrapper = mount(HomePage);
    await flushPromises();
    expect(useGameStore().getProgress('memory')?.currentLevel).toBe(9);
    expect(wrapper.find('.home-page').exists()).toBe(true);
  });

  it('首页每日任务请求用 2.5s 短超时：弱网下不拖住首屏', async () => {
    mount(HomePage);
    await flushPromises();

    expect(getDailyTask).toHaveBeenCalledTimes(1);
    expect(getDailyTask).toHaveBeenCalledWith(2500);
  });

  it('每日任务 2.5s 超时（失败）不影响云端进度落库与页面渲染（allSettled 隔离）', async () => {
    vi.mocked(getDailyTask).mockRejectedValueOnce(new Error('timeout of 2500ms exceeded'));
    vi.mocked(getAllProgress).mockImplementationOnce(async () => {
      const cloud = [
        { gameId: 'memory', currentLevel: 9, highScore: 200, stars: 3, achievements: [] },
      ];
      useGameStore().setProgress(cloud);
      return cloud;
    });

    const wrapper = mount(HomePage);
    await flushPromises();

    expect(useGameStore().getProgress('memory')?.currentLevel).toBe(9);
    expect(wrapper.find('.home-page').exists()).toBe(true);
    // 每日任务超时后卡片必须保持默认数据：0/3、奖励 +10、未完成（不是坏值/上次的值）
    const card = wrapper.find('.daily-task');
    expect(card.exists()).toBe(true);
    expect(card.find('.task-progress').text()).toBe('0/3');
    expect(card.find('.reward-num').text()).toContain('+10');
    expect(card.text()).toContain('今天完成 3 个不同的游戏');
    expect(card.classes()).not.toContain('done');
  });

  // ─── P3-FIX-01：首页拉取进度前先等离线回传结束 ───────────────────────

  /** QA 复现数据：本地待回传第 6 关 / 1200 分 / 2 星，服务器第 2 关 / 300 分 / 1 星 */
  const STALE_CLOUD = [
    { gameId: 'puzzle', currentLevel: 2, highScore: 300, stars: 1, achievements: [] },
  ];
  const MERGED = {
    gameId: 'puzzle',
    currentLevel: 6,
    highScore: 1200,
    stars: 2,
    levelStars: { '6': 2 },
  };

  it('竞态回归：拉取响应晚于回传到达时，不得把大厅与大厅快照覆盖回旧进度', async () => {
    // 微型「服务端」：回传完成时写入第 6 关；GET 在被调用那一刻读取服务端（先读后写），
    // 但响应要等回传完成之后才到达（响应晚到）——这正是 QA 复现的时序
    let server: unknown[] = STALE_CLOUD;
    let releaseFlush: (v: { items: [] }) => void = () => {};
    let releaseGet: () => void = () => {};
    const flushGate = new Promise<{ items: [] }>((resolve) => {
      releaseFlush = resolve;
    });
    const getGate = new Promise<void>((resolve) => {
      releaseGet = resolve;
    });
    // single-flight：启动回传与首页调用共享同一次
    const flushRun = (async () => {
      await flushGate;
      server = [MERGED];
      useGameStore().updateProgress('puzzle', MERGED);
      return { items: [{ gameId: 'puzzle', status: 'DONE' as const }] };
    })();
    // 两次 Once：首页一次 + 模拟启动回传一次（single-flight 共享同一个 Promise）
    vi.mocked(flushOfflineProgress).mockReturnValueOnce(flushRun).mockReturnValueOnce(flushRun);
    vi.mocked(getAllProgress).mockImplementationOnce(async () => {
      const readAtCallTime = server; // 服务端在被调用那一刻读取
      await getGate; // 响应晚于回传到达
      const cloud = readAtCallTime as typeof STALE_CLOUD;
      useGameStore().setProgress(cloud);
      return cloud;
    });

    mount(HomePage);
    await flushPromises();

    // 模拟 main.ts 的空闲回调触发启动回传（与首页共用同一次）
    void flushOfflineProgress();
    releaseFlush({ items: [] });
    await flushPromises();
    expect(useGameStore().getProgress('puzzle')?.currentLevel).toBe(6);

    // 过期/晚到的拉取响应此刻到达
    releaseGet();
    await flushPromises();

    expect(useGameStore().getProgress('puzzle')?.currentLevel).toBe(6);
    expect(readHallProgressSnapshot()?.find((p) => p.gameId === 'puzzle')?.currentLevel).toBe(6);
    // 首页是发起者：只上报一条，trigger=home（后续加入的启动侧不再上报）
    expect(reportOfflineFlush).toHaveBeenCalledTimes(1);
    expect(reportOfflineFlush).toHaveBeenCalledWith(
      { items: [{ gameId: 'puzzle', status: 'DONE' }] },
      'home'
    );
  });

  it('回传 reject 时仍拉取进度并写入 store 与快照，页面不抛未处理异常', async () => {
    vi.mocked(flushOfflineProgress).mockRejectedValueOnce(new Error('flush down'));
    // getAllProgress 真实实现会把云端结果写进 store；mock 补上这一步
    vi.mocked(getAllProgress).mockImplementationOnce(async () => {
      useGameStore().setProgress(STALE_CLOUD);
      return STALE_CLOUD;
    });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const wrapper = mount(HomePage);
      await flushPromises();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(getAllProgress).toHaveBeenCalledTimes(1);
      expect(useGameStore().getProgress('puzzle')?.currentLevel).toBe(2);
      expect(readHallProgressSnapshot()?.[0].currentLevel).toBe(2);
      expect(wrapper.find('.home-page').exists()).toBe(true);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('回传尚未完成时每日任务请求已经发出（每日任务不等待回传）', async () => {
    vi.mocked(flushOfflineProgress).mockReturnValueOnce(new Promise(() => {})); // 永不完成
    vi.mocked(getDailyTask).mockImplementationOnce(
      () =>
        new Promise(() => {
          // 同样挂起，便于观察调用时序
        })
    );

    mount(HomePage);
    await flushPromises();

    expect(getDailyTask).toHaveBeenCalledTimes(1);
    expect(getDailyTask).toHaveBeenCalledWith(2500);
    expect(flushOfflineProgress).toHaveBeenCalledTimes(1);
    expect(getAllProgress).not.toHaveBeenCalled();
  });

  it('没有待回传成绩时，拉取进度在同一轮微任务内启动，不引入定时器延迟', async () => {
    mount(HomePage);
    // flushPromises 只冲微任务、不推进定时器：拉取必须在这一轮里就已发出
    await flushPromises();

    expect(flushOfflineProgress).toHaveBeenCalledTimes(1);
    expect(getAllProgress).toHaveBeenCalledTimes(1);
  });
});
