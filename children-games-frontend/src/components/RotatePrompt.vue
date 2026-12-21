<template>
  <div v-if="show" class="rotate-overlay">
    <div class="rotate-content">
      <div class="rotate-phone" aria-hidden="true"><span class="rotate-screen"></span></div>
      <div>
        <div class="rotate-title">把手机竖过来</div>
        <div class="rotate-desc">这个游戏要竖着玩哦～</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// 横屏提示：显隐由 useRotatePrompt 决定（只按竖屏设计的游戏页 + 横屏手机）。
// 显隐不用 <transition>（后台标签页 rAF 停摆会冻在 enter-from），v-if 同步卸载 + 纯 CSS animation
defineProps<{
  show: boolean;
}>();
</script>

<style scoped>
.rotate-overlay {
  position: fixed;
  inset: 0;
  /* 盖在游戏页自己的弹层（开始门 1200、结算 1001）之上，让路给 toast / 确认框 */
  z-index: 2000;
  background: linear-gradient(180deg, #4a7fd4 0%, #2c4f96 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: rotateFadeIn 0.3s ease;
}

@keyframes rotateFadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.rotate-content {
  display: flex;
  align-items: center;
  gap: 28px;
  padding: 24px 48px;
  color: #fff;
  text-align: left;
}

/* 用 CSS 画的手机（各平台 emoji 长相不一）：从横着转到竖着，停一会儿再演示一遍 */
.rotate-phone {
  position: relative;
  flex-shrink: 0;
  width: 58px;
  height: 100px;
  border: 4px solid #fff;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.12);
  animation: phoneTurn 2.6s ease-in-out infinite;
}

.rotate-screen {
  position: absolute;
  inset: 10px 5px 12px;
  border-radius: 4px;
  background: linear-gradient(180deg, #ffd66b 0%, #ff9f6b 100%);
}

@keyframes phoneTurn {
  0%,
  28% {
    transform: rotate(90deg);
  }
  60%,
  100% {
    transform: rotate(0deg);
  }
}

.rotate-title {
  font-size: 26px;
  font-weight: bold;
}

.rotate-desc {
  margin-top: 8px;
  font-size: 16px;
  color: rgba(255, 255, 255, 0.85);
}
</style>
