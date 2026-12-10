# P2 · 离线进度回传设计与实施记录（业务口径 B）

> **状态：已实施、已验证；质量门 PASS（P2-QA-02）。** 本文是收敛版实施记录，不是待评审草案。
> 基线 `f62fbf9`（origin/develop）；本地 6 个提交见 §7；最终质量门 **PASS**（P2-QA-02）。
> 门禁：后端 53 文件 / 958 用例，前端 80 文件 / 1005 用例，typecheck / lint / build 全绿。

---

## 1. 背景与业务口径

13 款儿童游戏合集（Vue3 + TS + Vite5 / Express5 + Sequelize6）的弱网韧性治理收尾。
原先离线通关只写 `game_progress_${gameId}` 本地缓存供下次续关，**永远不上云**。

**口径 B（用户签字，不可改）**

| 维度 | 约定 |
|---|---|
| 回传内容 | 整份 `{level, score, stars}` 快照；`levelStars` 由服务端按关生成，不是请求体 |
| 计数 | **不补** `playCount` / `winCount`，不计入生涯统计、不触发成就重算、不计入每日任务完成数 |
| 合并 | 整组取优，**禁止把两份快照逐字段 max 缝合**（会让 stars 与 level 错位） |
| 请求数 | 每个 pending `gameId` 只发一次 POST；不为补计数/成就再发第二个请求 |
| 挑战局 | 既有 early return，不写缓存、不写索引、不回传 |
| 败局 | `recordPlay` 保持 fire-and-forget 丢弃 |

裁决：D1=是（离线保留一次 `invalidateLeaderboardCache`）、D2=否（better 判断不比较 stars，已知限制）、
D3=是（ownerId 归属校验必做）、D4=否（T3 启动 flush / 首页即时刷新 / 公共纯函数 / 遥测押后）、
D5 已实测坐实、D6 解读一致。

---

## 2. 架构决策（ADR）

| 决策 | 选择 | 否决方案与理由 |
|---|---|---|
| 后端入口 | **新端点** `POST /api/game/progress/:gameId/sync` + 独立 strict schema + 独立 service | 「复用 `/progress/:gameId` 加 `syncOnly:true` 分支」需改现有 handler 全函数体、schema 不能 strict 防伪造、灰度/回滚粒度粗、计数开关由客户端传入无法强制 |
| 计数隔离 | 服务端强制「更新进度但不计数」，跳过 `recalcUserStats` / `processNewAchievements` | 前端自觉不传计数不可信；补 POST 会重复计数 |
| 每日任务隔离 | `save({transaction:t, silent:true})` 冻结 `updatedAt`，首次创建 defaults 置历史值 | 只跳过 `recalcUserStats` 挡不住：`dailyTaskService.ts:23` 按 `updatedAt >= 今日零点` 统计，后续任意在线结算/`getDailyTask` 都会被动计入 |
| 待同步索引 | 显式 `game_progress_pending` = `{ownerId, gameIds}` | `StorageAdapter`（`utils/storage.ts:6-11`）无 `keys()`，不能遍历 localStorage |
| 全局监听 | `src/main.ts` 模块级 `offlineFlushBound` 幂等守卫，挂一次 `online` | `useLoading.ts:88-99` 的 `useNetwork()` 每次调用都 addEventListener 且不 remove，会重复 flush |

---

## 3. 数据流

```
离线通关 saveProgress 失败
  → 写 game_progress_${id}（整组快照 + ownerId）
  → markPending(id) 登记 game_progress_pending
       │
       ├─ online 事件（main.ts，一次监听）
       └─ T2：saveProgress 在线成功后若 pending 非空
       ↓
flushOfflineProgress（模块级 single-flight 锁 + Promise.allSettled）
  → 读显式索引（不枚举 localStorage）
  → 逐 id：ownerId 校验 → 脏项自愈 → 整份快照一次 POST /sync（5s 短超时）
  → 服务端：strict zod → findOrCreate(defaults 计数 0 + 历史 updatedAt)
            → 按关 levelStars[level]=max / stars=sum / currentLevel=max
            → highScore 按 GAME_RULES[gameId].lowerScoreIsBetter 取优
            → save({silent:true}) → 一次 invalidateLeaderboardCache
  → 前端：gameStore.updateProgress 增量更新（禁 setProgress / 写大厅快照）
  → 成功后按 raw 字符串比对删缓存与索引
```

大厅快照 `hall_progress_snapshot` 保持既有语义「仅 `getAllProgress` 成功时刷新」，走最终一致；
flush 不写它，避免 store 未填充时把 13 款快照缩水成 1 条。

---

## 4. 幂等状态机

| 状态 | 缓存 | 索引 | 触发 |
|---|---|---|---|
| `PENDING` | 有 | 含 | 离线失败写入后 |
| `IN_FLIGHT` | 有 | 含（**成功前不删**） | flush 取走快照 |
| `DONE` | 删除 | 移除 | POST 成功且缓存仍是发出的那一组 |
| `SUPERSEDED` | 保留 | 重新入队 | flush 期间缓存被新离线局覆盖 |
| `CONSUMED` | 无 | 移除、不重入队 | flush 期间 `saveProgress` 成功删了缓存 |
| `RETRY` | 保留 | 保留 | POST 失败 / 未登录 |
| `ORPHAN` | 无或归属不符 | 自愈清除 | 脏项 / 跨账号丢弃，不发 POST |

**不变量**：成功前绝不删缓存与索引（刷新/崩溃后可重试）；成功后删除必须以「缓存内容未变」为前提；
失败不清理任何东西。用 **raw 字符串比对**（写缓存只有一处 `JSON.stringify`，键序固定）判定是否被覆盖。

**第二层幂等**：服务端全是 `max` / 取优且零计数、零成就、零 `updatedAt` 变更，同一快照 POST 两次无任何副作用。

---

## 5. 关键约束与实测依据

| 约束 | 位置 |
|---|---|
| 胜局每次 `playCount++/winCount++`，事务内串重算链 | `backend/src/controllers/gameController.ts:269-270`、`:365-388` |
| 败局第二计数入口（只 playCount++） | 同文件 `:423-439`；前端 `api/game.ts:104-108` |
| 每日任务按 `updatedAt` 统计 | `backend/src/services/dailyTaskService.ts:23` |
| `StorageAdapter` 无 `keys()` | `frontend/src/utils/storage.ts:6-11` |
| `useNetwork()` 不 removeEventListener | `frontend/src/composables/useLoading.ts:88-99` |
| `updateProgress` 入参 `Partial<GameProgress>` | `frontend/src/store/game.ts:20` |
| 全局 10s；`api.get` 有第 3 参、`api.post` 原本没有 | `frontend/src/utils/request.ts:13`、`:114-116` |
| 大厅快照全量覆盖 | `frontend/src/utils/hallProgressSnapshot.ts:13-19`、`store/game.ts:16-18` |
| `logout()` 不清 `game_progress_*`（跨账号隐患来源） | `frontend/src/store/user.ts:58-65` |
| Sequelize 6.37.8 `silent` 语义 | `model.js:2399-2402`、`:2416-2418`、`:1422`；probe 单测实测 |

---

## 6. Major-1（独立 QA 发现，已修复）

**问题**：`readLocalProgress` 丢弃缓存里的 `ownerId` → 失败分支 `better=false` 时把**别的账号的整组快照**
打上当前账号归属写回 → `markPending` 把索引重建为当前账号 → flush 时索引整体校验与缓存级校验
两道 D3 防线同时失效 → B 的成绩被写进 A 账号（家庭多角色共用设备是核心场景）。

**修法**（`2bed978`，只改 `useGameProgress.ts` 一个业务文件）：`LocalProgress` 加 `ownerId`；
`readLocalProgress` 保留归属（脏数据归 null）；失败分支
`crossAccount = typeof prevOwnerId === 'number' && ownerId !== null && prevOwnerId !== ownerId`
为真时用本次成绩**整组覆盖**（禁止缝合、不清缓存以免丢当前这局）。`offlineProgressSync.ts` 两道防线一行未改。

**闭合证据**（P2-QA-02）：E1 只读复现脚本修复前 `[2] cache {level:8,score:2000,ownerId:42}` → `POST SENT`；
修复后 `[2] cache {level:5,score:1000,stars:1,ownerId:42}` → POST body `{level:5,score:1000,stars:1}`、
`B data leaked? NO`、状态 DONE。另有真实代码端到端用例、A/C 回归、7 种 ownerId 边界脚本。

---

## 7. 批次与提交

| 批次 | commit | 内容 | 门禁（后 / 前） |
|---|---|---|---|
| 0 | `f92a7ca` | 回归基线锁定（纯测试） | 后端 52/941、前端 78/968 |
| 1 | `b1e820e` | 后端不计数端点（纯新增，前端未接线 = 零影响） | 后端 53/958 |
| 2 | `8d023d3` | 前端索引 + 状态机（不接触发点） | 前端 79/994 |
| 3 | `dfec9bb` | 接线生效 | 前端 80/1003 |
| 修复 | `2bed978` | Major-1 | 前端 80/1005 |
| （P0 前置） | `c63d590` | 大厅快照首屏预填 | 前端 78/965 |

每批：先写测试 → 实现 → **前后端两侧全量门禁** → PASS 后一个显式文件提交 → 提交后复核。

---

## 8. 验证命令（可直接复制）

```bash
# 后端
cd D:/project/ai-project/games/game1/children-games-backend
npm run build && npm run lint:check && npm test

# 前端
cd D:/project/ai-project/games/game1/children-games-frontend
npm run typecheck && npm run lint:check && npm run test:run \
  && npx vite build --outDir dist/verify-next
```

- 用 `lint:check`，**不要 `npm run lint`**（带 `--fix` 会改文件）。
- 构建用仓库内独立 outDir 绕沙箱删除保护，别删 `dist`。
- 基线：前端 78/965 → 最终 80/1005；后端 52/941 → 53/958。

---

## 9. 不改什么（红线）

业务玩法 / `GAME_RULES` / 结算判定；任何 UI 与样式；挑战局 early return；`recordPlay`；
大厅快照语义与 `index.vue` 的联网路径；`loadStartLevel`；`useNetwork()`；全局 10s；
现有后端 `updateProgressSchema` / `upsertGameProgress` / `recalcUserStats` /
`processNewAchievements` / `updateGameProgress` / `recordPlay` / 原路由。
无 DB migration、无模型字段、无新依赖、无缓存 key 变更、无 git 历史改写、无文件删除。

---

## 10. 已知风险与后续

| 项 | 级别 | 说明 |
|---|---|---|
| D2 提星不提分不回传 | 已裁决 | 离线+同关+提星不提分时缓存不更新；独立提案，勿夹带 |
| D4 押后项 / T3 启动 flush | 已裁决 | 冷启动无兜底，数据不丢但回传延迟 |
| 401 触发全局 toast/跳转 | Minor | `/sync` 复用主 instance；建议后续走静默失败 |
| single-flight 期间新 pending 滞留 | Minor | 建议锁释放后 drain 重排 |
| 脏缓存 ownerId 非 number 归 null | Minor | 需 localStorage 被篡改才触发；建议 flush 侧直接判 ORPHAN |
| lint warnings | 非阻塞 | 后端 985 / 前端 401，全为 warning、0 error |
| 首页 `getAllProgress` / `getDailyTask` 全局 10s | 下阶段 | P0 落地后仅每日任务卡片仍等 10s |
| 首帧骨架 / PWA precache 再裁 / 双自动化栈 | 下阶段 | UI 改动需单独授权；裁剪需先实测收益 |

**回滚**：develop 已有远端历史（`f62fbf9` 起），只能 `git revert <hash>`，禁止 `reset --soft` 改历史。批次 1 可独立回滚
（删 1 行路由 + 2 个新文件）；批次 3 回滚后缓存仍留本地，恢复「只本地续关」行为，不丢数据。
