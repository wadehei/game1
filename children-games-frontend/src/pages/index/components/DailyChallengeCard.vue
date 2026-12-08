<template>
  <div class="daily-challenge" :class="{ done }">
    <div class="dc-row dc-head">
      <span class="dc-title"><EmojiText text="🎯" /> 每日挑战</span>
      <span v-if="streak > 0" class="dc-streak">连续 {{ streak }} 天</span>
      <span v-if="done" class="dc-done"><EmojiText text="✅" /> 今天已完成</span>
    </div>

    <div class="dc-row dc-body">
      <span class="dc-desc"> 今天玩「{{ challenge.name }}」· {{ challenge.title }} </span>
      <button class="dc-btn" :class="{ again: done }" @click="$emit('start', challenge.gameId)">
        {{ done ? '再玩一次' : '▶ 去挑战' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmojiText from '@/components/EmojiText.vue';
import type { DailyChallenge } from '@/utils/dailyChallenge';

/**
 * 每日挑战卡（展示层）
 * - 每天一个游戏 + 一条特殊规则，人人相同；完成后当天不再计数，可重复游玩
 * - 与「每日任务」区分：任务是「玩够 N 个不同游戏」，挑战是「今天这一局有特殊规则」
 */
defineProps<{
  challenge: DailyChallenge;
  done: boolean;
  /** 连续完成天数（0 时不展示，避免新用户一进来就看到「连续 0 天」） */
  streak: number;
}>();

defineEmits<{
  start: [gameId: string];
}>();
</script>

<style scoped>
.daily-challenge {
  padding: 12px 14px;
  border-radius: 18px;
  margin-bottom: 16px;
  background: linear-gradient(135deg, #ede9fe 0%, #ffffff 100%);
  border: 2px solid #c4b5fd;
  animation: dcIn 0.4s ease backwards;
}

.daily-challenge.done {
  border-color: #b7e4c7;
  background: linear-gradient(135deg, #f1fbf4 0%, #ffffff 100%);
}

@keyframes dcIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.dc-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-width: 0;
}

.dc-body {
  margin-top: 6px;
}

.dc-title {
  font-size: 16px;
  font-weight: 800;
  color: #4c1d95;
  white-space: nowrap;
}

.dc-streak {
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(124, 58, 237, 0.12);
  color: #6d28d9;
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
}

.dc-done {
  margin-left: auto;
  color: #43a047;
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
}

.dc-desc {
  font-size: 13px;
  color: #555;
  min-width: 0;
}

.dc-btn {
  margin-left: auto;
  padding: 9px 12px;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%);
  box-shadow:
    inset 0 -2px 0 rgba(0, 0, 0, 0.18),
    0 4px 12px rgba(109, 40, 217, 0.35);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.15s ease;
}

/* 已完成时按钮降级为次要样式：行动号召已经完成过一次了 */
.dc-btn.again {
  background: #f1f2f7;
  color: #5b6070;
  box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.08);
}

.dc-btn:active {
  transform: scale(0.95);
}

@media (max-width: 380px) {
  .daily-challenge {
    padding: 10px 12px;
  }

  .dc-desc {
    font-size: 12px;
  }
}
</style>
