---
doc_id: DES-LINGZHIJI-STUDY-REVIEW-001
doc_type: design
module: lingzhiji
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/study-review.md
  - doc/design/lingzhiji/scenes.md
  - doc/design/lingzhiji/quiz.md
  - doc/design/lingzhiji/srs-audio.md
  - doc/design/lingzhiji/save.md
  - doc/design/lingzhiji/ui.md
---

# 学习记录、到期词复习与回访入口设计

## 需求追溯

对应 REQ-LINGZHIJI-STUDY-REVIEW-001。实施顺序为藏经阁及答题、移动端启动页、生产回归验证。学习记录使用既有累计数据，本次范围为词库进度、复习专项及回访入口。

## 契约引用

沿用 CON-LINGZHIJI-SAVE-001 与 CON-LINGZHIJI-WLIB-001。存档结构以 `src/game/types.ts` 和 `src/game/save.ts` 为准，词库以 `src/data/words/` 为准。专项沿用正常答题会话，增加区分用途的字段，版本 v14 → v15。迁移把旧会话标为普通功课，保留题目、答案、索引、提示和阶段。校验按用途限制题量、题源和允许阶段，答案与提示数组与题量一致。导入、导出、刷新恢复继续走现有存档管道。

## 技术设计

- 学习概览读取 `learning.libs`，从 `learning.cards` 按词库成员和现实日派生到期数。显示和出题使用同一套筛选规则，现实日沿用凌晨 4 点的项目口径。在进入、回到前台和跨日时刷新概览。既有统计字段、词库和已安排的复习日期由原存档继续承载。
- 专项通过引擎开一场指定词库的会话，沿用题型注册表、题面、判分和提示限制。候选为当前库的到期词，按到期顺序取首批。专项从作答阶段开始，题号和结果分母读取会话实际题量。普通功课保留固定十题和先学后测流程。
- 沿用现有即时 FSRS 评级。确认专项结果时共用学习统计逻辑，不进入资源奖励、打卡或题型场次累计。关闭界面保留共享会话，用户可继续完成；同一词跨词库使用一张复习卡，答题统计归本场词库。
- 继续修行沿用启动页目前的按需加载、存档校验和失败处理。窄屏入口和左右分栏入口使用相同的动作，当前可见位置承接加载和失败反馈。

## 界面

- 复用 React/Tailwind 和现有纸色、青绿色控件。2026-12-12 用户确认设计并要求直接实现正式功能。
- `src/components/LibraryScene.tsx` 的功课概览下新增「学习记录」，含四、六级记录、到期数和明确的复习入口。已开始的会话显示可续答状态。
- `src/components/QuizModal.tsx` 复用答题界面，专项标题显示「到期词复习」，结果突出正确题数和复习反馈。关闭后焦点回到触发入口。
- `src/screens/StartScreen.tsx` 在上下堆叠布局中，把有档续修入口放在标题与选角之间。验证已有存档、无存档、加载和失败状态。

## 边界与验证

- 开始时以引擎重算为准。过期视图中无可用到期词时提示刷新后的结果。已有答题占用时显示继续入口；词库无法生成有效题目时提示原因，保留原计划。
- 开档测试涵盖旧版进行中普通会话、单题专项、十题专项、关闭续答、跨日和当前会话互斥。错答、使用提示和答对的调度仍走既有 FSRS 评级，专项完成后验证普通功课奖励和打卡。
- Playwright 覆盖藏经阁的空态与复习闭环，以及 390×844 移动启动页的续档、失败反馈、焦点顺序和资源按需加载。
