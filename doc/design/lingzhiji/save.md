---
doc_id: DES-LINGZHIJI-SAVE-001
doc_type: design
module: lingzhiji
feature: save
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/v0.1-prd.md
  - doc/design/architecture.md
  - doc/design/lingzhiji/real-day.md
  - doc/design/lingzhiji/study-review.md
  - doc/contracts/lingzhiji/save-data.md
---

# 存档设计（持久化 / 导入导出 / 多标签页）

> T103 复用 v18 的田块可选布尔值 `mutationGuaranteed`，奇遇和物候轮作共用。只允许生长中或成熟的田持有生效标记，非布尔值拒绝读取。白鹿重逢按季节派生，不增加进度字段。

## 1. 需求追溯

- 关联需求：REQ-LINGZHIJI-001 §14（存档行）、§16.3 / §16.5（验收）、§18（多标签页风险）
- 覆盖：localStorage 读写封装、保存时机、版本与迁移、导出/导入编码与校验、损坏恢复、多标签页策略
- 未覆盖：具体字段结构（见契约草案）；界面布局（ui.md 设置弹层）

## 2. 契约引用

| 契约 | 性质 | 说明 |
|---|---|---|
| CON-LINGZHIJI-SAVE-001 | 待落地草案 | 存档数据结构 v1，字段表与校验规则见 `doc/contracts/lingzhiji/save-data.md`；阶段 1 落地为 `src/game/types.ts` 后草案 `superseded`，代码成为最终事实来源 |

## 3. 技术设计

### 3.1 读写封装（`src/game/save.ts`）

- localStorage 唯一读写点（UI 与 store 禁止直用，对齐 frontend-AGENTS.md 无后端数据口径）；键名常量 `lingzhiji.save.v1`——**键名与结构版本解耦**，结构升级不改键（避免玩家丢档），当前结构版本 SAVE_VERSION = 18
- `persist` 可接收本页确认过的存档原文，写入前再次比对。成功返回已写入的原文与保存时间，失败区分存档已有更新和存储不可写。`load` 返回校验过的游戏状态与读取时的原文。导入和导出继续使用 Base64 导码。
- 保存失败（隐私模式 / 容量满）：捕获后返回失败，UI toast「存档保存失败，进度暂存于本页」，游戏状态留在内存继续游玩

### 3.2 保存时机（对齐 PRD「每次有效状态变化及日结算后自动存档」）

- 每次 dispatch 成功（含白天行动、答题每题作答后）即同步 `persist`
- 新开局时所选弟子形象随游戏状态保存并参与导出和导入；旧存档缺少形象字段时继续显示原弟子立绘。
- 日终管线各步后 persist，月末 `phase='quota'`、筑基结算屏等**交互中间态也入档**，刷新后从中间态继续

### 3.3 版本与迁移

- `SaveData.version`；`load` / `importCode` 接受正整数且 ≤ 当前 SAVE_VERSION 的版本，顺序走 `migrations` 升格后校验；高于当前的版本 → 拒绝（不猜测解析）
- **v1 → v2（2026-11-15 现实日锚，已落地）**：补 `realDay`（today = 迁移时刻现实日 / gamesToday = 0）与 `streak` 全零值字段，旧进度无损、连胜从 0 起算；键名不变（§3.1）
- **v3 → v4（2026-11-17 SRS + 多题型，已落地）**：错词池与已见词一次性转 FSRS 复习卡，`wrongQueue` 清空退役
- **v4 → v5（2026-11-18 时间解耦，已落地）**：生长中田块进度按新旧生长期比例折算（`round(progress × 新days/旧days)`，恰达即置成熟）；删除 `realDay.gamesToday`；`quizDaily.done` 语义改为「本现实日已领奖励」（迁移时刻已完成则保持，当日不重复发奖）。旧生长期基准 15/20/30/35/50/60 在迁移代码内留档
- **v5 → v6（2026-11-19 灵植堂委托，已落地）**：补 `commissions` 空委托状态（`{ offers: [], acceptedThisMonth: false, active: null }`）——本月选项留空、下月初由 `advanceDay` 生成，旧档当月不补发；导入校验覆盖选项数量 ≤2、灵草/数量/奖励四选一合法性（见 cultivation-commissions.md §3.3）
- **v6 → v7（2026-11-19 奇遇系统，已落地）**：补 `encounter` 空状态（`{ queued: null, cooldowns: {}, seenOnce: [] }`）——旧档无奇遇历史从零起掷；导入校验覆盖入队/冷却键 id 白名单、传说限次记录只收传说档且无重复（见 encounters.md §3.5）
- **v7 → v8（2026-11-19 市场事件，已落地）**：补 `market` 空状态（`{ current: null, next: null }`——当月无事件，下个 15 日正常预掷）；清理 `pendingTomorrow.marketMult` 残留（全局行情随旧「坊市行情」事件移除）；导入校验覆盖 current/next 事件 id 白名单（见 market-events.md §3.2）
- **v8 → v9（2026-11-19 图鉴与变异，已落地）**：草药 6→15——`seeds`/`inventory` 补 9 个新键（默认 0）；补 `codex`（`{ unlocked, harvested, mutants }`，由库存反推初始解锁、计数从零起）；残缺记录（缺旧 6 草键的脏档）保持原样交 validate 拦截不静默重建；导入校验覆盖 codex 全草键与数值域（见 herb-codex.md §3.5）
- **v9 → v10（2026-11-21 炼丹坊 / 入定挂起抉择，已落地；两功能共享 v10 窗口，炼丹坊先落地定号）**：补 `alchemy = { brewing: null }` 空炉位；导入校验 brewing 为 null 或 `{ 丹方 id 白名单, doneDay 正整数 }`——**doneDay 不设 ≥ day 下限**（成丹后可多日不领，`doneDay < day` 是合法挂起态，硬校验会误杀存档）；入定挂起抉择随后在同一迁移内补 `encounter.pendingChoice`（见 encounter-choices.md §3.5）
- **v10 → v11（2026-11-24 词根杂交，已落地，DES-LINGZHIJI-HYBRID-001）**：仅补 5 个杂交灵植空键——`seeds`/`inventory` 默认 0、`codex` 默认 `{ unlocked: false, harvested: 0, mutants: 0 }`，旧字段原样交 validate。委托结构（`herb` + 可选 `extra`）向后兼容，旧单草委托零改写免迁移；迁移只在读入时内存升格，下一次 dispatch 持久化时自然写回 v11（惰性回写）。委托校验同步修复存量引用错误：奖励金额原误读 offer 顶层 `x.amount`（恒 undefined → 校验恒 false，**自 v6 起任何生成了委托选项的真实存档重载即被 BAD_SHAPE 拒档**，既有绿测属空转绿），改读 `reward.amount`，并新增 `extra` 异草校验（与主草同草拒绝，见 cultivation-commissions.md §3.3）
- **v11 → v12（2026-11-30 筑基渡劫，已落地，DES-LINGZHIJI-TRIBULATION-001）**：补 `tribulation = { status, session, attempts, best }`——旧档 `realm ≥ 9` 视为已渡（`done`，不回退不补劫），否则 `none`（下次修为入账到 520 自然转 `pending`）；`session` 恒 null、`attempts`/`best` 归零：旧档无渡劫历史，成绩单按全零不显示渡劫行、不造假数据。导入校验覆盖：`status` 三枚举、`attempts` 非负整数、`best` 0-9、会话结构 `validTribSession`（9 道拼写题 `from='review'`/`kind='spell'`/`opts` 空、`answers` 元素为 null/''/非空串、下标 0-8、心灯 1-3——0 心即失败会话随之清空，持久态不存 0 心）。渡劫进行中刷新按会话中间态入档恢复（tribulation.md §3.1）
- **v12 → v13（玩家流程衔接）**：补首轮引导状态，旧档默认关闭引导，其他资源、学习和经营数据保留；字段与校验以 `src/game/types.ts`、`src/game/save.ts` 为准。
- **v13 → v14（2026-12-06 任务堂答题提示，已落地，DES-LINGZHIJI-QUIZ-HINT-001）**：补 `quizDaily.hintsUsedToday = 0`（本现实日已用提示次数，跨现实日由 `clock.syncRealDay` 随 `quizDaily.done` 一并清零；旧档当日从 0 起算不追溯）；进行中的测验会话补 `hints`（逐题提示标记，长度 10、全 `null` = 未用），无会话时 `session` 保持 null，其他数据原样。导入校验覆盖：`hintsUsedToday` 为 0–3 整数；`hints` 长度 10、元素为 `null` 或字符串——选择题元素必须是该题选项且不是正确答案（判对复用 `quiz.isCorrectChoice`，与作答计分同口径），spell 元素必须为 `''`（见 quiz-hint.md「存档」）
- **v14 → v15（2026-12-12，DES-LINGZHIJI-STUDY-REVIEW-001）** 为现有会话补 `mode: 'lesson'`，保留题面、作答、提示与阶段。新专项 `mode: 'review'` 的题量为 1–10，仅含复习词，可处于作答或结果阶段。提示和作答数组与实际题量等长。无会话时 `session` 保持 `null`，存档键沿用 `lingzhiji.save.v1`。
- **v15 → v16（2026-12-12，T98）** 沿用原存档键。读取存档和导入备份时，旧版入定产生的 51 条日志经逐条校验后保留最新 50 条。移除和待决、已领取或冷却中的机缘重复的队列项。旧题提示若排除了正确拼写变体，改排除另一项，保留提示次数和答案。
- 新增可选字段 `pendingTomorrow.infusionCharm`（次日聚灵符）、`fields[].shadeBoost`（本茬已计入遮阴）和 `streak.milestoneDays`（实际领奖日）。旧档根据当天的购符日志恢复次日加成。只有完整打卡历史且从未断签时才回填里程碑日期。旧田没有播种快照时保留原产量，等下次播种再记录相生标记。
- **v16 → v17（2026-12-12，T99）** 记录 `game.meditationDays`，取值为 0、1 或 2，表示未满一个聚灵周期的加速天数。旧档从 0 天开始累计，灵气、作物和进行中的测验保持原样。仅新建角色有开局灵气。v17 缺失该字段或数值越界时拒绝导入，旧版客户端无法读取 v17。
- **v17 → v18（2026-12-12，T101）** 幼兽奇遇记录上次分支，合法值及校验以 CON-LINGZHIJI-SAVE-001 代码为准。旧档无选择历史，从初见开始，既有待决、冷却、图鉴和炉位不变。故事只在对应奇遇结算时前进，挂起、搁下与读档不推进。筑基阶段按已有修为计算。旧客户端不能读取 v18。
- 后续结构变更继续在 `migrations: ((old) => new)[]` 顺序迁移链追加；迁移只在新版本代码中新增，旧档读入即升格后入库——该链是 M2+ 内容扩展的标准通道
- 二期境界扩展等按 PRD §5.2 要求保留已有修为、种植、资源与学习记录，不得清空进度

### 3.4 导出 / 导入（Base64 导码）

```text
导出: SaveData → JSON(UTF-8) → Base64 → 文本域展示 + 复制按钮
导入: Base64 → 解码 → JSON.parse → version 校验 → 字段校验（数值 ≥0、枚举合法、
      结构完整）→ 全部通过才覆盖现有档并重载；任一步失败保留原档并提示原因
```

- 字段校验细则（`BAD_SHAPE`）：田块编号不得重复；测验会话每题 4 个选项互不重复且包含正确释义，已答记录必须是本场题目选项之一
- 校验失败 reason 枚举：`BAD_BASE64` / `BAD_JSON` / `BAD_VERSION` / `BAD_SHAPE` / `SAVE_FAILED`，UI 逐一给出可读文案
- 导入入口为 store 层 `importSaved`：校验通过后**先写入 localStorage 落盘，成功才切换游戏状态**；落盘失败返回 `SAVE_FAILED`，当前游戏与旧存档均保持不变（设置弹层与开始画面共用该入口，导入覆盖前二次确认）
- 提示玩家自行保存导码；清除浏览器数据仍可能丢失本地存档（PRD §14 口径）

### 3.5 损坏恢复

- `load` 解析或校验失败：不覆盖、不删除原字符串（保留人工抢救机会）
- StartScreen 常驻「导入存档码」入口（弹窗粘贴导码 → 导入并继续；有存档时覆盖前确认）；存档损坏时「继续修行」失败提示可导入或重置，「重置开局」需二次确认（将清空原档）

### 3.6 多标签页（PRD §18 P1 在此明确）

- 启动页开始新修行、导入和游戏中的保存均在写入前核对原始存档。比较存档原文也能识别时间戳相同的两次不同写入。
- 游戏页通过 `storage` 事件和轮询检查存档。发现差异时暂停自动结算和当前页的存档写入，弹层默认聚焦「载入最新存档」。
- 「载入最新存档」以当前浏览器存档继续游戏。「留在此页继续」保留本页内存进度，直到下一次有效操作才保存。若此后另一页又更新了存档，会再次提示选择。
- 本地存档仍为一个槽位。若两页恰好同时通过写入前的检查，浏览器按实际写入顺序保存。

## 4. 界面原型

设置弹层（完整布局见 `lingzhiji/ui.md`）：

```text
┌─ 设置 · 存档 ────────────────────────────────────┐
│ [导出存档]  ┌────────────────────────┐           │
│            │ eyJ2ZXJzaW9uIjoxLCJkYXl… │ [复制]   │
│            └────────────────────────┘           │
│ [导入存档]  ┌────────────────────────┐           │
│            │ 粘贴导码…               │ [导入]    │
│            └────────────────────────┘           │
│ （导入前确认「会覆盖当前存档」）                  │
│ ⚠ 导码无效：不是合法的灵植记存档（原档已保留）    │ ← error 态
│ ⚠ 保存失败，请保留导码并检查浏览器存储           │ ← error 态
│ [重置开局]  （二次确认后清空）                   │
└──────────────────────────────────────────────────┘
```

多标签页存档选择

```text
┌─ 其他标签页的存档已更新 ────────────────────────┐
│ 请先选择要继续的进度。留在此页时，下次保存会覆盖浏览器存档。 │
│ [载入最新存档]   [留在此页继续]                   │
└─────────────────────────────────────────────────┘
```

## 5. 交互与异常

| 场景 | 行为 |
|---|---|
| 测验中刷新 | 会话含已答记录完整入档，恢复后继续同一场不重抽（quiz.md） |
| 导码损坏 / 版本不符 | 保留原档 + 明确原因；不部分写入 |
| 导码有效但存储不可写 | 提示「保存失败，请保留导码」，当前游戏与旧档均不变（`SAVE_FAILED`） |
| 月末结算中刷新 | 恢复到 `phase='quota'` 重开弹窗（core-loop.md） |
| 保存失败反复出现 | toast 不刷屏（同类提示合并），设置弹层给出排查建议 |
| 隐私模式首次进入 | 引导文案提示本模式存档不可用，仍可试玩 |

## 6. 验证方式

- vitest：导码往返一致（state → export → import → 深比较）；四类坏导码不覆盖原档；版本不识别拒绝；中间态（测验中 / 月末 / 筑基屏）序列化恢复等价；store 导入成功后进入已保存游戏并落盘，无效导码或写入失败时保留旧档与当前游戏（recovery.test.ts）
- smoke test：PRD §16.3（白天行动后刷新、测验中刷新、导出导入一致、坏码不覆盖）
