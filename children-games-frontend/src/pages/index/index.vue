<template>
  <div class="home-page">
    <div class="home-inner">
      <HomeHeader
        :user-info="userInfo"
        :total-stars="userInfo?.totalStars || 0"
        :star-pulse="starPulse"
        @click-avatar="goToProfiles"
        @toggle-settings="showSettings = !showSettings"
      />

      <HomeSettingsPanel
        :show="showSettings"
        :volume="volume"
        :theme-choice="themeChoice"
        :haptics-enabled="hapticsOn"
        @test-sound="testSound"
        @volume-change="onVolumeChange"
        @pick-theme="pickTheme"
        @toggle-haptics="toggleHaptics"
      />

      <ModeTabs :mode="homeMode" @select="pickMode" />

      <BattleModeEntry v-if="homeMode === 'battle'" @enter="goBattle" />

      <template v-else>
        <!-- 问候语：按时段换表情，给首页一点「有人跟你打招呼」的温度 -->
        <div class="greeting">
          <EmojiText class="greeting-emoji" :text="greeting.emoji" />
          <span class="greeting-text"
            >{{ greeting.hello }}，{{ userInfo?.nickname || '小朋友' }}！今天想玩点什么？</span
          >
        </div>

        <!-- 每日任务放在游戏网格上方：一进首页就能看到今天的小目标 -->
        <DailyTaskCard :task="dailyTask" :next-game="nextTaskGame" @go-game="goToGame" />

        <!-- 每日挑战：每天一个游戏 + 一条特殊规则，完成后当天可重复玩 -->
        <DailyChallengeCard
          :challenge="dailyChallenge"
          :done="dailyDone"
          :streak="dailyStreakDays"
          @start="startDailyChallenge"
        />

        <GameList
          :games="games"
          :get-level="getGameLevel"
          :get-stars="getGameStars"
          :get-score-text="getScoreText"
          @select-game="goToGame"
          @open-board="openBoard"
        />
      </template>

      <LeaderboardModal
        :show="!!boardGame"
        :game-id="boardGame?.id || ''"
        :game-name="boardGame?.name || ''"
        @close="boardGame = null"
      />

      <button class="feedback-entry" @click="goFeedback"><EmojiText text="💬" /> 意见反馈</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import EmojiText from '@/components/EmojiText.vue';
import { useUserStore } from '@/store/user';
import { useGameStore } from '@/store/game';
import { getUserInfo, logoutNotify } from '@/api/user';
import { getAllProgress, getDailyTask, type DailyTaskInfo } from '@/api/game';
import { soundManager } from '@/utils/sound';
import { formatScore } from '@/utils/gameMeta';
import { games } from '@/utils/gameCatalog';
import { gameRouteName, prefetchOnIdle } from '@/utils/prefetch';
import { flushOfflineProgress } from '@/utils/offlineProgressSync';
import { getThemeChoice, setTheme, type ThemeChoice } from '@/utils/theme';
import { haptic, isHapticsEnabled, setHapticsEnabled } from '@/utils/haptics';
import LeaderboardModal from '@/components/LeaderboardModal.vue';
import HomeHeader from './components/HomeHeader.vue';
import HomeSettingsPanel from './components/HomeSettingsPanel.vue';
import GameList from './components/GameList.vue';
import DailyTaskCard from './components/DailyTaskCard.vue';
import DailyChallengeCard from './components/DailyChallengeCard.vue';
import BattleModeEntry from './components/BattleModeEntry.vue';
import ModeTabs, { type HomeMode } from './components/ModeTabs.vue';
import { storage } from '@/utils/storage';
import { saveHallProgressSnapshot, readHallProgressSnapshot } from '@/utils/hallProgressSnapshot';
import {
  beginDailyChallenge,
  dailyChallengeFor,
  dailyDateKey,
  dailyStreak,
  isDailyDone,
} from '@/utils/dailyChallenge';

const router = useRouter();
const userStore = useUserStore();
const gameStore = useGameStore();

const userInfo = computed(() => userStore.userInfo);
const defaultDailyTask = (): DailyTaskInfo => ({
  completedGames: 0,
  playedGames: [],
  taskGoal: 3,
  rewardStars: 10,
  claimed: false,
});
const dailyTask = ref<DailyTaskInfo>(defaultDailyTask());

// 接口返回残缺数据（空值、字段缺失）时逐字段回退默认值，首页不会出现「NaN/」
const normalizeDailyTask = (raw: unknown): DailyTaskInfo => {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<DailyTaskInfo>;
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    completedGames: num(src.completedGames, 0),
    playedGames: Array.isArray(src.playedGames)
      ? src.playedGames.filter((g) => typeof g === 'string')
      : [],
    taskGoal: num(src.taskGoal, defaultDailyTask().taskGoal),
    rewardStars: num(src.rewardStars, defaultDailyTask().rewardStars),
    claimed: src.claimed === true,
  };
};

// 按时段打招呼（清晨/上午/中午/下午/夜晚）
const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return { hello: '夜深了', emoji: '🌙' };
  if (hour < 11) return { hello: '早上好', emoji: '🌞' };
  if (hour < 13) return { hello: '中午好', emoji: '🍱' };
  if (hour < 18) return { hello: '下午好', emoji: '🌤️' };
  return { hello: '晚上好', emoji: '🌆' };
});

// 任务未完成时，推荐今天还没玩过的第一个游戏
const nextTaskGame = computed(() => {
  const played = new Set(dailyTask.value.playedGames || []);
  return games.find((g) => !played.has(g.id)) || null;
});

// ── 每日挑战：每天一个游戏 + 一条特殊规则（内容与完成状态都在本地算）──
const dailyChallenge = ref(dailyChallengeFor(dailyDateKey()));
const dailyDone = ref(false);
const dailyStreakDays = ref(0);

const refreshDailyChallenge = () => {
  const key = dailyDateKey();
  dailyChallenge.value = dailyChallengeFor(key);
  dailyDone.value = isDailyDone(key);
  dailyStreakDays.value = dailyStreak(key);
};

const startDailyChallenge = (gameId: string) => {
  soundManager.playClick();
  haptic('light');
  beginDailyChallenge(dailyDateKey(), gameId);
  router.push(`/${gameId}`);
};

refreshDailyChallenge();

const starPulse = ref(false);
const boardGame = ref<{ id: string; name: string } | null>(null);
const openBoard = (id: string, name: string) => {
  boardGame.value = { id, name };
};

// 星星数变化时触发脉冲动画
watch(
  () => userInfo.value?.totalStars,
  () => {
    starPulse.value = true;
    setTimeout(() => {
      starPulse.value = false;
    }, 350);
  }
);

const getGameLevel = (gameId: string): number => {
  const progress = gameStore.getProgress(gameId);
  return progress?.currentLevel || 1;
};

// 卡片上的星星 = 当前关卡拿到的星级
const getGameStars = (gameId: string): number => {
  const progress = gameStore.getProgress(gameId);
  if (!progress) return 0;
  return Math.min(progress.levelStars?.[String(progress.currentLevel)] || 0, 3);
};

const getScoreText = (gameId: string): string => {
  const progress = gameStore.getProgress(gameId);
  const highScore = progress?.highScore || 0;
  if (!highScore) return '';
  return formatScore(gameId, highScore);
};

const goToProfiles = () => {
  soundManager.playClick();
  router.push('/profile');
};

const goToGame = (gameId: string) => {
  soundManager.playClick();
  haptic('light');
  router.push(`/${gameId}`);
};

const goFeedback = () => {
  soundManager.playClick();
  router.push('/feedback');
};

// ── 设置面板 ──
const showSettings = ref(false);
const volume = ref(0.6);
const onVolumeChange = (v: number) => {
  volume.value = v;
  soundManager.setVolume(v);
};
const testSound = () => soundManager.playSuccess();

// ── 震动反馈开关 ──
const hapticsOn = ref(isHapticsEnabled());
const toggleHaptics = () => {
  hapticsOn.value = !hapticsOn.value;
  setHapticsEnabled(hapticsOn.value);
  // 打开时震一下，让用户确认手感已开启
  if (hapticsOn.value) haptic('medium');
};

// ── 主题切换 ──
const themeChoice = ref<ThemeChoice>(getThemeChoice());
const pickTheme = (v: ThemeChoice) => {
  themeChoice.value = v;
  setTheme(v);
};

// ── 首页双入口：小朋友游戏 / 好友对战 ──
const MODE_KEY = 'home_mode';
const homeMode = ref<HomeMode>((storage.getItem(MODE_KEY) as HomeMode) || 'kids');
const pickMode = (m: HomeMode) => {
  homeMode.value = m;
  soundManager.playClick();
  try {
    storage.setItem(MODE_KEY, m);
  } catch {
    // ignore
  }
};

const goBattle = () => {
  soundManager.playClick();
  router.push('/battle');
};

/**
 * 空闲预取的候选顺序：玩过的（星星/关卡高的更可能被再点）> 目录靠前的
 * prefetchOnIdle 内部会去重并截断到 3 个
 */
const pickPrefetchTargets = (): string[] => {
  const played = [...gameStore.progressList]
    .filter((p) => games.some((g) => g.id === p.gameId))
    .sort((a, b) => b.stars - a.stars || b.currentLevel - a.currentLevel)
    .map((p) => gameRouteName(p.gameId));
  return [...played, ...games.map((g) => gameRouteName(g.id))];
};

onMounted(async () => {
  soundManager.init();
  volume.value = soundManager.getVolume();
  // 首屏先用上次联网的大厅快照渲染进度，避免弱网/离线干等 10s+ 才显示卡片数据。
  // 联网成功后 getAllProgress 会以云端为准覆盖；失败分支再读一次快照是幂等的，
  // 旧快照永远不会覆盖新进度。
  const cachedProgress = readHallProgressSnapshot();
  if (cachedProgress) gameStore.setProgress(cachedProgress);
  // 从游戏返回时组件会重建，但跨零点常驻的情况也要刷新一次挑战状态
  refreshDailyChallenge();
  // 空闲时先把最可能被点的 3 个游戏页 chunk 拉下来（弱网/省流自动跳过）
  prefetchOnIdle(pickPrefetchTargets());
  // 先验证用户登录状态（401/404 需跳转）
  try {
    await getUserInfo(2500);
  } catch (e: unknown) {
    const status = isAxiosError(e) ? e.response?.status : undefined;
    if (status === 401 || status === 404) {
      logoutNotify();
      userStore.logout();
      router.replace('/profiles');
      return;
    }
  }
  // 进度和每日任务互不依赖，并行请求减少等待时间。
  // 进度这一路先等离线回传结束再拉取（P3-FIX-01）：回传与拉取并发时，若服务端先读后写、
  // 且拉取响应晚到，下方 getAllProgress 的整表覆盖会把刚回传成功的新进度盖回旧值。
  // flushOfflineProgress 内部 single-flight：与 main.ts 的启动回传共享同一次，
  // 没有待回传成绩时只读两个本地键就返回。回传无论成败都继续拉取，不让进度受它影响。
  // 每日任务这一路保持原样，不等待回传。
  const [progressResult, dailyResult] = await Promise.allSettled([
    flushOfflineProgress()
      .catch(() => {
        // 回传失败：缓存与索引都保留，留待下次 online / 冷启动重试，这里继续拉取进度
      })
      .then(() => getAllProgress()),
    getDailyTask(2500),
  ]);
  if (progressResult.status === 'fulfilled') {
    // 云端成功：刷新大厅快照（联网后永远以云端为准，旧快照不会覆盖新进度）
    saveHallProgressSnapshot(progressResult.value);
  } else {
    // 弱网/离线：回填上次联网时的进度，避免大厅卡片全部显示 0 星 / 第 1 关
    const snapshot = readHallProgressSnapshot();
    if (snapshot) gameStore.setProgress(snapshot);
  }
  if (dailyResult.status === 'fulfilled') {
    dailyTask.value = normalizeDailyTask(dailyResult.value);
  }
});

function isAxiosError(e: unknown): e is { response?: { status?: number } } {
  return typeof e === 'object' && e !== null && 'isAxiosError' in e;
}
</script>

<style scoped>
/*
 * 首页底色：暖粉 → 奶油 → 淡蓝的柔和渐变，叠两团低饱和光斑，
 * 比原来的单色粉渐变更有层次，夜间主题会整体覆盖为深色。
 */
.home-page {
  min-height: 100vh;
  background:
    radial-gradient(900px 420px at 104% -6%, rgba(255, 170, 190, 0.5), transparent 70%),
    radial-gradient(760px 400px at -12% 14%, rgba(170, 200, 255, 0.45), transparent 70%),
    linear-gradient(180deg, #ffe9ec 0%, #fff4e9 42%, #eef3fb 100%);
  padding: 16px 20px 24px;
}

/* 宽屏下内容居中限宽，磁贴网格不会摊成一条细长带 */
.home-inner {
  position: relative;
  max-width: 1120px;
  margin: 0 auto;
}

.greeting {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 10px 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.78);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.05);
  animation: greetIn 0.4s ease backwards;
}

.greeting-emoji {
  font-size: 32px;
  line-height: 1;
  flex-shrink: 0;
  animation: wave 2.4s ease-in-out infinite;
  transform-origin: 70% 70%;
}

.greeting-text {
  font-size: 15px;
  font-weight: 600;
  color: #4a5568;
}

@keyframes greetIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes wave {
  0%,
  100% {
    transform: rotate(0deg);
  }
  20% {
    transform: rotate(-14deg);
  }
  40% {
    transform: rotate(0deg);
  }
  60% {
    transform: rotate(12deg);
  }
  80% {
    transform: rotate(0deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .greeting-emoji {
    animation: none;
  }
}

.feedback-entry {
  display: block;
  margin: 0 auto;
  border: none;
  background: transparent;
  color: #999;
  font-size: 13px;
  padding: 10px 16px;
  cursor: pointer;
}

.feedback-entry:active {
  color: #667eea;
}
</style>
