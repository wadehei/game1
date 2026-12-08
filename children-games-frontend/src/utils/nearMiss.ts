/**
 * 结算「差一点」提示
 *
 * 失败结算只说「再试一次」孩子得不到任何方向感；把差距说出来（就差 3 分）
 * 更像一句具体的鼓励，也解释了「为什么没赢」。
 *
 * 只在真的差得不多时才说：差距超过目标值的 25%（且至少 3 个单位）就保持沉默，
 * 否则「就差 70 分」会更像打击。
 */
export function nearMissGap(current: number, target: number, unit: string): string {
  const gap = Math.ceil(target - current);
  if (!Number.isFinite(gap) || gap <= 0) return '';
  const threshold = Math.max(3, Math.ceil(target * 0.25));
  if (gap > threshold) return '';
  return `就差 ${gap} ${unit}，再来一次一定行！`;
}
