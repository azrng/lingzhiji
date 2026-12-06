---
doc_id: DES-LINGZHIJI-QUIZ-HINT-001
doc_type: design
module: lingzhiji
status: approved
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
- 落地细节：按钮用共用 `Btn`（secondary）；禁用态保留名称并写明原因（已用提示 / 今日提示已用完），不靠降低透明度表达；悬停说明「选择题排除一个错误项，拼写题显露首字母」；作答后按钮保留但禁用（不可补用）。排除项的无障碍名称带「（提示已排除）」后缀，作答后仍保留划线以便回看。拼写题进题即聚焦输入框（T89 补挂输入框 ref：T88 时注释声称「焦点落输入框」，但 ref 未挂到输入框上、实际未聚焦）。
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

需求与设计于 2026-12-06 经用户确认置 approved 后进入阶段 1；阶段 1 验证方式为 typecheck、vitest、e2e 与实机走查（桌面 / 窄屏双视口截图核对提示按钮与排除展示），结果见落地记录。

## 落地记录（2026-12-06）

- 改动范围：`constants.ts`（`QUIZ_DAILY_HINTS`）、`types.ts`（`QuizSession.hints`、`quizDaily.hintsUsedToday`、`QUIZ_HINT`、`NO_HINTS`）、`clock.ts`（跨现实日清零）、`quiz.ts`（`useHint`，`answer` 传 hinted）、`srs.ts`（`grade` 可选参 hinted）、`engine.ts`（初始态与动作接线）、`save.ts`（v14 迁移与校验，判对复用 `isCorrectChoice`）、`reasonText.ts`、`QuizModal.tsx`；渡劫 `TribulationScreen` 零改动。
- 实测 FSRS（ts-fsrs 当前参数、短期记忆关闭）：新词 Hard +2 天 / Good +3 天 / Again +1 天；同一张卡再次复习，Hard 态卡 Hard +4 天 vs Good +7 天、Good 态卡 Hard +9 天 vs Good +14 天；稳定卡（stability 10）Hard +23 天 vs Good +32 天。Hard 在各记忆状态下都早于 Good，验收标准「提示后答对复习更早」成立。
- 验证：`npm run typecheck` 通过；vitest 321/321（新增 `quiz-hint.test.ts` 17 例，`clock.test.ts` 补跨日清零断言，9 个测试文件的存档版本锁 13 → 14）；e2e 12/12（新增提示路径用例：四题型 → 用尽 → 刷新恢复 → 调试面板跨现实日 → 加练共享；渡劫用例补「无提示入口」断言）；`npm run build` 通过；生产构建 preview 上桌面 1280×800、窄屏 390×844、纯键盘三遍走查无控制台错误，窄屏无横向溢出。
- 用例有效性自检（变异）：去掉 Hard 降级、错误选项池不排除正确项、`answer` 不传 hinted、用提示后不交还焦点——四处变异均被对应用例或 e2e 抓住。
- 走查发现：窄屏下拼写题「确认拼写」按钮文字折行（390 宽两行、320 宽折成四行并横向溢出；输入框固定 `w-64`、放不下时与按钮按比例收缩所致，T89 之前已存在）——已随 T90 修复：输入框 `min-w-0` 可收缩、按钮 `shrink-0` 保持单行，渡劫层同写法的拼写行一并修正。
