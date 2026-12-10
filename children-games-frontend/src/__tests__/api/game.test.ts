import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// Mock request module
vi.mock('../../utils/request', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

// Mock achievementBus
vi.mock('../../utils/achievementBus', () => ({
  pendingAchievements: { value: [] },
  notifyAchievements: vi.fn(),
  shiftAchievement: vi.fn(),
}));

import { api } from '../../utils/request';
import { useGameStore } from '../../store/game';
import {
  getAllProgress,
  getGameProgress,
  updateGameProgress,
  getLeaderboard,
  getDailyTask,
  recordPlay,
  getLevelOverride,
  getAchievements,
  syncOfflineProgress,
} from '../../api/game';

const mockedApi = vi.mocked(api);

describe('api/game', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('getAllProgress', () => {
    it('should fetch all progress and update store', async () => {
      const mockProgress = [
        {
          gameId: 'gomoku',
          currentLevel: 5,
          highScore: 1000,
          stars: 15,
          achievements: ['first_win'],
          levelStars: { '1': 3, '2': 2 },
        },
        {
          gameId: 'memory',
          currentLevel: 3,
          highScore: 500,
          stars: 9,
          achievements: [],
        },
      ];
      mockedApi.get.mockResolvedValue(mockProgress);

      const result = await getAllProgress();

      expect(mockedApi.get).toHaveBeenCalledWith('/game/progress');
      expect(result).toEqual(mockProgress);
      expect(result).toHaveLength(2);
      // Store should be updated
      expect(localStorage.getItem('userInfo')).toBeFalsy(); // No side effect on user
    });
  });

  describe('getGameProgress', () => {
    it('should fetch single game progress', async () => {
      const mockProgress = {
        gameId: 'gomoku',
        currentLevel: 5,
        highScore: 1000,
        stars: 15,
        achievements: ['first_win'],
      };
      mockedApi.get.mockResolvedValue(mockProgress);

      const result = await getGameProgress('gomoku');

      expect(mockedApi.get).toHaveBeenCalledWith('/game/progress/gomoku', undefined, {
        timeout: 2500,
      });
      expect(result).toEqual(mockProgress);
      expect(result.gameId).toBe('gomoku');
    });

    it('只给本请求 2.5s 短超时，不影响其它 get 接口', async () => {
      mockedApi.get.mockResolvedValue({ currentLevel: 1 });

      await getGameProgress('puzzle');

      expect(mockedApi.get).toHaveBeenCalledWith('/game/progress/puzzle', undefined, {
        timeout: 2500,
      });
    });
  });

  describe('updateGameProgress', () => {
    it('should post progress update and return result', async () => {
      const mockResult = {
        gameId: 'gomoku',
        currentLevel: 6,
        highScore: 1200,
        stars: 18,
        achievements: ['first_win', 'five_wins'],
        totalStars: 50,
        level: 6,
        newAchievements: [{ id: 'five_wins', name: 'Five Wins', icon: 'trophy.png' }],
      };
      mockedApi.post.mockResolvedValue(mockResult);

      const result = await updateGameProgress('gomoku', {
        level: 6,
        score: 1200,
        stars: 18,
        achievements: ['first_win', 'five_wins'],
      });

      expect(mockedApi.post).toHaveBeenCalledWith('/game/progress/gomoku', {
        level: 6,
        score: 1200,
        stars: 18,
        achievements: ['first_win', 'five_wins'],
      });
      expect(result).toEqual(mockResult);
      expect(result.totalStars).toBe(50);
      expect(result.newAchievements).toHaveLength(1);
    });

    it('should support partial updates', async () => {
      mockedApi.post.mockResolvedValue({
        gameId: 'memory',
        currentLevel: 3,
        highScore: 500,
        stars: 9,
        achievements: [],
        totalStars: 30,
        level: 3,
      });

      await updateGameProgress('memory', { level: 3 });

      expect(mockedApi.post).toHaveBeenCalledWith('/game/progress/memory', {
        level: 3,
      });
    });
  });

  describe('getLeaderboard', () => {
    it('should fetch leaderboard with default limit', async () => {
      const mockLeaderboard = [
        { userId: 1, nickname: 'Player 1', score: 1000 },
        { userId: 2, nickname: 'Player 2', score: 900 },
      ];
      mockedApi.get.mockResolvedValue(mockLeaderboard);

      const result = await getLeaderboard('gomoku');

      expect(mockedApi.get).toHaveBeenCalledWith('/game/leaderboard/gomoku', {
        limit: 50,
      });
      expect(result).toEqual(mockLeaderboard);
    });

    it('should fetch leaderboard with custom limit', async () => {
      mockedApi.get.mockResolvedValue([]);

      await getLeaderboard('memory', 10);

      expect(mockedApi.get).toHaveBeenCalledWith('/game/leaderboard/memory', {
        limit: 10,
      });
    });
  });

  describe('getDailyTask', () => {
    it('should fetch daily task info', async () => {
      const mockTask = {
        completedGames: 2,
        playedGames: ['gomoku', 'memory'],
        taskGoal: 3,
        rewardStars: 5,
        claimed: false,
      };
      mockedApi.get.mockResolvedValue(mockTask);

      const result = await getDailyTask();

      expect(mockedApi.get).toHaveBeenCalledWith('/game/daily-task');
      expect(result).toEqual(mockTask);
      expect(result.completedGames).toBe(2);
      expect(result.claimed).toBe(false);
    });

    it('should return task with no games played', async () => {
      const mockTask = {
        completedGames: 0,
        taskGoal: 3,
        rewardStars: 5,
        claimed: false,
      };
      mockedApi.get.mockResolvedValue(mockTask);

      const result = await getDailyTask();

      expect(result.completedGames).toBe(0);
      expect(result.playedGames).toBeUndefined();
    });

    it('传 timeoutMs 时只给本请求 2.5s 短超时（首页弱网下不拖住首屏）', async () => {
      mockedApi.get.mockResolvedValue({
        completedGames: 1,
        taskGoal: 3,
        rewardStars: 5,
        claimed: false,
      });

      const result = await getDailyTask(2500);

      expect(mockedApi.get).toHaveBeenCalledWith('/game/daily-task', undefined, {
        timeout: 2500,
      });
      expect(result.completedGames).toBe(1);
    });

    it('不传 timeoutMs 时调用形状与原来完全一致：只有 url 一个参数（走默认 10s）', async () => {
      mockedApi.get.mockResolvedValue({
        completedGames: 0,
        taskGoal: 3,
        rewardStars: 5,
        claimed: false,
      });

      await getDailyTask();

      expect(mockedApi.get).toHaveBeenCalledTimes(1);
      expect(mockedApi.get.mock.calls[0]).toHaveLength(1);
      expect(mockedApi.get.mock.calls[0][0]).toBe('/game/daily-task');
    });
  });

  describe('recordPlay', () => {
    it('should post play record and handle errors silently', async () => {
      mockedApi.post.mockResolvedValue({ success: true });

      recordPlay('gomoku');

      expect(mockedApi.post).toHaveBeenCalledWith('/user/play/gomoku');
    });

    it('should catch errors without throwing', async () => {
      mockedApi.post.mockRejectedValue(new Error('Network error'));

      expect(() => recordPlay('memory')).not.toThrow();
    });
  });

  describe('getLevelOverride', () => {
    it('should return override config when available', async () => {
      const mockOverride = {
        override: { timeLimit: 60, hintCount: 2 },
      };
      mockedApi.get.mockResolvedValue(mockOverride);

      const result = await getLevelOverride('gomoku', 5);

      expect(mockedApi.get).toHaveBeenCalledWith('/level/gomoku/5', undefined, {
        timeout: 2500,
      });
      expect(result).toEqual({ timeLimit: 60, hintCount: 2 });
    });

    it('should return null when no override', async () => {
      mockedApi.get.mockResolvedValue({ override: null });

      const result = await getLevelOverride('gomoku', 1);

      expect(result).toBeNull();
    });

    it('should return null on error', async () => {
      mockedApi.get.mockRejectedValue(new Error('Not found'));

      const result = await getLevelOverride('gomoku', 10);

      expect(result).toBeNull();
    });
  });

  describe('getAchievements', () => {
    it('should fetch achievement list', async () => {
      const mockAchievements = [
        {
          id: 'first_win',
          name: 'First Win',
          icon: 'trophy.png',
          desc: 'Win your first game',
          unlocked: true,
        },
        {
          id: 'ten_wins',
          name: 'Ten Wins',
          icon: 'medal.png',
          desc: 'Win 10 games',
          unlocked: false,
        },
      ];
      mockedApi.get.mockResolvedValue(mockAchievements);

      const result = await getAchievements();

      expect(mockedApi.get).toHaveBeenCalledWith('/game/achievements');
      expect(result).toEqual(mockAchievements);
      expect(result).toHaveLength(2);
      expect(result[0].unlocked).toBe(true);
      expect(result[1].unlocked).toBe(false);
    });
  });

  describe('syncOfflineProgress（离线回传，独立端点）', () => {
    it('POST /game/progress/:gameId/sync，带 5s 短超时，返回 5 字段进度', async () => {
      const resp = {
        gameId: 'puzzle',
        currentLevel: 6,
        highScore: 1200,
        stars: 2,
        levelStars: { '6': 2 },
      };
      mockedApi.post.mockResolvedValue(resp);

      const result = await syncOfflineProgress('puzzle', { level: 6, score: 1200, stars: 2 });

      expect(mockedApi.post).toHaveBeenCalledWith(
        '/game/progress/puzzle/sync',
        { level: 6, score: 1200, stars: 2 },
        { timeout: 5000 }
      );
      expect(result).toEqual(resp);
    });

    it('不复用 updateGameProgress：不写 gameStore、请求体不含 achievements/levelStars', async () => {
      mockedApi.post.mockResolvedValue({
        gameId: 'puzzle',
        currentLevel: 6,
        highScore: 1200,
        stars: 2,
      });

      await syncOfflineProgress('puzzle', { level: 6, score: 1200, stars: 2 });

      const body = mockedApi.post.mock.calls[0][1] as Record<string, unknown>;
      expect(body.achievements).toBeUndefined();
      expect(body.levelStars).toBeUndefined();
      expect(useGameStore().progressList).toHaveLength(0);
    });

    it('整组快照部分字段缺省时原样透传，不做逐字段补 max', async () => {
      mockedApi.post.mockResolvedValue({ gameId: 'memory' });

      await syncOfflineProgress('memory', { level: 3 });

      expect(mockedApi.post).toHaveBeenCalledWith(
        '/game/progress/memory/sync',
        { level: 3 },
        { timeout: 5000 }
      );
    });
  });
});
