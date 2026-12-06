---
doc_id: DES-LINGZHIJI-QUIZ-HINT-001
doc_type: design
module: lingzhiji
status: in-review
last_updated: 2026-12-06
relations:
  - doc/requirements/lingzhiji/quiz-hint.md
  - doc/design/lingzhiji/quiz.md
  - doc/design/lingzhiji/srs-audio.md
  - doc/design/lingzhiji/save.md
  - doc/design/lingzhiji/tribulation.md
---

# 任务堂答题提示设计

## 需求追溯

对应 REQ-LINGZHIJI-QUIZ-HINT-001：选择题排除一项、拼写露首字母、每现实日 3 次、提示后答对记 Hard、渡劫不适用。本次覆盖任务堂答题阶段的全部提示行为与存档迁移；不改抽题链、奖励、合格线与题面生成，不涉及渡劫会话。

## 契约引用

存档事实来源为 CON-LINGZHIJI-SAVE-001 已落地口径（`src/game/types.ts` + `src/game/save.ts`，代码为最终事实来源；历史草案已标 superseded）。本次存档 v13 → v14 沿既有迁移链：`migrations` 追加一项补默认值，`validate` 同步新增字段校验。词库契约不受影响。

## 技术设计

### 存档（v13 → v14）

| 字段 | 位置 | 含义 |
|---|---|---|
| `hintsUsedToday: number` | `quizDaily` | 本现实日已用提示次数（0–3）；跨现实日由 `clock.syncRealDay` 随 `quizDaily.done` 一并清零（时间轴锚现实日，与既有机制同源，不另存日期字段） |
| `hints: (string \| null)[]` | `quizDaily.session` | 逐题提示标记。`null` = 未用；选择题 = 被排除的错误选项文本（刷新后仍排除同一项，确定性）；spell = `''`（已用标记，显露的首字母由 UI 从 `q.word` 现算，不入档） |

迁移 v13→v14：`quizDaily.hintsUsedToday = 0`；进行中 session 补 `hints: Array(10).fill(null)`。`validate` 校验：`hintsUsedToday` 为 0–3 整数；`hints` 数组长度 10、元素 `null` 或字符串——选择题元素必须 ∈ opts 且 ≠ 正确答案，spell 元素必须为 `''`；脏档按既有口径整体拒绝（BAD_SHAPE）。

### 引擎动作 `QUIZ_HINT`

- 校验链（任一失败零副作用）：会话存在且 `phase === 'testing'` → 本题未作答（`answers[idx] === null`）→ 本题未用提示（`hints[idx] === null`）→ `hintsUsedToday < QUIZ_DAILY_HINTS`（新常量 = 3，constants.ts，与 DAILY_AP 呼应）。
- 效果：选择题用当前 rng 从错误选项中取一，写入 `session.hints[idx]`；spell 写 `''`；`quizDaily.hintsUsedToday += 1`。走 rngState 保证可复现，与全项目随机口径一致。
- 失败 reason：复用 `ALREADY_DONE`（已用 / 已答）与 `INVALID_TARGET`（无会话 / 非答题相）；新增 `NO_HINTS`（今日提示已用完），`reasonText` 补文案「今日提示已用完，明日再来」。
- FSRS：`srs.grade` 增加可选参数 `hinted`——`correct && hinted` 时评级 Hard（其余不变，既有调用不传即向后兼容）。`quiz.answer` 从 `session.hints[idx] !== null` 判断；评级仍作答时即时入账。渡劫 `tribulation.answer` 不传 hinted，行为不变。

### 界面（QuizModal · Testing）

- 题卡下方加提示按钮「💡 提示（剩 N）」：仅作答前（`chosen === null`）、本题未用且 `hintsUsedToday < 3` 时可用；点击 `QUIZ_HINT` 后按钮就地灰显为「已用提示」。次数用尽时按钮不可用并显示「今日提示已用完」。按钮不抢焦点：点击后焦点交还作答区（选项首项或拼写输入框）。
- 选择题被排除项：对应选项按钮灰显、删除线、不可点击（`disabled`）；刷新后按 `session.hints[idx]` 恢复同一排除项。
- spell 已用提示：输入区上方显示「首字母：X」；不自动填入输入框。
- 渡劫（TribulationScreen）不加提示入口，本次零改动。
- 每日剩余次数 = `QUIZ_DAILY_HINTS − hintsUsedToday`，跨场次自然共享。

### 原型与基线

任务堂界面基线为 QuizModal 沉淀型页面（scenes.md 体系内保留弹层形态）。本次属既有布局内的字段级增删（加一个按钮 + 排除展示），按 frontend-AGENTS「原型设计与确认」跳过条件免原型专项；实现即基线更新。

## 界面线框

```text
任务堂 · 答题（选择题，提示可用态）
┌──────────────────────────────────────────┐
│ 选出正确释义            第 3/10 题        │
│ ┌──────────────────────────────────────┐ │
│ │        abandon  [ə'bændən]           │ │  ← 题卡（拓片纸纹）
│ └──────────────────────────────────────┘ │
│ [选项 A]  [选项 B 已被提示排除（灰、划线）] │
│ [选项 C]  [选项 D]                        │
│ [💡 提示（剩 2）]        ✗/✓ 反馈区…      │
└──────────────────────────────────────────┘

拼写题 · 已用提示态
┌──────────────────────────────────────────┐
│ 灵种拼写 · 拼出对应的英文词               │
│        n. 放弃                           │
│ 🔊  首字母：a                            │
│ [拼写输入框____]  [确认拼写]              │
│ [提示已用]                               │
└──────────────────────────────────────────┘

状态映射：loading = 沿用现有页面（无异步）；empty = 不适用（按钮恒有题面）；
error = 次数用尽「今日提示已用完」（灰显，不弹窗）；no-permission = 不适用
（渡劫界面无此按钮，属范围外而非权限态）。
```

## 交互与异常

- 操作流程：作答前点提示 → 按钮就地灰显（选择题对应选项同步灰显 / 拼写显示首字母）→ 正常作答；全程不中断答题焦点流。
- 状态流转：未用（可点）→ 已用（灰显、排除生效）→ 作答 → 反馈（Hard/Good 按提示分流）→ 下一题。次数独立于题流转。
- 边界：用尽后不可用不报错；作答后不可补用（ALREADY_DONE）；无会话时动作被引擎拒绝（UI 层按钮本就不渲染）。
- 恢复：刷新后从存档恢复剩余次数与逐题提示标记，排除项不变。
- 验证方式：vitest（动作校验链 / 排除项正确性 / Hard 评级 / 迁移 / 校验拦截）、e2e（注入会话走提示路径：四题型、次数共享、刷新恢复、跨日重置）、桌面与窄屏走查；渡劫回归确认无提示入口。

## 验证与阶段门控

需求与设计均为 in-review，用户确认后置 approved 进入阶段 1 实施；实现后运行 typecheck、vitest、e2e 与实机走查，桌面 / 窄屏双视口截图核对提示按钮与排除展示。
