<template>
  <div class="daily-task card" :class="{ done: task.claimed }">
    <div class="task-header">
      <span class="task-title">📋 每日任务</span>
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
    </div>
    <div class="task-content">
      <span class="task-desc">今天完成 {{ task.taskGoal }} 个不同的游戏</span>
      <div class="task-reward">
        <template v-if="task.claimed">
          <span class="reward-claimed">✅ 已完成</span>
        </template>
        <template v-else>
          <span>奖励: </span>
          <span class="reward-num">+{{ task.rewardStars }} ⭐</span>
        </template>
      </div>
    </div>
    <!-- 智能引导：任务未完成时，直接跳到今天还没玩过的游戏 -->
    <button
      v-if="!task.claimed && nextGame"
      class="task-go-btn"
      @click="$emit('goGame', nextGame.id)"
    >
      ▶ 去玩「{{ nextGame.name }}」
    </button>
  </div>
</template>

<script setup lang="ts">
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
 * 每日任务条：两行紧凑布局（标题+进度 / 说明+按钮），
 * 放在游戏网格上方也只占约 80px，一进首页就能看到今天的小目标。
 */
.daily-task {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    'header reward'
    'desc go';
  column-gap: 12px;
  row-gap: 8px;
  align-items: center;
  background: linear-gradient(135deg, #fffbea 0%, #ffffff 100%);
  border: 2px dashed #ffd166;
  padding: 14px 16px;
  border-radius: 18px;
  margin-bottom: 16px;
  animation: taskIn 0.4s ease backwards;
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

.task-header {
  grid-area: header;
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.task-title {
  font-size: 16px;
  font-weight: 800;
  color: #333;
}

.task-progress {
  font-size: 14px;
  font-weight: 800;
  color: #ff6b6b;
  font-variant-numeric: tabular-nums;
}

/* 进度圆点：玩满一个游戏点亮一颗 */
.task-dots {
  display: inline-flex;
  gap: 4px;
  align-items: center;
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

.task-content {
  display: contents;
}

.task-desc {
  grid-area: desc;
  font-size: 13px;
  color: #777;
  min-width: 0;
}

.task-reward {
  grid-area: reward;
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
  grid-area: go;
  padding: 9px 14px;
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
</style>
