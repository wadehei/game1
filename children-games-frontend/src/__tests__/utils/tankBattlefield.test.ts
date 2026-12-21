import { describe, it, expect } from 'vitest';
import { paintBattlefield, ROAD_HEIGHT } from '@/utils/tankBattlefield';

/** 记录调用的假画笔：路径命令先攒着，stroke / fill 时把坐标整批记下来 */
function createRecorder() {
  const calls: Array<{ op: string; args: number[] }> = [];
  let path: number[] = [];
  const gradient = {
    addColorStop: (offset: number) => calls.push({ op: 'addColorStop', args: [offset] }),
  };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    fillRect: (...args: number[]) => calls.push({ op: 'fillRect', args }),
    beginPath: () => {
      path = [];
    },
    moveTo: (x: number, y: number) => path.push(x, y),
    lineTo: (x: number, y: number) => path.push(x, y),
    closePath: () => undefined,
    arc: (x: number, y: number, r: number) => path.push(x, y, r),
    ellipse: (x: number, y: number, rx: number, ry: number) => path.push(x, y, rx, ry),
    stroke: () => calls.push({ op: 'stroke', args: path }),
    fill: () => calls.push({ op: 'fill', args: path }),
    createLinearGradient: (...args: number[]) => {
      calls.push({ op: 'createLinearGradient', args });
      return gradient;
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const paint = (w: number, h: number) => {
  const { ctx, calls } = createRecorder();
  paintBattlefield(ctx, w, h);
  return calls;
};

describe('tankBattlefield（坦克大战的战场地面）', () => {
  it('同一尺寸每次画出来都一样：撒点不依赖 Math.random，走查截图可复现', () => {
    expect(paint(360, 560)).toEqual(paint(360, 560));
  });

  it('画布尺寸变了，草叶/小花的落点跟着变', () => {
    expect(paint(360, 560)).not.toEqual(paint(390, 640));
  });

  it('所有坐标都是有限数：任何尺寸下都不会画出 NaN', () => {
    for (const [w, h] of [
      [360, 560],
      [390, 640],
      [768, 900],
      [1280, 600],
      [200, 90],
    ]) {
      for (const call of paint(w, h)) {
        for (const n of call.args)
          expect(Number.isFinite(n), `${w}x${h} ${call.op} ${n}`).toBe(true);
      }
    }
  });

  it('土路铺在最底下 ROAD_HEIGHT 高，坦克停在路面上', () => {
    const w = 360;
    const h = 560;
    const road = paint(w, h).find(
      (c) => c.op === 'fillRect' && c.args[0] === 0 && c.args[1] === h - ROAD_HEIGHT
    );
    expect(road?.args).toEqual([0, h - ROAD_HEIGHT, w, ROAD_HEIGHT]);
  });

  it('草叶只落在草坪上，不压到土路', () => {
    const h = 560;
    const roadTop = h - ROAD_HEIGHT;
    for (const call of paint(360, h)) {
      if (call.op !== 'stroke') continue;
      // 每笔 moveTo/lineTo 各一对 (x, y)
      for (let i = 0; i < call.args.length; i += 2) {
        expect(call.args[i + 1]).toBeLessThanOrEqual(roadTop);
      }
    }
  });
});
