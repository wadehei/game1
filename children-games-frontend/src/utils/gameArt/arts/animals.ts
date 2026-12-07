import dogSvg from '@/static/images/games/memory/dog.svg?raw';
import catSvg from '@/static/images/games/memory/cat.svg?raw';
import pandaSvg from '@/static/images/games/memory/panda.svg?raw';
import foxSvg from '@/static/images/games/memory/fox.svg?raw';
import frogSvg from '@/static/images/games/memory/frog.svg?raw';
import monkeySvg from '@/static/images/games/memory/monkey.svg?raw';
import pigSvg from '@/static/images/games/memory/pig.svg?raw';
import cowSvg from '@/static/images/games/memory/cow.svg?raw';
import chickenSvg from '@/static/images/games/memory/chicken.svg?raw';
import octopusSvg from '@/static/images/games/memory/octopus.svg?raw';
import lionSvg from '@/static/images/games/memory/lion.svg?raw';
import tigerSvg from '@/static/images/games/memory/tiger.svg?raw';
import bearSvg from '@/static/images/games/memory/bear.svg?raw';
import koalaSvg from '@/static/images/games/memory/koala.svg?raw';
import rabbitSvg from '@/static/images/games/memory/rabbit.svg?raw';
import dragonSvg from '@/static/images/games/memory/dragon.svg?raw';
import type { ArtDef } from '../prims';
import {
  INK,
  circle,
  ellipse,
  rect,
  path,
  line,
  eyes,
  xEyes,
  happyEyes,
  blushes,
  laugh,
  smile,
  star,
  hl,
} from '../prims';

/**
 * 动物：记忆翻牌已有的 16 个动物头像直接复用；地鼠/老鼠/大象/松鼠/小怪兽是内联新画的。
 * 小怪兽带表情变体（variant = 数学引擎的 monsterState：idle / happy / shake）。
 */

const mole = (dizzy: boolean): string =>
  circle(22, 22, 4.8, '#b97a4b') +
  circle(58, 22, 4.8, '#b97a4b') +
  ellipse(40, 63, 23, 14.5, '#a86b3c') +
  ellipse(20.5, 68, 7.5, 5, '#ecc79a', { extra: 'transform="rotate(-22 20.5 68)"' }) +
  ellipse(59.5, 68, 7.5, 5, '#ecc79a', { extra: 'transform="rotate(22 59.5 68)"' }) +
  circle(40, 38, 23, '#b97a4b') +
  ellipse(40, 48, 13.5, 9.5, '#ecc79a', { stroke: null }) +
  rect(37, 47.6, 2.7, 5, '#fff', { rx: 0.8, width: 1.2 }) +
  rect(40.3, 47.6, 2.7, 5, '#fff', { rx: 0.8, width: 1.2 }) +
  ellipse(40, 42.6, 5.2, 4, '#ff8fab') +
  (dizzy ? xEyes(40, 33.5, 17, 3.2) : eyes(40, 33.5, 17)) +
  blushes(40, 41, 27, 3.6) +
  line('M11 37 L25 40 M11 45 L25 45 M69 37 L55 40 M69 45 L55 45', 1.4) +
  hl(30.5, 24, 5.5, 3.4, -30, 0.45) +
  (dizzy
    ? star(14, 12, 5.5, '#ffd93d', { stroke: null }) +
      star(41, 6, 4.2, '#ffd93d', { stroke: null }) +
      star(67, 11, 5, '#ffd93d', { stroke: null })
    : '');

const monster = (): { svg: string; variant: Record<string, string> } => {
  const body = (): string =>
    line('M29 21 C26.5 14 23 10.5 18 9', 3) +
    line('M51 21 C53.5 14 57 10.5 62 9', 3) +
    circle(16.5, 8.5, 4.2, '#ff5a7a') +
    circle(63.5, 8.5, 4.2, '#ff5a7a') +
    path(
      'M40 14 C54 14 63 24 63 38 V52 C63 60 57 64 50 64 H46 V70 H34 V64 H30 C23 64 17 60 17 52 V38 C17 24 26 14 40 14 Z',
      '#9b6bff'
    ) +
    ellipse(40, 57, 12.5, 6.5, '#b896ff', { stroke: null }) +
    hl(27, 25, 5, 3.4, -30, 0.5);
  const whiteEyes = (): string =>
    circle(31, 36, 7.2, '#fff', { width: 1.8 }) + circle(49, 36, 7.2, '#fff', { width: 1.8 });
  const pupils = (dx: number, dy: number): string =>
    circle(31 + dx, 36 + dy, 3.6, INK, { stroke: null }) +
    circle(49 + dx, 36 + dy, 3.6, INK, { stroke: null });
  return {
    svg: body() + whiteEyes() + pupils(1, 1.2) + blushes(40, 46, 28, 3.6) + smile(40, 47, 10),
    variant: {
      happy:
        body() + whiteEyes() + happyEyes(40, 36, 18) + blushes(40, 46, 28, 3.8) + laugh(40, 46, 13),
      shake:
        body() +
        whiteEyes() +
        pupils(3.2, 2) +
        blushes(40, 46, 28, 3.2) +
        line('M34.5 50 Q37.25 47 40 50 Q42.75 53 45.5 50', 2) +
        path(
          'M60 19 C57 24 56.5 27 58.5 29.5 C60.5 32 64 31 65 28.5 C66 26 64.5 23 60 19 Z',
          '#8fd3ff',
          {
            width: 1.6,
          }
        ),
    },
  };
};

const mouse = (): string =>
  circle(22, 26, 12.5, '#aeb6c2') +
  circle(58, 26, 12.5, '#aeb6c2') +
  circle(22, 26, 7.2, '#ffb7cf', { stroke: null }) +
  circle(58, 26, 7.2, '#ffb7cf', { stroke: null }) +
  circle(40, 46, 22, '#c3cad4') +
  eyes(40, 42, 17) +
  ellipse(40, 53, 4.2, 3.2, '#ff8fab') +
  line('M40 56 V58.5 M36.5 60 Q40 63 43.5 60', 1.8) +
  line('M7 46 L20 48 M7 55 L20 53 M73 46 L60 48 M73 55 L60 53', 1.4) +
  blushes(40, 50, 31, 3.4) +
  hl(30.5, 33, 5.5, 3.4, -30, 0.5);

// 耳朵在最底，头压住耳朵，鼻子和象牙再压在头上
const elephant = (): string =>
  circle(19, 42, 14.5, '#93a6c2') +
  circle(61, 42, 14.5, '#93a6c2') +
  circle(19, 42, 8.5, '#b9c8de', { stroke: null }) +
  circle(61, 42, 8.5, '#b9c8de', { stroke: null }) +
  circle(40, 42, 21, '#a9bad3') +
  path(
    'M36.5 52 C36.5 60 34.5 68 26 70.5 C22.5 71.5 20.5 68.5 23.5 66.5 C28.5 63.5 30 58 30.5 52 Z',
    '#a9bad3'
  ) +
  ellipse(31, 59, 3, 5.5, '#fff', { extra: 'transform="rotate(24 31 59)"' }) +
  ellipse(49, 59, 3, 5.5, '#fff', { extra: 'transform="rotate(-24 49 59)"' }) +
  eyes(40, 40, 15) +
  blushes(40, 47, 29, 3.4) +
  hl(30.5, 31, 5.5, 3.4, -30, 0.5);

const squirrel = (): string =>
  path('M52 68 C76 66 80 34 60 23 C70 38 67 55 49 58 Z', '#c9732f') +
  ellipse(42, 61, 15, 12, '#d98a4b') +
  circle(28, 22, 6, '#d98a4b') +
  circle(40, 38, 18.5, '#e09a5b') +
  ellipse(40, 46.5, 10.5, 7.5, '#f6d2a8', { stroke: null }) +
  eyes(40, 35, 15) +
  ellipse(40, 42.5, 3.6, 2.8, INK, { stroke: null }) +
  line('M40 45 V47.5 M37 48.5 Q40 50.5 43 48.5', 1.6) +
  blushes(40, 42.5, 27, 3.4) +
  hl(32, 27, 4.5, 3, -30, 0.5);

export const animalArt: Record<string, ArtDef> = {
  // 记忆翻牌现有动物头像
  '🐶': dogSvg,
  '🐱': catSvg,
  '🐼': pandaSvg,
  '🦊': foxSvg,
  '🐸': frogSvg,
  '🐵': monkeySvg,
  '🐒': monkeySvg,
  '🐷': pigSvg,
  '🐮': cowSvg,
  '🐔': chickenSvg,
  '🐙': octopusSvg,
  '🦁': lionSvg,
  '🐯': tigerSvg,
  '🐻': bearSvg,
  '🐨': koalaSvg,
  '🐰': rabbitSvg,
  '🐲': dragonSvg,
  // 新画
  '🐹': { svg: mole(false), variant: { dizzy: mole(true) } },
  '👾': (() => {
    const m = monster();
    return { svg: m.svg, variant: m.variant };
  })(),
  '🐭': mouse(),
  '🐘': elephant(),
  '🐿': squirrel(),
};
