import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h, withDirectives } from 'vue';
import { vPress } from '../../directives/press';

const mountPress = (handler: (e: Event) => void) => {
  const Comp = defineComponent({
    setup() {
      return () =>
        withDirectives(h('button', { 'data-test': 'target' }, '按我'), [[vPress, handler]]);
    },
  });
  return mount(Comp).get('[data-test="target"]');
};

describe('v-press', () => {
  it('按下即触发一次', async () => {
    const spy = vi.fn();
    const el = mountPress(spy);

    await el.trigger('pointerdown');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('指针产生的兼容 click（detail>0）被忽略，不会双触发', async () => {
    const spy = vi.fn();
    const el = mountPress(spy);

    await el.trigger('pointerdown');
    el.element.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('键盘/辅助技术的 click（detail=0）正常放行', () => {
    const spy = vi.fn();
    const el = mountPress(spy);

    el.element.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('鼠标右键不触发', () => {
    const spy = vi.fn();
    const el = mountPress(spy);

    const event = new MouseEvent('pointerdown', { bubbles: true, button: 2 });
    Object.defineProperty(event, 'pointerType', { value: 'mouse' });
    el.element.dispatchEvent(event);

    expect(spy).not.toHaveBeenCalled();
  });
});
