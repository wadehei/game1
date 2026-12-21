<template>
  <div class="game-list">
    <div
      v-for="(game, idx) in games"
      :key="game.id"
      class="game-card"
      :style="{ background: game.bgColor, animationDelay: `${Math.min(idx, 8) * 0.05}s` }"
      role="button"
      tabindex="0"
      @click="$emit('selectGame', game.id)"
      @keydown.enter="$emit('selectGame', game.id)"
      @pointerenter="prefetchGame(game.id)"
      @pointerdown="prefetchGame(game.id)"
      @focus="prefetchGame(game.id)"
    >
      <div class="game-icon" :class="{ 'icon-light': game.lightIcon }">
        <img :src="game.icon" :alt="game.name" class="icon-image" loading="lazy" />
      </div>
      <div class="game-name">
        {{ game.name }}
        <span v-if="has3dVersion(game.id)" class="badge3d">3D</span>
      </div>
      <div class="game-stars">
        <EmojiText
          v-for="i in 3"
          :key="i"
          class="star"
          :class="{ active: i <= getStars(game.id) }"
          text="⭐"
        />
      </div>
      <div class="game-progress">
        <div class="progress-bar">
          <div
            class="progress-fill"
            :style="{
              width: `${Math.min((getLevel(game.id) / game.totalLevels) * 100, 100)}%`,
            }"
          />
        </div>
        <span class="progress-text">
          关卡 {{ getLevel(game.id) }}/{{ game.totalLevels
          }}<template v-if="getScoreText(game.id)"> · {{ getScoreText(game.id) }}</template>
        </span>
      </div>
      <button class="board-btn" @click.stop="$emit('openBoard', game.id, game.name)">
        <EmojiText text="🏆" /> 排行
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmojiText from '@/components/EmojiText.vue';
import { type GameCatalogItem } from '@/utils/gameCatalog';
import { has3dVersion } from '@/utils/games3d';
import { prefetchGame } from '@/utils/prefetch';

defineProps<{
  games: readonly GameCatalogItem[];
  getLevel: (gameId: string) => number;
  getStars: (gameId: string) => number;
  getScoreText: (gameId: string) => string;
}>();

defineEmits<{
  selectGame: [gameId: string];
  openBoard: [gameId: string, gameName: string];
}>();
</script>

<style scoped>
/*
 * 游戏磁贴网格：手机两列、宽屏自动铺满。
 * 比单列列表少约 1/4 滚动距离，大图标 + 大色块更像「游戏机主界面」。
 */
.game-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}

.game-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 14px 10px 12px;
  border-radius: 22px;
  box-shadow:
    0 8px 20px rgba(0, 0, 0, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  overflow: hidden;
  transition:
    transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1),
    box-shadow 0.18s ease;
  animation: cardIn 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
}

/* 顶部一层柔光，让纯色渐变有「果冻」质感 */
.game-card::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 58%;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0));
  pointer-events: none;
}

.game-card:hover {
  transform: translateY(-3px) scale(1.02);
  box-shadow: 0 14px 28px rgba(0, 0, 0, 0.16);
}

/* 按下时缩小回弹（比放大更符合「按下去」的直觉） */
.game-card:active {
  transform: scale(0.95);
}

.game-card:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 2px;
}

@keyframes cardIn {
  from {
    transform: translateY(24px) scale(0.92);
    opacity: 0;
  }
  to {
    transform: translateY(0) scale(1);
    opacity: 1;
  }
}

.game-icon {
  width: 68px;
  height: 68px;
  background: rgba(255, 255, 255, 0.94);
  border-radius: 24px;
  display: grid;
  place-items: center;
  box-shadow:
    0 6px 14px rgba(0, 0, 0, 0.16),
    inset 0 -3px 0 rgba(0, 0, 0, 0.06);
  margin-bottom: 8px;
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
}

/* 白色线稿图标：改用深色半透明底座，否则在白底上不可见 */
.game-icon.icon-light {
  background: rgba(0, 0, 0, 0.2);
  box-shadow:
    inset 0 0 0 2px rgba(255, 255, 255, 0.4),
    0 6px 14px rgba(0, 0, 0, 0.16);
}

.game-card:hover .game-icon {
  transform: scale(1.08) rotate(-4deg);
}

.icon-image {
  width: 50px;
  height: 50px;
  object-fit: contain;
}

.game-name {
  font-size: 16px;
  font-weight: 800;
  color: #fff;
  text-align: center;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.game-stars {
  display: flex;
  gap: 2px;
  margin-bottom: 6px;
}

.star {
  font-size: 17px;
  line-height: 1;
  opacity: 0.4;
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.star.active {
  opacity: 1;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2));
}

.game-progress {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.progress-bar {
  width: 78%;
  height: 6px;
  background: rgba(255, 255, 255, 0.34);
  border-radius: 999px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: #fff;
  border-radius: inherit;
  box-shadow: 0 0 6px rgba(255, 255, 255, 0.7);
  transition: width 0.4s ease;
}

.progress-text {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.95);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  text-align: center;
  line-height: 1.2;
}

.badge3d {
  display: inline-block;
  margin-left: 4px;
  padding: 1px 6px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.3);
  font-size: 10px;
  font-weight: bold;
  color: #fff;
  vertical-align: middle;
  transform: translateY(-1px);
}

.board-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  border: none;
  background: rgba(255, 255, 255, 0.3);
  color: #fff;
  font-size: 12px;
  font-weight: bold;
  padding: 5px 10px;
  border-radius: 999px;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.board-btn:hover {
  background: rgba(255, 255, 255, 0.45);
}

.board-btn:active {
  transform: scale(0.9);
  background: rgba(255, 255, 255, 0.55);
}

@media (max-width: 340px) {
  .game-list {
    grid-template-columns: 1fr;
  }
}
</style>
