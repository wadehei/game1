/**
 * rAF 帧率节流
 *
 * 背景：120Hz/144Hz 屏幕上 rAF 会按刷新率回调，2D 游戏等于白烧 2 倍 CPU 和电。
 * 游戏速度在 dt 化之后已与帧率无关，所以这里只限制「每帧计算 + 绘制」的频率。
 *
 * 只在**按 dt 步进**的循环里使用：跳过的那几帧 dt 会自然累积，游戏节奏不变。
 * 非 dt 化（按帧位移）的循环不要用，会直接变慢。
 */
export function createFrameThrottle(targetFps = 60): (now: number) => boolean {
  const target = 1000 / Math.max(1, targetFps);
  // 0.5ms 容差：120Hz 下两帧正好 16.66ms，不能被 16.67ms 的阈值判掉（否则掉到 40fps）
  const threshold = target - 0.5;

  let prev = 0;
  let acc = 0;
  let started = false;

  return (now: number): boolean => {
    if (!started) {
      started = true;
      prev = now;
      return true;
    }

    acc += now - prev;
    prev = now;

    if (acc < threshold) return false;

    // 按真实周期扣账，长期平均帧率锁在目标值（144Hz 也不会退化成 48fps）
    acc -= target;
    if (acc < 0) acc = 0; // 容差导致的微小欠账不累积
    if (acc > 200) acc = 0; // 后台切回/长卡顿：不补偿性连刷
    return true;
  };
}
