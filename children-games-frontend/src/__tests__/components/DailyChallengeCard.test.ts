/**
 * 每日挑战卡单测
 * 覆盖：规则文案 / 完成态 / 连续天数不显示 0 / 点击发起挑战
 */
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import DailyChallengeCard from '@/pages/index/components/DailyChallengeCard.vue';
import { dailyChallengeFor } from '@/utils/dailyChallenge';

const challenge = dailyChallengeFor('2026-12-08');

const mountCard = (overrides: Record<string, unknown> = {}) =>
  mount(DailyChallengeCard, {
    props: { challenge, done: false, streak: 0, ...overrides },
  });

describe('DailyChallengeCard', () => {
  it('展示今日游戏与规则', () => {
    const wrapper = mountCard();
    const desc = wrapper.find('.dc-desc').text();
    expect(desc).toContain(challenge.name);
    expect(desc).toContain(challenge.title);
  });

  it('连续 0 天时不展示连续标签', () => {
    const wrapper = mountCard({ streak: 0 });
    expect(wrapper.find('.dc-streak').exists()).toBe(false);
  });

  it('有连续天数时展示', () => {
    const wrapper = mountCard({ streak: 4 });
    expect(wrapper.find('.dc-streak').text()).toContain('连续 4 天');
  });

  it('未完成时按钮是「去挑战」', () => {
    const wrapper = mountCard();
    expect(wrapper.find('.dc-btn').text()).toContain('去挑战');
    expect(wrapper.find('.dc-done').exists()).toBe(false);
  });

  it('已完成时显示完成态，按钮变为「再玩一次」', () => {
    const wrapper = mountCard({ done: true });
    expect(wrapper.find('.dc-done').exists()).toBe(true);
    expect(wrapper.find('.dc-btn').text()).toContain('再玩一次');
    expect(wrapper.find('.daily-challenge').classes()).toContain('done');
  });

  it('点击按钮抛出游戏 id', async () => {
    const wrapper = mountCard();
    await wrapper.find('.dc-btn').trigger('click');
    expect(wrapper.emitted('start')?.[0]).toEqual([challenge.gameId]);
  });
});
