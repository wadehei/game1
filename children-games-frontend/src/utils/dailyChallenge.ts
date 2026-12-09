/**
 * 每日挑战（Daily Challenge）
 *
 * 每天按日期派生一局「特殊规则的同一盘挑战」，所有人看到的是同一个玩法：
 * - 日期 → 种子 → 选游戏 + 选规则档，纯函数，可离线、可测试、无需后端；
 * - 规则只是一组 `levelConfig` 覆盖（对数/球速/目标分…），不新增美术、不改计分公式；
 * - 「进行中的挑战」记在本地，游戏页在 `applyLevelConfig` 里读取后叠加，普通模式完全不受影响；
 * - 完成情况按天记录，用于大厅卡片打卡与连续天数（streak）。
 *
 * 优先级：默认难度 → 自适应补偿 → **每日规则** → 后台难度覆盖（运营仍然最高）。
 */
import { storage, storageUtils } from '@/utils/storage';

export interface DailyVariant {
  /** 规则名（大厅卡片上的一句话说明） */
  title: string;
  /** 合并进 levelConfig 的字段 */
  config: Record<string, number>;
}

export interface DailyGameRule {
  gameId: string;
  name: string;
  variants: DailyVariant[];
}

export interface DailyChallenge {
  dateKey: string;
  gameId: string;
  name: string;
  title: string;
  config: Record<string, number>;
}

/**
 * 参与轮换的游戏与规则档位。
 * 只放「改参数就能玩出不同感觉」的游戏；参数取值以 L1 玩家也能完成为底线。
 */
export const DAILY_RULES: readonly DailyGameRule[] = [
  {
    gameId: 'memory',
    name: '记忆翻牌',
    variants: [
      // 对数都取「能整除 4 列」的数，牌面保持方形；时间按对数的 11~13 秒/对给
      { title: '4 对卡片，45 秒快翻', config: { pairs: 4, timeLimit: 45 } },
      { title: '6 对卡片，80 秒', config: { pairs: 6, timeLimit: 80 } },
      { title: '8 对卡片，100 秒', config: { pairs: 8, timeLimit: 100 } },
    ],
  },
  {
    gameId: 'brick',
    name: '打砖块',
    variants: [
      { title: '4 排砖，2 条命', config: { rows: 4, lives: 2, ballSpeed: 200, paddleWidth: 105 } },
      { title: '5 排砖，球更快', config: { rows: 5, lives: 3, ballSpeed: 240, paddleWidth: 100 } },
      { title: '宽拍快球', config: { rows: 3, lives: 3, ballSpeed: 260, paddleWidth: 120 } },
    ],
  },
  {
    gameId: 'fruit',
    name: '接水果',
    variants: [
      { title: '120 分，炸弹更多', config: { targetScore: 120, bombChance: 0.2, lives: 3 } },
      { title: '150 分，水果更多', config: { targetScore: 150, spawnRate: 700, lives: 3 } },
      { title: '两颗心，稳着接', config: { targetScore: 100, lives: 2, bombChance: 0.16 } },
    ],
  },
  {
    gameId: 'puzzle',
    name: '拼图游戏',
    variants: [
      { title: '4×4 拼图，150 秒', config: { gridSize: 4, timeLimit: 150 } },
      { title: '3×3 快拼，70 秒', config: { gridSize: 3, timeLimit: 70 } },
      { title: '5×5 大拼图，240 秒', config: { gridSize: 5, timeLimit: 240 } },
    ],
  },
  {
    gameId: 'sudoku',
    name: '动物数独',
    variants: [
      { title: '4×4 数独，只给 7 格', config: { gridSize: 4, prefilled: 7, timeLimit: 120 } },
      { title: '4×4 数独，90 秒', config: { gridSize: 4, prefilled: 9, timeLimit: 90 } },
      { title: '6×6 数独，给 14 格', config: { gridSize: 6, prefilled: 14, timeLimit: 300 } },
    ],
  },
  {
    gameId: 'match3',
    name: '消消乐',
    variants: [
      { title: '300 分，20 步', config: { targetScore: 300, moves: 20, kinds: 5 } },
      { title: '400 分，18 步，6 种图案', config: { targetScore: 400, moves: 18, kinds: 6 } },
      { title: '250 分，14 步', config: { targetScore: 250, moves: 14, kinds: 4 } },
    ],
  },
  {
    gameId: 'mole',
    name: '打地鼠',
    variants: [
      {
        title: '打中 16 只，混进小兔子',
        config: { targetHits: 16, bunnyChance: 0.15, timeLimit: 60 },
      },
      {
        title: '地鼠出得快，打中 14 只',
        config: { spawnInterval: 650, upDuration: 900, targetHits: 14 },
      },
      {
        title: '30 秒冲刺，打中 8 只',
        config: { targetHits: 8, timeLimit: 30, spawnInterval: 700 },
      },
    ],
  },
  {
    gameId: 'simon',
    name: '音乐记忆',
    variants: [
      { title: '记住 5 步', config: { seqLength: 5, playbackMs: 600 } },
      { title: '记住 7 步', config: { seqLength: 7, playbackMs: 550 } },
      { title: '快节奏 4 步', config: { seqLength: 4, playbackMs: 380 } },
    ],
  },
  {
    gameId: 'match',
    name: '快乐连线',
    variants: [
      { title: '5 对连线，90 秒', config: { pairs: 5, timeLimit: 90 } },
      { title: '6 对连线，100 秒', config: { pairs: 6, timeLimit: 100 } },
      { title: '4 对连线，45 秒', config: { pairs: 4, timeLimit: 45 } },
    ],
  },
  {
    gameId: 'math',
    name: '数学小怪兽',
    variants: [
      { title: '只数数，答对 8 题', config: { targetCorrect: 8, forceMode: 1, countMax: 8 } },
      { title: '只做加法，答对 10 题', config: { targetCorrect: 10, forceMode: 2, addMax: 10 } },
      { title: '混合题，答对 12 题', config: { targetCorrect: 12 } },
    ],
  },
  {
    gameId: 'tank',
    name: '坦克大战',
    variants: [
      {
        title: '3 个敌人，慢速推进',
        config: { enemyCount: 3, enemySpeed: 1.3, enemyFireRate: 0.25 },
      },
      { title: '5 个敌人，稳着打', config: { enemyCount: 5, enemySpeed: 1.6, enemyFireRate: 0.3 } },
      { title: '快炮少敌', config: { enemyCount: 4, enemySpeed: 2.2, enemyFireRate: 0.45 } },
    ],
  },
  {
    gameId: 'claw',
    name: '抓娃娃机',
    variants: [
      { title: '抓 5 只，爪子慢一点', config: { targetGrabs: 5, clawSpeed: 140, timeLimit: 90 } },
      { title: '90 秒抓 6 只', config: { targetGrabs: 6, clawSpeed: 180, timeLimit: 90 } },
      { title: '快爪冲刺 4 只', config: { targetGrabs: 4, clawSpeed: 240, timeLimit: 60 } },
    ],
  },
  {
    gameId: 'doudizhu',
    name: '斗地主',
    variants: [
      { title: '慢思考，冲 3 倍', config: { aiThinkTime: 1800, targetMultiplier: 3 } },
      { title: '稳扎稳打，2 倍达标', config: { aiThinkTime: 1200, targetMultiplier: 2 } },
      { title: '快节奏，冲 4 倍', config: { aiThinkTime: 600, targetMultiplier: 4 } },
    ],
  },
];

/** 本地日期键 `YYYY-MM-DD`（按设备本地时区，跨时区不做统一——家庭场景足够） */
export function dailyDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 日期键平移若干天（用于连续天数回溯） */
export function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return dailyDateKey(new Date(y, m - 1, d + days));
}

/** `YYYY-MM-DD` → `YYYYMMDD` 数值，纯数字便于人工核对与测试 */
export function dailySeed(dateKey: string): number {
  const digits = dateKey.replace(/-/g, '');
  const seed = Number(digits);
  return Number.isFinite(seed) ? seed : 0;
}

/** 某天的挑战内容（同一天、同版本下恒定） */
export function dailyChallengeFor(dateKey: string): DailyChallenge {
  const seed = dailySeed(dateKey);
  const game = DAILY_RULES[seed % DAILY_RULES.length];
  const variant = game.variants[Math.floor(seed / 3) % game.variants.length];
  return {
    dateKey,
    gameId: game.gameId,
    name: game.name,
    title: variant.title,
    config: { ...variant.config },
  };
}

// ─── 进行中的挑战 ───────────────────────────────────────

const ACTIVE_KEY = 'daily_challenge_active';

export interface ActiveDailyChallenge {
  dateKey: string;
  gameId: string;
}

/** 内存缓存：undefined = 尚未读过；读一次后由写操作同步维护 */
let activeCache: ActiveDailyChallenge | null | undefined;

function readActive(): ActiveDailyChallenge | null {
  if (activeCache !== undefined) return activeCache;
  const raw = storageUtils.getJSON<ActiveDailyChallenge>(ACTIVE_KEY);
  activeCache =
    raw && typeof raw.dateKey === 'string' && typeof raw.gameId === 'string'
      ? { dateKey: raw.dateKey, gameId: raw.gameId }
      : null;
  return activeCache;
}

export function beginDailyChallenge(dateKey: string, gameId: string): void {
  const record: ActiveDailyChallenge = { dateKey, gameId };
  storageUtils.setJSON(ACTIVE_KEY, record);
  activeCache = record;
}

export function endDailyChallenge(): void {
  storage.removeItem(ACTIVE_KEY);
  activeCache = null;
}

/**
 * 当前是否在挑战局里（跨天自动失效，避免昨天的挑战今天还生效）。
 * 注意：正常从大厅进游戏时它是 null，所以普通模式不受任何影响。
 */
export function getActiveDailyChallenge(
  today: string = dailyDateKey()
): ActiveDailyChallenge | null {
  const record = readActive();
  if (!record) return null;
  if (record.dateKey !== today) {
    endDailyChallenge();
    return null;
  }
  return record;
}

/**
 * 取本局该游戏的每日规则；不在挑战局 / 不是这个游戏 / 规则对不上时返回 null。
 * 游戏页只需在 `applyLevelConfig` 里合并 `config` 即可。
 */
export function getActiveDailyRule(
  gameId: string,
  today: string = dailyDateKey()
): { dateKey: string; title: string; config: Record<string, number> } | null {
  const record = getActiveDailyChallenge(today);
  if (!record || record.gameId !== gameId) return null;
  const challenge = dailyChallengeFor(record.dateKey);
  // 规则池调整过（版本升级）时旧记录可能对不上，宁可当普通局也不要错配参数
  if (challenge.gameId !== gameId) return null;
  return { dateKey: challenge.dateKey, title: challenge.title, config: challenge.config };
}

// ─── 完成记录与连续天数 ─────────────────────────────────

const DONE_PREFIX = 'daily_challenge_done_';

export interface DailyDoneRecord {
  gameId: string;
  score: number;
  /** 完成时间戳（ms） */
  at: number;
}

const doneKey = (dateKey: string) => `${DONE_PREFIX}${dateKey}`;

export function getDailyDone(dateKey: string): DailyDoneRecord | null {
  const raw = storageUtils.getJSON<DailyDoneRecord>(doneKey(dateKey));
  if (!raw || typeof raw.gameId !== 'string') return null;
  return { gameId: raw.gameId, score: Number(raw.score) || 0, at: Number(raw.at) || 0 };
}

export function isDailyDone(dateKey: string): boolean {
  return getDailyDone(dateKey) !== null;
}

/** 记录某天挑战已完成（同一天只保留第一次：先完成的那次成绩） */
export function markDailyDone(dateKey: string, gameId: string, score: number): DailyDoneRecord {
  const existing = getDailyDone(dateKey);
  if (existing) return existing;
  const record: DailyDoneRecord = { gameId, score, at: Date.now() };
  storageUtils.setJSON(doneKey(dateKey), record);
  return record;
}

/**
 * 连续完成天数：今天完成了就从今天往回数，否则从昨天往回数
 * （今天还没玩不算断签，避免早上打开就看到「0 天」）。
 */
export function dailyStreak(today: string = dailyDateKey()): number {
  let count = 0;
  let cursor = isDailyDone(today) ? today : shiftDateKey(today, -1);
  // 上限 400 天：防止存储异常时死循环
  while (count < 400 && isDailyDone(cursor)) {
    count += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return count;
}

/** 测试用：清空进行中状态的内存缓存 */
export function __resetDailyCache(): void {
  activeCache = undefined;
}
