---
doc_id: DES-INDEX
doc_type: design-index
module: root
status: approved
last_updated: 2026-12-12
relations:
  - doc/index.md
  - doc/requirements/lingzhiji/v0.1-prd.md
---

# 设计索引

| 模块 | 功能 | 文档 | 状态 | 关联需求 |
|---|---|---|---|---|
| lingzhiji | 玩家流程衔接 | `lingzhiji/player-journey.md` | approved | REQ-LINGZHIJI-JOURNEY-001 |
| lingzhiji | 总体技术设计（分层 / 技术栈 / 随机数 / 测试策略） | `architecture.md` | approved | REQ-LINGZHIJI-001 |
| lingzhiji | 核心循环（时间 / AP / 日结算 / 随机事件） | `lingzhiji/core-loop.md` | approved | REQ §2 §4 §7 §11 |
| lingzhiji | 灵田种植（播种 / 浇灌 / 收获 / 开荒 / 灌注） | `lingzhiji/farming.md` | approved | REQ §3 §5.2 §6 |
| lingzhiji | 任务堂背单词（抽题 / 测验 / 错词池 / 功法） | `lingzhiji/quiz.md` | approved | REQ §8 |
| lingzhiji | 经济（资源 / 坊市 / 宗门定额） | `lingzhiji/economy.md` | approved | REQ §5 §9 §10 |
| lingzhiji | 境界修行（修为 / 突破 / 筑基结算） | `lingzhiji/progression.md` | approved | REQ §5.2 §5.3 §8.4 |
| lingzhiji | 存档（持久化 / 导入导出 / 多标签页） | `lingzhiji/save.md` | approved | REQ §14 §16 |
| lingzhiji | 界面结构与状态（布局 / 线框 / 状态映射） | `lingzhiji/ui.md` | approved | REQ §13 |
| lingzhiji | 现实日锚（晨露 / 地力 / 道心 / 修行日历 / 存档 v2） | `lingzhiji/real-day.md` | approved | REQ §19 |
| lingzhiji | 氛围包音频候选（M3 前置素材选定：BGM 2 首 + 音效 10 个及备选） | `lingzhiji/mood-pack-audio.md` | approved | REQ §19 / tasks T25 M3 方向 |
| lingzhiji | 氛围音频（BGM 场景切换 / 音效映射 / 声音开关） | `lingzhiji/audio-impl.md` | approved | REQ §20 |
| lingzhiji | 界面动效包（收获飘字 / 摇摆 / toast / 粒子 / 降级） | `lingzhiji/motion-pack.md` | approved | REQ §21 |
| lingzhiji | 种田深化第一批（特质 / 地力轮作 / 邻作 / 物候 / 存档 v3） | `lingzhiji/farming-depth.md` | approved | REQ §22 |
| lingzhiji | 灵植堂委托（M6b） | `lingzhiji/cultivation-commissions.md` | approved | REQ-LINGZHIJI-COMMISSION-001 |
| lingzhiji | M2 学习强化（FSRS 调度 / 发音 / ECDICT 音标 / 题型注册表 / 存档 v4） | `lingzhiji/srs-audio.md` | approved | REQ §8.1 §8.5 §8.6 |
| lingzhiji | 扩展路线与素材清单（M2–M5 方向 / 13 项素材规格 / 调研事实，自 T25 吸收） | `lingzhiji/roadmap-assets.md` | approved | REQ §19 §20 §21 |
| lingzhiji | 时间解耦与节奏压缩（入定 / 生长期÷3 / 删地力透支 / 测验锚现实日 / 存档 v5） | `lingzhiji/time-decouple.md` | approved | REQ-LINGZHIJI-TIME-001 |
| lingzhiji | 奇遇系统（三档机遇 / 预告绑定兑现 / 存档 v7） | `lingzhiji/encounters.md` | approved | REQ-LINGZHIJI-ENCOUNTER-001 |
| lingzhiji | 灵植图鉴与稀有变异（草药 6→15 / 收获 3% 变异 / 图鉴弹层 / 存档 v9） | `lingzhiji/herb-codex.md` | approved | REQ-LINGZHIJI-CODEX-001 |
| lingzhiji | 市场事件与行情周期（月度事件池 / 15 日预告下月 / 按草定向系数 / 存档 v8） | `lingzhiji/market-events.md` | approved | REQ-LINGZHIJI-MARKET-001 |
| lingzhiji | 入定挂起抉择（特殊奇遇挂起 / 出关二选一 / 存档 v10 共享窗口） | `lingzhiji/encounter-choices.md` | approved | REQ-LINGZHIJI-ECHOICE-001 |
| lingzhiji | 炼丹坊（5 丹方 / 炉位 / 成丹即服 / 存档 v10 共享窗口） | `lingzhiji/alchemy.md` | approved | REQ-LINGZHIJI-ALCHEMY-001 |
| lingzhiji | 灵植词根杂交（词根表 15 / 配方 5 组 / 相融收获结算 / 存档 v11 共享窗口） | `lingzhiji/herb-hybrid.md` | approved | REQ-LINGZHIJI-HYBRID-001 |
| lingzhiji | 筑基渡劫试炼（T83） | `lingzhiji/tribulation.md` | approved | REQ-LINGZHIJI-TRIBULATION-001 |
| lingzhiji | 杂交与委托种植目标（T80） | `lingzhiji/farming-goals.md` | approved | REQ-LINGZHIJI-FARMING-GOALS-001 |
| lingzhiji | M5 场景系统（T71–T73） | `lingzhiji/scenes.md` | approved | REQ-LINGZHIJI-SCENES-001 |
| lingzhiji | 任务堂答题提示（T89） | `lingzhiji/quiz-hint.md` | approved | REQ-LINGZHIJI-QUIZ-HINT-001 |
| lingzhiji | 学习记录与移动端续档（T96） | `lingzhiji/study-review.md` | approved | REQ-LINGZHIJI-STUDY-REVIEW-001 |
| lingzhiji | 成语拾字 | `lingzhiji/idiom.md` | approved | REQ-LINGZHIJI-IDIOM-001 |

契约：存档契约 CON-LINGZHIJI-SAVE-001 已落地为 `src/game/types.ts` + `src/game/save.ts`（代码为事实来源，历史草案 `doc/contracts/lingzhiji/save-data.md` 已标 superseded）；词库 JSON 索引见 `doc/contracts/lingzhiji.md`。

原型：初版交互原型 `prototype/lingzhiji/game-proto/` 已随 T71 场景化删除（2026-11-29，其布局早已沉淀进正式实现）；M5 起界面基线为 `lingzhiji/scenes.md` 沉淀型原型（选型决策历史见 `lingzhiji/ui.md` §3.6，布局定稿为侧边日志构图）。

> 阶段流转：PRD 与全部设计文档均为 `approved` 后方可进入阶段 1；界面原型按 frontend-AGENTS.md「原型设计与确认」另行确认，视觉 token 以 `design-system.yaml`（当前为候选值）为准。
