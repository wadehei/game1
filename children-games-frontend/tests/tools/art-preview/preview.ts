/**
 * 插画样张页（开发工具，不是测试）。
 *
 * 用法：先起前端 `npm run dev`，再任选其一
 *   - 全量样张截图：node tests/tools/art-preview/shot.mjs <输出目录>
 *   - 指定几张放大看：node tests/tools/art-preview/shot.mjs <输出目录> --zoom=🐹,⭐
 *   - 浏览器直接看：http://localhost:8080/tests/tools/art-preview/index.html
 *     可选参数 ?q=过滤词 &bg=white|dark|tint &e=🐹,⭐（只看这几张并放大）&variant=happy
 */
import { createApp, h } from 'vue';
import EmojiText from '/src/components/EmojiText.vue';
import { ART, artKeys } from '/src/utils/gameArt/index';

const params = new URLSearchParams(location.search);
const page = Number(params.get('page') || 0);
const perPage = Number(params.get('perPage') || 36);
const q = params.get('q') || '';
const bg = params.get('bg') || 'white';
const variant = params.get('variant') || undefined;
const only = params.get('e');
if (bg !== 'white') document.body.classList.add(bg);

const matches = (key: string): boolean => {
  if (!q) return true;
  if (key.includes(q)) return true;
  return Object.keys(ART[key].variant || {}).some((name) => name.includes(q));
};

createApp({
  render() {
    const keys = artKeys()
      .filter((key) => !only || only.split(',').includes(key))
      .filter(matches);

    // 放大模式：每张 200px + 两种底色上的实际观感
    if (only || q) {
      return h(
        'div',
        { class: 'zoom' },
        keys.map((key) =>
          h('div', { class: 'col', key: key }, [
            h('div', { style: 'font-size:200px;line-height:1.2' }, [
              h(EmojiText, { text: key, variant }),
            ]),
            h(
              'div',
              {
                style:
                  'font-size:64px;line-height:1.3;background:#5aa9ff;border-radius:12px;padding:4px 10px',
              },
              [h(EmojiText, { text: key, variant })]
            ),
            h(
              'div',
              {
                style:
                  'font-size:40px;line-height:1.3;background:#2b3149;border-radius:12px;padding:2px 8px;margin-top:6px',
              },
              [h(EmojiText, { text: key, variant })]
            ),
            h('p', { style: 'color:#333' }, variant ? `${key} ${variant}` : key),
          ])
        )
      );
    }

    // 全量模式：每个 emoji 一格，带表情变体的各占一格
    const slice = keys.slice(page * perPage, (page + 1) * perPage);
    const cells = slice.map((key) => {
      const variants: Array<string | undefined> = [
        undefined,
        ...Object.keys(ART[key].variant || {}).filter((name) => name !== 'default'),
      ];
      return variants.map((name) =>
        h('figure', { key: key + (name || '') }, [
          h('div', { class: 'big' }, [h(EmojiText, { text: key, variant: name })]),
          h('div', { class: 'row' }, [
            h(EmojiText, { text: key, variant: name, style: 'font-size:48px' }),
            h(EmojiText, { text: key, variant: name, style: 'font-size:28px' }),
            h(EmojiText, { text: key, variant: name, style: 'font-size:16px' }),
          ]),
          h('figcaption', `${key}${name ? ` ${name}` : ''}`),
        ])
      );
    });
    return h('div', { class: 'sheet' }, [
      h('h2', { key: 'title' }, `page ${page} · 本页 ${slice.length} / 共 ${keys.length}`),
      ...cells.flat(),
    ]);
  },
}).mount('#app');
