<template>
  <div class="daily-task card" :class="{ done: task.claimed }">
    <!-- 第一行：标题 + 进度 + 圆点 + 奖励；窄到放不下时奖励整体换行，不挤压标题 -->
    <div class="task-row task-head">
      <span class="task-title"><EmojiText text="📋" /> 每日任务</span>
      <!-- 进度封顶显示到目标值：完成后服务器仍会继续计数，避免出现「6/3」 -->
      <span class="task-progress"
        >{{ Math.min(task.completedGames, task.taskGoal) }}/{{ task.taskGoal }}</span
      >
      <span class="task-dots" aria-hidden="true">
        <i
          v-for="n in Math.max(task.taskGoal, 1)"
          :key="n"
          class="task-dot"
          :class="{ filled: n <= task.completedGames }"
        ></i>
      </span>
      <div class="task-reward">
        <template v-if="task.claimed">
          <span class="reward-claimed"><EmojiText text="✅" /> 已完成</span>
        </template>
        <template v-else>
          <span>奖励: </span>
          <span class="reward-num">+{{ task.rewardStars }} <EmojiText text="⭐" /></span>
        </template>
      </div>
    </div>
    <!-- 第二行：说明 + 「去玩」按钮（智能引导：任务未完成时，直接跳到今天还没玩过的游戏） -->
    <div class="task-row task-body">
      <span class="task-desc">今天完成 {{ task.taskGoal }} 个不同的游戏</span>
      <button
        v-if="!task.claimed && nextGame"
        class="task-go-btn"
        @click="$emit('goGame', nextGame.id)"
      >
        ▶ 去玩「{{ nextGame.name }}」
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmojiText from '@/components/EmojiText.vue';
import { type DailyTaskInfo } from '@/api/game';
import { type GameCatalogItem } from '@/utils/gameCatalog';

defineProps<{
  task: DailyTaskInfo;
  nextGame: GameCatalogItem | null;
}>();

defineEmits<{
  goGame: [gameId: string];
}>();
</script>

<style scoped>
/*
 * 每日任务条：两行紧凑布局（标题+进度+奖励 / 说明+去玩按钮），
 * 放在游戏网格上方也只占约 90px，一进首页就能看到今天的小目标。
 * 用 flex 行而不是 grid 列：grid 的列宽会被「去玩」按钮撑到最宽，把标题挤成两行。
 */
.daily-task {
  background: linear-gradient(135deg, #fffbea 0%, #ffffff 100%);
  border: 2px dashed #ffd166;
  padding: 12px 14px;
  border-radius: 18px;
  margin-bottom: 16px;
  animation: taskIn 0.4s ease backwards;
}

/* 每行独立排布，放不下的部分整体换行，绝不把文字挤成两行 */
.task-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-width: 0;
}

.task-body {
  margin-top: 6px;
}

.daily-task.done {
  border-color: #b7e4c7;
  background: linear-gradient(135deg, #f1fbf4 0%, #ffffff 100%);
}

@keyframes taskIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.task-title {
  font-size: 16px;
  font-weight: 800;
  color: #333;
  white-space: nowrap;
}

.task-progress {
  font-size: 14px;
  font-weight: 800;
  color: #ff6b6b;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* 进度圆点：玩满一个游戏点亮一颗 */
.task-dots {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
}

.task-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f1d9a8;
  transition: background-color 0.3s;
}

.task-dot.filled {
  background: #ff9f43;
  box-shadow: 0 0 6px rgba(255, 159, 67, 0.7);
}

.task-desc {
  font-size: 13px;
  color: #777;
  min-width: 0;
}

.task-reward {
  margin-left: auto;
  font-size: 14px;
  font-weight: 600;
  color: #777;
  white-space: nowrap;
}

.reward-num {
  color: #d98200; /* 对比度修复：原 #ffb347 */
  font-weight: 800;
}

.reward-claimed {
  color: #43a047;
  font-weight: 800;
}

.task-go-btn {
  margin-left: auto;
  padding: 9px 12px;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  box-shadow:
    inset 0 -2px 0 rgba(0, 0, 0, 0.18),
    0 4px 12px rgba(102, 126, 234, 0.35);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.15s ease;
}

.task-go-btn:active {
  transform: scale(0.95);
}

/* 窄屏（≤380px，如 360 宽的安卓）：收紧内边距与说明字号，让说明与按钮仍同行 */
@media (max-width: 380px) {
  .daily-task {
    padding: 10px 12px;
  }

  .task-desc {
    font-size: 12px;
  }
}
</style>
