import type { Directive } from 'vue';

/**
 * v-press —— 按下即响应
 *
 * 背景：游戏里的主操作原先都挂在 `@click`，触屏上要等手指抬起才触发，
 * 点按到画面变化之间白等 50~80ms，孩子会觉得「不跟手」。
 *
 * 行为：
 * - pointerdown（手指/鼠标按下）立刻执行
 * - click 只在 `event.detail === 0`（键盘 Enter/Space、辅助技术）时执行，
 *   指针产生的兼容 click 直接跳过，避免一次点按触发两次
 *
 * 用法：
 * ```vue
 * <button v-press="() => onFlip(i)">…</button>
 * ```
 * 元素是 button 时键盘天然可用；div 需要自己加 tabindex + keydown.enter。
 */

type PressHandler = (event: Event) => void;

interface PressElement extends HTMLElement {
  __pressHandler?: PressHandler;
}

export const vPress: Directive<PressElement, PressHandler> = {
  mounted(el, binding) {
    el.__pressHandler = binding.value;

    el.addEventListener(
      'pointerdown',
      (event: PointerEvent) => {
        // 鼠标只认左键；触摸/手写笔直接放行
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        el.__pressHandler?.(event);
      },
      { passive: true }
    );

    el.addEventListener('click', (event: MouseEvent) => {
      // detail === 0：键盘或辅助技术触发，没有 pointerdown 前奏，需要放行
      if (event.detail !== 0) return;
      el.__pressHandler?.(event);
    });
  },

  updated(el, binding) {
    el.__pressHandler = binding.value;
  },
};
