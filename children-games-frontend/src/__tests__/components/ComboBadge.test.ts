/**
 * 连击徽章单测
 * 覆盖：阈值门控 / 文案 / 自动隐藏 / 连击回落
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import ComboBadge from '@/components/ComboBadge.vue';

describe('ComboBadge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('未达阈值不渲染', () => {
    const wrapper = mount(ComboBadge, { props: { count: 2 } });
    expect(wrapper.find('.combo-badge').exists()).toBe(false);
  });

  it('达到阈值渲染 ×N 连击', () => {
    const wrapper = mount(ComboBadge, { props: { count: 3 } });
    expect(wrapper.find('.combo-badge').exists()).toBe(true);
    expect(wrapper.find('.combo-text').text()).toBe('×3 连击');
  });

  it('可自定义阈值', () => {
    const wrapper = mount(ComboBadge, { props: { count: 2, min: 2 } });
    expect(wrapper.find('.combo-badge').exists()).toBe(true);
  });

  it('连击数回落后徽章消失', async () => {
    const wrapper = mount(ComboBadge, { props: { count: 4 } });
    expect(wrapper.find('.combo-badge').exists()).toBe(true);
    await wrapper.setProps({ count: 0 });
    expect(wrapper.find('.combo-badge').exists()).toBe(false);
  });

  it('autoHideMs>0 时在最后一次连击后自动隐藏', async () => {
    const wrapper = mount(ComboBadge, { props: { count: 3, autoHideMs: 1500 } });
    expect(wrapper.find('.combo-badge').exists()).toBe(true);

    vi.advanceTimersByTime(1499);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.combo-badge').exists()).toBe(true);

    vi.advanceTimersByTime(1);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.combo-badge').exists()).toBe(false);
  });

  it('默认不自动隐藏', async () => {
    const wrapper = mount(ComboBadge, { props: { count: 5 } });
    vi.advanceTimersByTime(60_000);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.combo-badge').exists()).toBe(true);
  });

  it('自动隐藏倒计时按最后一次连击重算', async () => {
    const wrapper = mount(ComboBadge, { props: { count: 3, autoHideMs: 1500 } });
    vi.advanceTimersByTime(1000);
    await wrapper.setProps({ count: 4 }); // 又打中一次 → 计时重来
    vi.advanceTimersByTime(1000);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.combo-badge').exists()).toBe(true);
    vi.advanceTimersByTime(500);
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.combo-badge').exists()).toBe(false);
  });
});
