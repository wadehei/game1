/**
 * 坦克大战的战场地面（纯画面，不参与碰撞）：草坪 + 底部的土路。
 *
 * 由引擎画进缓存的背景层，只在画布尺寸变化时重画一次，游戏循环里每帧仍只是一次 drawImage。
 * 草叶、小花、石子按「画布宽高」做种子撒点：同一尺寸每次画出来都一样（走查截图可复现），
 * 不能用 Math.random——那样每重开一局地面都会变。
 *
 * 配色避开红与金：那是子弹和爆炸的颜色，地面细节不能跟它们抢注意力。
 */

/** 底部土路的高度：玩家的坦克停在路面上 */
export const ROAD_HEIGHT = 76;

const TAU = Math.PI * 2;

const LAWN = '#78C850';
const LAWN_BAND = '#6DBA46';
const BLADE = '#4F9E36';
const DAISY_WHITE = 'rgba(255, 255, 255, 0.92)';
const DAISY_PINK = '#FFB7D0';
const DAISY_CORE = '#FFF1B8';
const FAR_SHADE = 'rgba(27, 67, 20, 0.32)';
const ROAD = '#E2C088';
const ROAD_EDGE = '#C89F64';
const ROAD_TRACK = 'rgba(120, 84, 40, 0.14)';
const PEBBLE_DARK = '#C7A268';
const PEBBLE_LIGHT = '#F2DCAA';

/** mulberry32：确定性的伪随机数，返回 [0, 1) */
const createRng = (seed: number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** 一丛草：三根草叶从同一点散开 */
const drawTuft = (c: CanvasRenderingContext2D, x: number, y: number, s: number) => {
  c.beginPath();
  for (const [dx, dy] of [
    [-4, -6],
    [0, -9],
    [4, -6],
  ]) {
    c.moveTo(x + dx * 0.3 * s, y);
    c.lineTo(x + dx * s, y + dy * s);
  }
  c.stroke();
};

/** 一朵小雏菊：五片花瓣 + 花心 */
const drawDaisy = (c: CanvasRenderingContext2D, x: number, y: number, petal: string) => {
  c.fillStyle = petal;
  for (let k = 0; k < 5; k += 1) {
    const a = (TAU * k) / 5 - Math.PI / 2;
    c.beginPath();
    c.arc(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, 2.1, 0, TAU);
    c.fill();
  }
  c.fillStyle = DAISY_CORE;
  c.beginPath();
  c.arc(x, y, 1.7, 0, TAU);
  c.fill();
};

export function paintBattlefield(c: CanvasRenderingContext2D, w: number, h: number): void {
  const roadTop = Math.max(0, h - ROAD_HEIGHT);
  const rand = createRng(Math.round(w) * 73856093 + Math.round(h) * 19349663);

  // 草坪 + 修剪出的横向条纹
  c.fillStyle = LAWN;
  c.fillRect(0, 0, w, roadTop);
  c.fillStyle = LAWN_BAND;
  const band = 64;
  for (let y = band; y < roadTop; y += band * 2) {
    c.fillRect(0, y, w, Math.min(band, roadTop - y));
  }

  // 草叶：每 52px 见方的格子里，过半数放一丛
  c.strokeStyle = BLADE;
  c.lineWidth = 2;
  c.lineCap = 'round';
  const cell = 52;
  for (let gy = 0; gy < roadTop - 14; gy += cell) {
    for (let gx = 0; gx < w - 10; gx += cell) {
      if (rand() < 0.42) continue;
      const x = gx + 5 + rand() * Math.min(cell, w - gx - 10);
      const y = gy + 13 + rand() * Math.min(cell - 16, roadTop - gy - 16);
      drawTuft(c, x, y, 0.75 + rand() * 0.5);
    }
  }

  // 小雏菊：白 / 粉两色，每 150px 见方最多一朵
  const daisyCell = 150;
  for (let gy = 12; gy < roadTop - 8; gy += daisyCell) {
    for (let gx = 12; gx < w - 8; gx += daisyCell) {
      if (rand() < 0.5) continue;
      const x = gx + rand() * (Math.min(daisyCell, w - gx) - 8);
      const y = gy + rand() * (Math.min(daisyCell, roadTop - gy) - 8);
      drawDaisy(c, x, y, rand() < 0.5 ? DAISY_WHITE : DAISY_PINK);
    }
  }

  // 远处（敌坦克来的方向）压暗一点，拉出纵深
  const shade = c.createLinearGradient(0, 0, 0, roadTop * 0.4);
  shade.addColorStop(0, FAR_SHADE);
  shade.addColorStop(1, 'rgba(27, 67, 20, 0)');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, roadTop * 0.4);

  // 土路：深色路缘 + 两道横向车辙（玩家坦克沿路左右开）
  c.fillStyle = ROAD;
  c.fillRect(0, roadTop, w, h - roadTop);
  c.fillStyle = ROAD_EDGE;
  c.fillRect(0, roadTop, w, 3);
  c.fillStyle = ROAD_TRACK;
  c.fillRect(0, roadTop + 24, w, 6);
  c.fillRect(0, roadTop + 50, w, 6);

  // 路面上的石子
  for (let gy = roadTop + 8; gy < h - 6; gy += 20) {
    for (let gx = 0; gx < w; gx += 46) {
      if (rand() < 0.55) continue;
      const r = 1.2 + rand() * 1.6;
      c.fillStyle = rand() < 0.5 ? PEBBLE_DARK : PEBBLE_LIGHT;
      c.beginPath();
      c.ellipse(gx + rand() * 46, gy + rand() * 14, r * 1.3, r, 0, 0, TAU);
      c.fill();
    }
  }
}
