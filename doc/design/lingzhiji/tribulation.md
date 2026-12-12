---
doc_id: DES-LINGZHIJI-TRIBULATION-001
doc_type: design
module: lingzhiji
feature: tribulation
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/tribulation.md
  - doc/design/lingzhiji/progression.md
  - doc/design/lingzhiji/quiz.md
  - doc/design/lingzhiji/herb-hybrid.md
  - doc/design/lingzhiji/save.md
---

# 筑基渡劫试炼设计（T83）

> 2026-11-30 复活并随现状修订（用户拍板）：①存档窗口改 **v11→v12**（杂交已占 v11）；②`buildQuestion` 的 `from` 参数为 `'new' | 'review'` 联合类型，渡劫题统一 `from='review'`（全池兜底的新词 `'new'`），来源展示由渡劫 UI 自身表达，不新增自由字符串；③素材 #20/#21 已于 2026-11-29 随旧方向注销出库，按 §3.4 缺省方案（CSS 深紫渐变 + emoji 心灯）实施，如需专属素材另行立项；④e2e 基线 8 例（M5 后）。
>
> 历史注记：2026-11-24 曾随方向调整暂停（farming-goals 优先），本文件保留为备选；2026-11-30 复活为正式设计。

## 1. 需求追溯

- 关联需求：REQ-LINGZHIJI-TRIBULATION-001（全节）
- 覆盖：筑基拦截、渡劫会话与动作、抽题与判分、心灯/超时/结果结算、全屏仪式 UI、成绩单段落、存档 v11→v12、sim 适配、验证方案
- 未覆盖：二期项（失败惩罚、层间天劫、题型混合、专属音效素材）见需求 §2
- 联动：`progression.md`（自动突破口径改拦截）、`quiz.md`（FSRS 评级口径共用）、`save.md`（v12 段随实现更新）

## 2. 契约引用

无新对外契约。渡劫会话结构入 GameState（随存档 v12）；题目结构复用 `QuizQuestion`（`types.ts`）；判分复用 `quiz.ts isCorrectChoice`。

## 3. 技术设计

### 3.1 状态与拦截（progression.ts）

```ts
// GameState 增字段（tribulation.ts 模块持有逻辑）
tribulation: {
  status: 'none' | 'pending' | 'done'   // none=未达标 / pending=雷云压顶 / done=已渡
  session: TribSession | null            // 渡劫进行中的会话（入档，跨刷新恢复）
  attempts: number                       // 失败/作废累计（成绩单「第 N 次渡劫」= attempts + 1）
  best: number                           // 历史最佳击散数（0–9；best===9 即金身）
}
TribSession = { questions: QuizQuestion[9]; idx: number; answers: string[]; hearts: number }
// answers 存玩家输入原文（spell 口径）；hearts 3→0
```

```text
gainCultivation 改造（progression.ts:11，唯一拦截点）:
  s.cultivation += amount
  while (s.realm < 8 && s.cultivation >= REALM_EXP[s.realm + 1]) s.realm++   // 小突破照常
  // 筑基门（本设计）：修为圆满且未渡劫 → 停在练气九层，雷云压顶
  if (s.realm === 8 && s.tribulation.status === 'none' && s.cultivation >= REALM_EXP[9]) {
    s.tribulation.status = 'pending'
    addLog(kind:'event', icon:'⚡', title:'雷云压顶', text:'修为圆满，天劫将至——渡过九道劫雷，方可筑基')
  }
```

- 35 个修为入账调用点**零改动**（拦截封装在唯一入口内部）；pending 态下继续入账只累计不重复触发
- 已 realm=9 的旧档：迁移后 status='done'（realm≥9 即视为已渡，不回退不补劫）
- 突破日志/金光/成绩单链：渡劫成功时由 tribulation 模块显式写 `kind:'breakthrough'` 日志（复用 BreakthroughFlash/MilestoneScreen 现有派生链，零 UI 改造）

### 3.2 动作与模块（tribulation.ts，照 alchemy.ts 样板）

| 动作 | 载荷 | 语义 | 校验失败 |
|---|---|---|---|
| `TRIB_START` | — | pending→开劫：抽 9 题建 session（0 AP） | `TRIB_NOT_PENDING` / `TRIB_IN_PROGRESS` / `INVALID_PHASE`（quota 期拒开） |
| `TRIB_ANSWER` | `{ choice: string }` | 提交当前题：判分→FSRS 评级→心灯/推进/结算 | `TRIB_NOT_IN_SESSION` / `INVALID_TARGET`（空输入） |
| `TRIB_TIMEOUT` | — | 倒计时到点：等效提交空答案（熄灯，UI 定时器发此 action） | 同上 |
| `TRIB_LEAVE` | — | 中途退出：session 作废、attempts+1、status 保持 pending | `TRIB_NOT_IN_SESSION` |

- 作答主流程（`TRIB_ANSWER`/`TRIB_TIMEOUT` 合一内部函数）：
  1. 判分 `isCorrectChoice(session.questions[idx], choice)`（复用 quiz.ts 口径）
  2. FSRS：`learning.cards[norm(word)] = grade(...)`（答对 Good / 答错或超时 Again，复用 quiz answer 的评级通道但不传 hinted——渡劫不开放答题提示，见 [quiz-hint.md](quiz-hint.md)；**不发任务堂奖励**）
  3. 答错/超时 `hearts-1`；`hearts===0` → **失败结算**：session=null、attempts+1、日志「雷云未散」event（tone bad）
  4. `idx+1`；`idx===9` 且 hearts>0 → **成功结算**：session=null、status='done'、realm=9、best=max(best, 击散数)、写 breakthrough 日志（`突破筑基`，text 带「第 N 次渡劫 · 击散 X/9 · 心灯余 Y」）、`best===9` 金身加发随机杂交种子 ×1（HYBRIDS 表随机，gainHerb 之外的 seeds 入账 + 图鉴解锁沿 herb-hybrid §3.3 口径）+ 日志「劫火金身」
- 引擎接入 9 处清单（types GameAction/ReasonCode → GameState 字段 → constants 数据 → tribulation.ts 模块 → engine createInitialState + switch 4 case → save migration/validate → useUiStore 弹层开关 → App.tsx 挂载 → 演出日志）
- `TRIB_ANSWER/TIMEOUT/LEAVE` **不受 phase 门控拦截**（已开的渡劫月末可答完）；仅 `TRIB_START` 校验 phase==='day'

### 3.3 抽题（复用 quiz 基础设施）

```text
TRIB_START 抽题:
  pool = Object.entries(s.learning.cards).filter(state≠0) ∩ libWords(currentLib)   // 已学池
  words = shuffled(rng, pool).slice(0, 9)
  if words.length < 9: 从当前库全池 shuffled 补齐（新词也入劫——释义给足可拼写）
  questions = words.map(w => buildQuestion(rng, entryOf(lib, w), lib, 'spell', 'review'))
  // buildQuestion 调用口径（2026-11-30 修订）：from 为 'new' | 'review' 联合类型
  // （question-types.ts:67），已学池与兜底词统一 'review'（渡劫词均为「考验已学」语义，
  // 来源「渡劫」由 UI 层表达，不写入 from）；全部 spell 题（opts: []），spell 分支恒非 null；
  // rng 走 createRng(s.rngState)（确定性铁律）
```

- 题面给释义（spell 现有形态：释义 + 音标 + 朗读按钮）

### 3.4 UI（TribulationScreen 新组件 + 状态条）

- **待劫状态条**：`tribulation.status==='pending' && !session` 时顶栏（TopBar 日期区旁）显示「⚡ 雷云压顶」金紫呼吸条 → 点击 `TRIB_START`
- **渡劫全屏层** `TribulationScreen`（`fixed inset-0 z-[65]`，与 Milestone 同层；`useModalFocus` + `data-game-modal`）：

```text
┌─ ⚡ 筑基天劫 ──────────────── 第 3/9 道 ─┐
│  ☁️☁️ 渡劫天幕 + 深紫底 + 电光划过      │
│  心灯：三盏灯（亮灭图标区分状态）       │
│ ┌─ 题卡（quiz-paper-texture 纸纹）─────┐ │
│ │ 释义：「照亮」                       │ │
│ │ [朗读 🔊]   i l l u m i _ _ _      │ │
│ │ ┌────────────────────┐  ⏳ 20→0   │ │
│ │ │ 拼写输入…          │  [确认]    │ │
│ └───────────────────────────────────┘ │
└─ [退出渡劫（择日再渡）] ─────────────────┘
```

- 输入框沿用[任务堂拼写](quiz.md)的输入法与长按保护。朗读按钮只标「听发音」，读屏名称不提前显示答案。选词期间倒计时照常进行。
- 倒计时：组件本地 state（`setInterval` 1s 递减）+ 环形/线性进度条；**到 0 发 `TRIB_TIMEOUT` action**（计时器不入档；刷新恢复后当前题计时重置满 20s）
- 答对反馈：题卡金光脉冲（复用 `fx-flash-gold`）+「劫雷击散」飘字 → 下一题（自动重置输入与聚焦，抄 QuizModal spell 模式；回车提交延后到按键事件结束，防末题成绩单被同一次回车点掉——T88）
- 答错反馈：心灯切换熄灭图并轻微下沉 + 显示正确拼写（1.5s）→ 下一题；第 3 错全灭 → 失败屏「雷云未散，择日再渡」→ [回灵田]
- 成功：9 题答完 → 全屏金光爆发（复用 BreakthroughFlash 样式与 `fx-breakthrough-*` 关键帧）→ realm=9 → 现有 MilestoneScreen 链自动接管（含 §3.5 渡岩段落）
- reduced-motion：雷云/电光/金光全部静态降级；倒计时为数字+进度条（无动效依赖）
- 素材：2026-12-02 T85 补充渡劫天幕和心灯亮灭图（`roadmap-assets.md` #20/#21）；天幕叠在深紫底上，保留题面文字对比度，失败屏复用相同背景。
- BGM：渡劫层进出切 scene（沿 QuizModal 23-26 先例；复用现有曲目不新增音频素材）

### 3.5 成绩单段落（MilestoneScreen 增量）

- `MilestoneScreen` Rows 列表加一行（status==='done' 时）：`天劫：第 N 次渡劫 · 击散 best/9 · 心灯余 (3-容忍)`；`best===9` 附加「劫火金身」金色徽记（派生展示，不入档）
- 渡劫未完成不会到 MilestoneScreen（realm=9 前置），无空态

### 3.6 sim 适配

- 渡劫模型：修为 ≥520 时按正确率 p 二项结算（9 题 3 容错；p=0.85 默认，p=0.70/0.95 敏感性两档）；未过 → 隔 1 游戏日重试（模拟「再背一天」）
- 对照验收：daily1 策略筑基现实日线（69 线基准）不劣化——渡劫重试延迟计入
- sim 不产生 TRIB action（引擎直调 tribulation 结算函数或旁路模拟，按 sim 现有架构取最贴合路径，实现时定）

## 4. 界面原型状态表

| 状态 | 表现 |
|---|---|
| 未达标（status none） | 无任何 UI 变化（与现版一致） |
| 雷云压顶（pending） | 顶栏状态条 + 日志/ toast；日常操作全部照常 |
| 渡劫中（session≠null） | 全屏层独占；刷新恢复到当前题（计时重置）；[退出渡劫] 显眼常驻 |
| 失败 | 全屏失败屏 → 退回日常（雷云仍在，可再渡）；零损耗 |
| 金身渡劫 | 成功金光 + 「劫火金身」日志 + 杂交种子 toast |
| 旧档 realm=9 | 迁移 status='done'，MilestoneScreen 已看过则无重放（milestoneShown 现有逻辑） |

## 5. 交互与异常

| 场景 | 行为 |
|---|---|
| 渡劫中跨游戏日/月末 | 会话不随 endDay 清空；月末 quota 期 TRIB_ANSWER/TIMEOUT/LEAVE 放行、TRIB_START 拒（§3.2 口径） |
| 渡劫中做其他行动 | 引擎不锁（全屏 UI 独占；测试绕 UI 时其他 action 与渡劫会话并存不破坏——session 只被 TRIB_* 改写） |
| 刷新（渡劫中） | 恢复会话：题目/进度/心灯/已答完整还原，当前题倒计时重置 |
| 超时瞬间同时点击提交 | dispatch 串行天然防竞态：先到者生效，后到 `TRIB_NOT_IN_SESSION`/idx 已推进按 INVALID_TARGET 拒 |
| 已学词不足 9 | 全池补齐（§3.3），不阻断开劫 |
| 金身奖励入档 | 随成功结算原子入账（同一 dispatch）；杂交草未解锁时同步置 codex.unlocked |
| 倒计时与 reduced-motion | 倒计时纯数字+条，无动效依赖；到点必发 action（不可关闭计时逃避） |

## 6. 验证方式

1. vitest（新 `tribulation.test.ts`）：拦截（520 停在练气九层/小突破照常/pending 重复入账不重触发）、抽题确定性（同 rngState 同题序）与已学池优先+全池兜底、判分/FSRS 评级入账、心灯熄灭与失败零损耗（渡劫前后全状态深比较）、成功筑基链（realm=9+breakthrough 日志+成绩单派生）、金身种子入账、刷新恢复等价（序列化→反序列化继续作答结果一致）、迁移校验（**v11→v12** status 口径：realm≥9 视为已渡、会话校验 spell opts 空数组）
2. 全量回归 + typecheck；sim 500 局三档 p 对照（§3.6）
3. 无头实机：debug 催修为 → 雷云条 → 渡劫三路（全对金身/带错通过/心灯灭尽）→ 筑基成绩单含渡劫段 → 继续游玩
4. e2e：渡劫走查（spell 答案从 state 读词输入；超时路径用时钟 mock 或调短常量）+ 现有 8 用例回归（M5 后基线）

## 7. 实施时同步项（阶段 1 清单）

- `progression.md`（自动突破改拦截口径）与 `save.md`（**v11→v12 段**，2026-11-30 修订：杂交已占 v11，渡劫独占 v12）随实现转 in-review 同批更新；`quiz.md` 补「渡劫复用评级口径」一句
- 倒计时秒数（TRIB_SECONDS=20）、心灯数、金身奖励量为 constants 常量，实机试玩后可调不改结构
