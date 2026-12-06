/**
 * 触觉反馈（震动）— 手机上给「点中/答对/答错」一个物理手感。
 * - 仅支持 navigator.vibrate 的浏览器生效（Android Chrome 等；iOS Safari 不支持则静默跳过）
 * - 家长中心可关（localStorage games_haptics），默认开启
 * - 自带节流：同一档位 60ms 内只触发一次，避免连续点按时马达嗡嗡响
 */
import { storage } from '@/utils/storage';

const HAPTICS_KEY = 'games_haptics';
/** 各档位节流间隔（ms） */
const MIN_INTERVAL = 60;

export type HapticPattern = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  light: 12,
  medium: 24,
  heavy: 48,
  success: [12, 40, 24],
  warning: [24, 60, 24],
  error: [40, 60, 40, 60, 40],
};

const lastFiredAt: Record<HapticPattern, number> = {
  light: 0,
  medium: 0,
  heavy: 0,
  success: 0,
  warning: 0,
  error: 0,
};

export function isHapticsEnabled(): boolean {
  try {
    return storage.getItem(HAPTICS_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    storage.setItem(HAPTICS_KEY, enabled ? '1' : '0');
  } catch {
    // 存储不可用时仅本次会话生效
  }
}

/**
 * 触发一次震动。
 * @param pattern 档位：light 点中 / medium 命中 / heavy 受击 /
 *                success 通关 / warning 连错 / error 失败
 */
export function haptic(pattern: HapticPattern = 'light'): void {
  if (!isHapticsEnabled()) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

  const now = Date.now();
  if (now - lastFiredAt[pattern] < MIN_INTERVAL) return;
  lastFiredAt[pattern] = now;

  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // 某些内嵌 WebView 会抛异常，忽略即可
  }
}
