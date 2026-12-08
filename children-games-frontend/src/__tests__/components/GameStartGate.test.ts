import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import GameStartGate from '@/components/GameStartGate.vue';

vi.mock('@/utils/sound', () => ({
  soundManager: {
    playWhoosh: vi.fn(),
  },
}));

vi.mock('@/utils/haptics', () => ({
  haptic: vi.fn(),
}));

import { soundManager } from '@/utils/sound';
import { haptic } from '@/utils/haptics';

describe('GameStartGate', () => {
  it('show=true 时渲染图标、标题与大开始按钮', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🐹', title: '第 1 关' },
    });
    expect(wrapper.find('.start-gate').exists()).toBe(true);
    expect(wrapper.find('.gate-icon').text()).toBe('🐹');
    expect(wrapper.find('.gate-title').text()).toBe('第 1 关');
    expect(wrapper.find('.gate-btn').text()).toContain('开始');
  });

  it('show=false 时整个门不渲染（v-if 同步卸载）', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: false, icon: '🃏' },
    });
    expect(wrapper.find('.start-gate').exists()).toBe(false);
  });

  it('点击开始：播 whoosh + 震动 + emit begin', async () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🍎', title: '第 2 关' },
    });
    await wrapper.find('.gate-btn').trigger('click');
    expect(soundManager.playWhoosh).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('medium');
    expect(wrapper.emitted('begin')).toHaveLength(1);
  });

  it('show=false 时点击不产生任何效果（组件未渲染，防御性检查 onBegin）', async () => {
    const wrapper = mount(GameStartGate, {
      props: { show: false, icon: '🍎' },
    });
    // 组件未渲染无法点击，直接验证 onBegin 的守卫分支：经 vm 调用不应 emit
    await (wrapper.vm as unknown as { onBegin: () => void }).onBegin();
    expect(wrapper.emitted('begin')).toBeUndefined();
  });

  it('默认提示语渲染', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🧩' },
    });
    expect(wrapper.find('.gate-hint').text()).toContain('开始');
  });

  it('传 game 时显示该游戏的一句话目标', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🃏', game: 'memory' },
    });
    expect(wrapper.find('.gate-goal').text()).toContain('配对');
  });

  it('传 goal 时优先用显式文案', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🃏', game: 'memory', goal: '本关只要配 4 对' },
    });
    expect(wrapper.find('.gate-goal').text()).toBe('本关只要配 4 对');
  });

  it('未传 game/goal 时不渲染目标行（不留空白占位）', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🧩' },
    });
    expect(wrapper.find('.gate-goal').exists()).toBe(false);
  });

  it('未知 game id 同样不渲染目标行', () => {
    const wrapper = mount(GameStartGate, {
      props: { show: true, icon: '🧩', game: 'not-a-game' },
    });
    expect(wrapper.find('.gate-goal').exists()).toBe(false);
  });
});
