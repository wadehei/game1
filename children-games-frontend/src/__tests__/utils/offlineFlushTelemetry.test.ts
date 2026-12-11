import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../utils/sentry', () => ({
  Sentry: { captureMessage: vi.fn() },
}));

import { Sentry } from '../../utils/sentry';
import {
  buildOfflineFlushCounts,
  reportOfflineFlush,
  type OfflineFlushTrigger,
} from '../../utils/offlineFlushTelemetry';
import type { FlushResult } from '../../utils/offlineProgressSync';

const mockedCapture = vi.mocked(Sentry.captureMessage);

const resultOf = (...statuses: FlushResult['items'][number]['status'][]): FlushResult => ({
  items: statuses.map((status, i) => ({ gameId: `g${i}`, status })),
});

describe('offlineFlushTelemetry（只上报聚合计数，不逐 gameId 上报）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('各 OfflineFlushStatus 计数正确，trigger 透传，total 为条目数', () => {
    const counts = buildOfflineFlushCounts(
      resultOf('DONE', 'DONE', 'RETRY', 'SUPERSEDED', 'CONSUMED', 'ORPHAN'),
      'startup'
    );

    expect(counts).toEqual({
      trigger: 'startup',
      total: 6,
      done: 2,
      retry: 1,
      superseded: 1,
      consumed: 1,
      orphan: 1,
      pending: 0,
      in_flight: 0,
      idle: 0,
    });
  });

  it('每次 flush 运行只发 1 条 offline_flush（level info），聚合数据放在 extra', async () => {
    await reportOfflineFlush(resultOf('DONE', 'RETRY'), 'online');

    expect(mockedCapture).toHaveBeenCalledTimes(1);
    expect(mockedCapture).toHaveBeenCalledWith('offline_flush', {
      level: 'info',
      extra: {
        trigger: 'online',
        total: 2,
        done: 1,
        retry: 1,
        superseded: 0,
        consumed: 0,
        orphan: 0,
        pending: 0,
        in_flight: 0,
        idle: 0,
      },
    });
  });

  it('total 为 0 时不上报', async () => {
    await reportOfflineFlush({ items: [] }, 'startup');
    expect(mockedCapture).not.toHaveBeenCalled();

    // 返回体异常（items 缺失）也按 0 处理，不抛错
    await reportOfflineFlush({} as unknown as FlushResult, 'online');
    expect(mockedCapture).not.toHaveBeenCalled();
  });

  it('captureMessage 抛错被吞掉，不影响 flush 结果或启动流程', async () => {
    mockedCapture.mockImplementation(() => {
      throw new Error('sentry down');
    });

    await expect(reportOfflineFlush(resultOf('DONE'), 'startup')).resolves.toBeUndefined();
  });

  it('上报内容只含聚合计数：不出现 level/score/stars/token/userInfo/ownerId 等业务字段', async () => {
    // 构造带真实成绩形状的 flush 结果（gameId/status 之外的字段不会被读取）
    const result: FlushResult = {
      items: [{ gameId: 'puzzle', status: 'DONE' }],
    };

    await reportOfflineFlush(result, 'startup');

    // captureMessage 第二参类型是 CaptureContext | SeverityLevel，这里断言的是对象分支
    const options = mockedCapture.mock.calls[0][1] as {
      level: string;
      extra?: Record<string, unknown>;
    };
    // 事件选项只有 Sentry 严重级别 level:'info' 与聚合 extra，没有 tags/contexts 等夹带
    expect(Object.keys(options).sort()).toEqual(['extra', 'level']);
    expect(options.level).toBe('info'); // 这是 Sentry 严重级别，不是游戏关卡
    expect(Object.keys(options.extra ?? {}).sort()).toEqual([
      'consumed',
      'done',
      'idle',
      'in_flight',
      'orphan',
      'pending',
      'retry',
      'superseded',
      'total',
      'trigger',
    ]);
    // extra 里不得出现任何业务进度 / 凭证 / 用户字段名或取值
    const serialized = JSON.stringify(options.extra);
    expect(serialized).not.toMatch(/score|stars|token|userInfo|ownerId|"level"/i);
    expect(serialized).not.toContain('puzzle');
  });

  it('trigger 只接受 startup / online / home，且原样透传', () => {
    const startup: OfflineFlushTrigger = 'startup';
    const online: OfflineFlushTrigger = 'online';
    const home: OfflineFlushTrigger = 'home';
    expect(buildOfflineFlushCounts(resultOf('DONE'), startup).trigger).toBe('startup');
    expect(buildOfflineFlushCounts(resultOf('DONE'), online).trigger).toBe('online');
    expect(buildOfflineFlushCounts(resultOf('DONE'), home).trigger).toBe('home');
  });
});
