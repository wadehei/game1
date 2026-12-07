<template>
  <div class="game-header" :class="headerClass">
    <button class="back-btn icon-btn" type="button" aria-label="返回" @click="$emit('goBack')">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>

    <div class="header-items">
      <div v-for="(item, index) in items" :key="item.label" class="header-item">
        <span class="label">{{ item.label }}</span>
        <!-- 数值里的 emoji（如生命 ❤️❤️❤️）由 EmojiText 换成统一插画，文字数字原样输出 -->
        <span
          v-if="index === 0 && levelSelectable"
          class="value value-clickable"
          :class="item.valueClass"
          title="点击选择关卡"
          @click="$emit('selectLevel')"
          ><EmojiText :text="item.value"
        /></span>
        <span v-else class="value" :class="item.valueClass"><EmojiText :text="item.value" /></span>
      </div>
    </div>

    <div class="header-actions">
      <slot name="actions"></slot>
      <button
        class="sound-btn icon-btn"
        type="button"
        :aria-label="muted ? '打开声音' : '关闭声音'"
        :title="muted ? '打开声音' : '关闭声音'"
        @click="$emit('toggleSound')"
      >
        <svg
          v-if="muted"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
          <path d="M16 9.5l5 5M21 9.5l-5 5" />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18.2 6.5a8 8 0 0 1 0 11" />
        </svg>
      </button>
      <!-- PauseMenu 的悬浮暂停钮会自动停靠到这里（见 PauseMenu.vue） -->
      <span class="pause-slot"></span>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmojiText from '@/components/EmojiText.vue';

interface HeaderItem {
  label: string;
  value: string | number;
  valueClass?: string;
}

defineProps<{
  items: HeaderItem[];
  muted: boolean;
  headerClass?: string;
  /** 首个（关卡）数据可点击，弹出选关 */
  levelSelectable?: boolean;
}>();

defineEmits<{
  toggleSound: [];
  goBack: [];
  selectLevel: [];
}>();
</script>

<style scoped>
/*
 * 统一游戏顶栏：[返回] [数据项…] [3D 切换] [声音] [暂停]
 * 自带一套磨砂白默认主题（浅色游戏页零配置可用），
 * 深色/彩色页面通过 headerClass + :deep() 覆盖背景与文字色。
 */
.game-header {
  --gh-btn-size: 36px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 18px;
  position: relative;
  box-sizing: border-box;
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.1);
  color: #2f3c55;
}

.header-items {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(6px, 2.6vw, 16px);
}

.header-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 48px;
  white-space: nowrap;
}

.label {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.1;
  margin-bottom: 3px;
  color: rgba(47, 60, 85, 0.62);
}

.value {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

/* 数值里的插画（红心等）：画布四周留白，放大 1.25 倍与数字等高 */
.value :deep(.game-art) {
  font-size: 1.25em;
}

/* 关卡值 = 选关入口：做成小胶囊，孩子/家长一眼看出能点 */
.value-clickable {
  cursor: pointer;
  padding: 1px 8px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.07);
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.value-clickable:active {
  transform: scale(0.94);
  background: rgba(0, 0, 0, 0.14);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* 停靠槽自身不占盒：停靠进来的暂停钮直接参与右侧按钮排布 */
.pause-slot {
  display: contents;
}

.icon-btn {
  position: relative;
  flex-shrink: 0;
  width: var(--gh-btn-size);
  height: var(--gh-btn-size);
  padding: 0;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 50%;
  background: rgba(47, 60, 85, 0.08);
  color: inherit;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.icon-btn svg {
  width: 20px;
  height: 20px;
  display: block;
}

/* 视觉 36px、触控热区扩到 46px（伪元素不拦截点击，仍落在按钮上） */
.icon-btn::after {
  content: '';
  position: absolute;
  inset: -5px;
  border-radius: 50%;
}

.icon-btn:hover {
  background: rgba(47, 60, 85, 0.16);
}

.icon-btn:active {
  transform: scale(0.88);
}

/* Responsive：窄屏收紧间距与字号，保证 4 个数据项 + 3 个按钮也不换行不重叠 */
@media (max-width: 480px) {
  .game-header {
    --gh-btn-size: 34px;
    padding: 8px 10px;
    gap: 8px;
    border-radius: 16px;
  }

  .header-items {
    gap: 6px;
  }

  .header-item {
    min-width: 0;
  }

  .label {
    font-size: 11px;
  }

  .value {
    font-size: 17px;
  }

  .header-actions {
    gap: 6px;
  }

  .icon-btn svg {
    width: 18px;
    height: 18px;
  }
}

@media (max-width: 380px) {
  .game-header {
    --gh-btn-size: 32px;
    padding: 8px;
    gap: 6px;
  }

  .header-items {
    gap: 4px;
  }

  .label {
    font-size: 10px;
  }

  .value {
    font-size: 16px;
  }
}
</style>
