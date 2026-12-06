<template>
  <div v-if="show" class="level-modal" @click.self="$emit('close')">
    <div class="level-content">
      <div class="level-title">🎯 选择关卡</div>
      <div class="level-hint">已解锁 1 ~ {{ maxLevel }} 关</div>
      <div class="level-stepper">
        <button class="step-btn" :disabled="selected <= 1" @click="change(-1)">−</button>
        <div class="level-num">{{ selected }}</div>
        <button class="step-btn" :disabled="selected >= maxLevel" @click="change(1)">+</button>
      </div>
      <div class="level-btns">
        <button class="btn-cancel" @click="$emit('close')">取消</button>
        <button class="btn-start" @click="$emit('select', selected)">开始！</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{
  show: boolean;
  maxLevel: number;
  current: number;
}>();

defineEmits<{
  close: [];
  select: [level: number];
}>();

const selected = ref(props.current);

watch(
  () => props.show,
  (visible) => {
    if (visible) {
      selected.value = props.current;
    }
  }
);

const change = (delta: number) => {
  selected.value = Math.max(1, Math.min(props.maxLevel, selected.value + delta));
};
</script>

<style scoped>
.level-modal {
  position: fixed;
  inset: 0;
  background: rgba(24, 20, 48, 0.58);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 150;
  animation: levelFadeIn 0.25s ease;
}

@keyframes levelFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* 与结算/暂停弹层同一套视觉：暖白卡 + 立体实体按键 */
.level-content {
  background: linear-gradient(180deg, #fffdf5 0%, #ffffff 100%);
  border-radius: 28px;
  padding: 28px 24px 22px;
  text-align: center;
  width: 100%;
  max-width: 320px;
  box-shadow:
    0 24px 60px rgba(0, 0, 0, 0.3),
    0 0 0 1px rgba(255, 255, 255, 0.7);
  animation: levelBounceIn 0.4s cubic-bezier(0.68, -0.55, 0.265, 1.55);
}

@keyframes levelBounceIn {
  from {
    transform: scale(0.5);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.level-title {
  font-size: 22px;
  font-weight: 800;
  color: #2f3148;
}

.level-hint {
  font-size: 13px;
  color: #9aa0b4;
  margin-top: 6px;
}

.level-stepper {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 22px;
  margin: 24px 0;
}

.step-btn {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  border: none;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  font-size: 32px;
  font-weight: bold;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.18),
    0 8px 16px rgba(102, 126, 234, 0.4);
  -webkit-tap-highlight-color: transparent;
  cursor: pointer;
  transition:
    transform 0.12s ease,
    opacity 0.12s ease;
  touch-action: manipulation;
}

.step-btn:active {
  transform: scale(0.9);
}

.step-btn:disabled {
  opacity: 0.3;
  cursor: default;
}

.level-num {
  font-size: 48px;
  font-weight: 800;
  color: #2f3148;
  min-width: 112px;
  padding: 6px 18px;
  background: #f4f5fb;
  border-radius: 20px;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.level-btns {
  display: flex;
  gap: 12px;
}

.btn-cancel,
.btn-start {
  flex: 1;
  min-height: 50px;
  padding: 12px;
  border-radius: 18px;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 1px;
  border: none;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    filter 0.15s ease;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

.btn-cancel {
  background: #f1f2f7;
  color: #5b6070;
  box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.08);
}

/* 主按钮用偏深的绿：白字对比度达标（原来的浅绿渐变白字几乎看不清） */
.btn-start {
  background: linear-gradient(135deg, #3bbf6e 0%, #1fa25a 100%);
  color: #fff;
  box-shadow:
    inset 0 -3px 0 rgba(0, 0, 0, 0.18),
    0 8px 18px rgba(49, 180, 110, 0.4);
}

.btn-cancel:active,
.btn-start:active {
  transform: scale(0.95);
}
</style>
