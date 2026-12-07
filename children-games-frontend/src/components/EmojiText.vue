<script lang="ts">
import { computed, defineComponent, h } from 'vue';
import { tokenize, type ArtEntry } from '@/utils/gameArt';

/**
 * 把文字里的 emoji 换成统一画风的插画。
 * - 有插画的 emoji → 内联 SVG，原 emoji 保留为屏幕阅读器可见的隐藏文字
 *   （textContent 不变，单测断言与读屏都不受影响）
 * - 没有插画的 → 原样显示
 * 插画尺寸跟随字号（1em），原来写在 emoji 上的 font-size 规则照旧生效。
 *
 * 用法：<EmojiText :text="'❤️'.repeat(3)" /> 或 <EmojiText :text="statusText" />
 */
const artNode = (art: ArtEntry, alt: string) =>
  h('span', { class: 'game-art' }, [
    h('svg', {
      viewBox: art.viewBox,
      'aria-hidden': 'true',
      focusable: 'false',
      innerHTML: art.svg,
    }),
    h('span', { class: 'game-art-alt' }, alt),
  ]);

export default defineComponent({
  name: 'EmojiText',
  props: {
    text: { type: [String, Number], default: '' },
    /** 插画的表情变体（如小怪兽的 monsterState） */
    variant: { type: String, default: undefined },
  },
  setup(props) {
    const tokens = computed(() => tokenize(String(props.text ?? ''), props.variant));
    return () => {
      const list = tokens.value;
      // 整串就是一个插画：根节点直接是插画，外面不再包一层
      if (list.length === 1 && list[0].art) return artNode(list[0].art, list[0].text);
      return h(
        'span',
        { class: 'emoji-text' },
        list.map((t) => (t.art ? artNode(t.art, t.text) : t.text))
      );
    };
  },
});
</script>

<style>
.game-art {
  position: relative;
  display: inline-flex;
  width: 1em;
  height: 1em;
  flex-shrink: 0;
  vertical-align: -0.125em;
}

.game-art > svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

/* 原 emoji：只给屏幕阅读器，视觉上不占位 */
.game-art-alt {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
