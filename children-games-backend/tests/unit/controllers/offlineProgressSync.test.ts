import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import type { Request, Response } from 'express';
import { Sequelize, DataTypes, Model } from 'sequelize';

// ─── Mocks（controller 层；D5 probe 用真实 sequelize 包，不受这些 mock 影响） ───
vi.mock('../../../src/config/database', () => ({
  sequelize: {
    transaction: vi.fn(),
    define: vi.fn(),
    query: vi.fn(),
    fn: vi.fn(),
    col: vi.fn(),
    getQueryInterface: vi.fn(() => ({
      describeTable: vi.fn(),
      showIndex: vi.fn(),
      addColumn: vi.fn(),
    })),
  },
}));

vi.mock('../../../src/models', () => ({
  GameProgress: {
    findAll: vi.fn(),
    findOne: vi.fn(),
    findOrCreate: vi.fn(),
  },
  User: {
    findByPk: vi.fn(),
    findAll: vi.fn(),
  },
}));

vi.mock('../../../src/utils/transaction', () => ({
  withTransaction: vi.fn().mockImplementation(async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } })),
}));

vi.mock('../../../src/services/achievementService', () => ({
  GAME_RULES: {
    memory: { lowerScoreIsBetter: true },
    puzzle: { lowerScoreIsBetter: true },
    fruit: { lowerScoreIsBetter: false },
    match3: { lowerScoreIsBetter: true },
  },
  ACHIEVEMENTS: [],
  evaluateAchievements: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../src/services/dailyTaskService', () => ({
  LEVEL_STAR_THRESHOLD: 15,
  DAILY_TASK_GOAL: 3,
  DAILY_TASK_REWARD: 10,
  localDateString: vi.fn().mockReturnValue('2024-01-15'),
  countTodayPlayedGames: vi.fn().mockResolvedValue(new Set<string>()),
  updateDailyTask: vi.fn().mockResolvedValue({ completedGames: 0, taskReward: 0 }),
  getTotalDailyReward: vi.fn().mockResolvedValue(0),
}));

vi.mock('../../../src/services/progressService', () => ({
  parseLevelStars: vi.fn((raw: string | null) => {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }),
}));

vi.mock('../../../src/services/leaderboardCacheService', () => ({
  getCachedLeaderboard: vi.fn(),
  cacheLeaderboard: vi.fn(),
  invalidateLeaderboardCache: vi.fn(),
}));

import { syncOfflineProgress } from '../../../src/controllers/gameController';
import { GameProgress, User } from '../../../src/models';
import { evaluateAchievements } from '../../../src/services/achievementService';
import {
  countTodayPlayedGames,
  updateDailyTask,
  getTotalDailyReward,
} from '../../../src/services/dailyTaskService';
import { invalidateLeaderboardCache } from '../../../src/services/leaderboardCacheService';
import { OFFLINE_HISTORIC_UPDATED_AT } from '../../../src/services/offlineProgressService';

const mockReq = (overrides: Record<string, any> = {}): Request =>
  ({
    body: {},
    params: {},
    query: {},
    headers: {},
    ...overrides,
  }) as unknown as Request;

const mockRes = (): Response & { statusCode: number; jsonBody: any } => {
  const res: any = {
    statusCode: 200,
    jsonBody: null,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: any) {
      res.jsonBody = body;
      return res;
    },
  };
  return res as any;
};

const mockNext = vi.fn();
const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

/**
 * D5 / R1：用真实安装的 Sequelize 6.37.8 验证 save({ silent: true }) 行为。
 * 不 mock sequelize 包、不连接数据库，只 stub queryInterface 捕获实际写入的 values。
 * 这是「离线同步不刷新 updatedAt」与「首次创建置历史 updatedAt」两条设计的前提；
 * 若本 describe 任一用例失败，说明 silent 方案不成立，必须停止并回报，不得改用 raw SQL。
 */
function createProbe() {
  const sequelize = new Sequelize('p2_probe', 'probe', 'probe', {
    dialect: 'mysql',
    logging: false,
  });

  class ProbeProgress extends Model {}

  ProbeProgress.init(
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      currentLevel: {
        type: DataTypes.INTEGER,
        defaultValue: 1,
      },
    },
    {
      sequelize,
      tableName: 'p2_offline_probe',
      timestamps: true,
    }
  );

  const queryInterface = sequelize.getQueryInterface();
  const captured: { values: Record<string, unknown> | null } = { values: null };

  queryInterface.update = (async (...args: unknown[]) => {
    captured.values = args[2] as Record<string, unknown>;
    return [{ dataValues: {}, _previousDataValues: {} }, 1];
  }) as typeof queryInterface.update;

  queryInterface.insert = (async (...args: unknown[]) => {
    captured.values = args[2] as Record<string, unknown>;
    return [{ dataValues: {}, _previousDataValues: {} }, 1];
  }) as typeof queryInterface.insert;

  return { ProbeProgress, captured };
}

describe('D5 实测：Sequelize 6.37.8 save({ silent: true }) 与 updatedAt', () => {
  it('case 1：已存在记录 silent 不写 updatedAt，非 silent 会写', async () => {
    const { ProbeProgress, captured } = createProbe();

    const silentInstance = ProbeProgress.build({ id: 1, currentLevel: 2 }, { isNewRecord: false });
    await silentInstance.save({ silent: true });
    expect(captured.values).not.toBeNull();
    expect(Object.keys(captured.values!)).not.toContain('updatedAt');

    const loudInstance = ProbeProgress.build({ id: 1, currentLevel: 2 }, { isNewRecord: false });
    await loudInstance.save({});
    expect(Object.keys(captured.values!)).toContain('updatedAt');
  });

  it('case 2：首次创建带历史 updatedAt 时 silent 保留该字段且值不被 now 覆盖', async () => {
    const { ProbeProgress, captured } = createProbe();
    const historic = new Date('2000-01-01T00:00:00.000Z');

    const created = ProbeProgress.build(
      { id: 2, currentLevel: 3, updatedAt: historic },
      { isNewRecord: true }
    );
    await created.save({ silent: true });

    // silent 不会把 defaults 里已带的历史 updatedAt 从 fields 移除，
    // 也不会用 now 覆盖它 —— 这是「首次离线创建置历史值」corner case 的成败点。
    expect(Object.keys(captured.values!)).toContain('updatedAt');
    expect(String(captured.values!.updatedAt)).toBe(String(historic));
  });
});

/**
 * 批次 1：POST /api/game/progress/:gameId/sync
 * 业务口径 B —— 只合并 {level, score, stars} 整组快照，不计数、不重算成就、
 * 不计入每日任务、不刷新 updatedAt；现有在线结算函数一行不改。
 */
describe('syncOfflineProgress：离线不计数回传端点', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const existingProgress = (overrides: Record<string, any> = {}) => ({
    gameId: 'puzzle',
    currentLevel: 2,
    highScore: 100,
    stars: 3,
    levelStars: JSON.stringify({ 1: 3 }),
    achievements: JSON.stringify(['first_win']),
    playCount: 7,
    winCount: 5,
    save: vi.fn().mockResolvedValue(true),
    ...overrides,
  });

  const callSync = async (body: Record<string, unknown>, gameId = 'puzzle') => {
    const req = mockReq({ params: { gameId }, body, userId: 1 });
    const res = mockRes();
    await syncOfflineProgress(req as any, res, mockNext);
    await flushPromises();
    return res;
  };

  // ─── strict schema：从入口拒绝任何计数/成就/结果字段 ───────────────
  it.each([
    ['playCount', { level: 3, score: 80, stars: 2, playCount: 9 }],
    ['winCount', { level: 3, score: 80, stars: 2, winCount: 4 }],
    ['achievements', { level: 3, score: 80, stars: 2, achievements: ['first_win'] }],
    ['levelStars（结果字段不是请求体）', { level: 3, score: 80, stars: 2, levelStars: { 3: 2 } }],
  ])('strict schema 拒绝额外字段 %s → 400，且不落库、不删缓存', async (_label, body) => {
    await callSync(body);

    expect(mockNext).toHaveBeenCalled();
    expect(mockNext.mock.calls[0][0].statusCode).toBe(400);
    expect(GameProgress.findOrCreate).not.toHaveBeenCalled();
    expect(invalidateLeaderboardCache).not.toHaveBeenCalled();
  });

  it('拒绝未知 gameId → 400', async () => {
    await callSync({ level: 3 }, 'nonexistent');

    expect(mockNext.mock.calls[0][0].statusCode).toBe(400);
    expect(GameProgress.findOrCreate).not.toHaveBeenCalled();
  });

  it('拒绝非法 level（0）→ 400', async () => {
    await callSync({ level: 0 });

    expect(mockNext.mock.calls[0][0].statusCode).toBe(400);
    expect(GameProgress.findOrCreate).not.toHaveBeenCalled();
  });

  // ─── 首次创建：零计数 + 历史 updatedAt ─────────────────────────────
  it('首次创建：defaults 显式 playCount:0/winCount:0、updatedAt 置历史值、silent:true，且不二次 save', async () => {
    const created = existingProgress({ currentLevel: 3, highScore: 80, stars: 2 });
    (GameProgress.findOrCreate as Mock).mockResolvedValue([created, true]);

    const res = await callSync({ level: 3, score: 80, stars: 2 });

    const options = (GameProgress.findOrCreate as Mock).mock.calls[0][0];
    expect(options.defaults.playCount).toBe(0);
    expect(options.defaults.winCount).toBe(0);
    expect(options.defaults.updatedAt).toEqual(OFFLINE_HISTORIC_UPDATED_AT);
    expect(options.silent).toBe(true);
    // 首次创建在事务内 insert 完成，不应再触发 save（否则会刷新 updatedAt）
    expect(created.save).not.toHaveBeenCalled();
    expect(res.jsonBody.data.currentLevel).toBe(3);
  });

  // ─── 已存在：只合并进度，零计数 / 零成就 / 零每日任务 ──────────────
  it('已存在：整组取优后不增 playCount/winCount、不动 achievements', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 });

    expect(fake.playCount).toBe(7);
    expect(fake.winCount).toBe(5);
    expect(fake.achievements).toBe(JSON.stringify(['first_win']));
  });

  it('已存在：save 以 silent:true 调用（离线回传不刷新 updatedAt，不污染每日任务统计）', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 });

    expect(fake.save).toHaveBeenCalledTimes(1);
    expect(fake.save).toHaveBeenCalledWith(expect.objectContaining({ silent: true }));
  });

  it('跳过在线结算的全部计数/成就/每日任务副作用', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 });

    expect(User.findByPk).not.toHaveBeenCalled(); // recalcUserStats
    expect(evaluateAchievements).not.toHaveBeenCalled(); // processNewAchievements
    expect(countTodayPlayedGames).not.toHaveBeenCalled();
    expect(updateDailyTask).not.toHaveBeenCalled();
    expect(getTotalDailyReward).not.toHaveBeenCalled();
  });

  it('D1：仍调用一次 invalidateLeaderboardCache(gameId)（只删缓存，不计数/不发奖/不写 DB）', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 }, 'puzzle');

    expect(invalidateLeaderboardCache).toHaveBeenCalledTimes(1);
    expect(invalidateLeaderboardCache).toHaveBeenCalledWith('puzzle');
  });

  // ─── 响应契约 ─────────────────────────────────────────────────────
  it('响应只含 5 个进度字段，不含 totalStars/level/newAchievements/achievements', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    const res = await callSync({ level: 3, score: 80, stars: 2 });

    expect(Object.keys(res.jsonBody.data).sort()).toEqual(
      ['gameId', 'currentLevel', 'highScore', 'stars', 'levelStars'].sort()
    );
    expect(res.jsonBody.data.levelStars).toEqual({ 1: 3, 3: 2 });
  });

  // ─── 服务端整组取优 ───────────────────────────────────────────────
  it('服务端取优：levelStars 按关 max、stars 求和、currentLevel 取 max', async () => {
    const fake = existingProgress({
      currentLevel: 2,
      highScore: 100,
      stars: 4,
      levelStars: JSON.stringify({ 1: 3, 2: 1 }),
    });
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 });

    expect(JSON.parse(fake.levelStars)).toEqual({ 1: 3, 2: 1, 3: 2 });
    expect(fake.stars).toBe(6);
    expect(fake.currentLevel).toBe(3);
    expect(fake.highScore).toBe(80); // puzzle: lowerScoreIsBetter=true
  });

  it('lowerScoreIsBetter=false 时高分取胜，且低分不覆盖既有高分（fruit）', async () => {
    const fake = existingProgress({ gameId: 'fruit', highScore: 100 });
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 200, stars: 2 }, 'fruit');
    expect(fake.highScore).toBe(200);

    await callSync({ level: 3, score: 50, stars: 2 }, 'fruit');
    expect(fake.highScore).toBe(200);
  });

  it('幂等：同一份快照重复 POST 不改变最终进度、不增计数', async () => {
    const fake = existingProgress();
    (GameProgress.findOrCreate as Mock).mockResolvedValue([fake, false]);

    await callSync({ level: 3, score: 80, stars: 2 });
    const snapshot = {
      currentLevel: fake.currentLevel,
      highScore: fake.highScore,
      stars: fake.stars,
      levelStars: fake.levelStars,
      playCount: fake.playCount,
      winCount: fake.winCount,
    };

    await callSync({ level: 3, score: 80, stars: 2 });

    expect({
      currentLevel: fake.currentLevel,
      highScore: fake.highScore,
      stars: fake.stars,
      levelStars: fake.levelStars,
      playCount: fake.playCount,
      winCount: fake.winCount,
    }).toEqual(snapshot);
  });
});
