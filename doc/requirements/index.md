---
doc_id: REQ-INDEX
doc_type: requirement-index
module: root
status: approved
last_updated: 2026-12-12
---

# 需求索引

## 项目目标

做一款单机网页小游戏：修仙种田经营游戏为主体——种灵田、育灵植、供宗门、修自身，任务堂背单词是其中一条线路（PRD §1，2026-11-15 修订）。题材为仙侠手账风《灵植记》。

## 模块清单

| 模块 | 功能 | 文档 | 状态 | 说明 |
|---|---|---|---|---|
| lingzhiji | 玩家流程衔接 | `lingzhiji/player-journey.md` | approved | 首轮引导、当前要事和筑基后杂交衔接，已落地 |
| lingzhiji | 灵植记 PRD v0.1 | `lingzhiji/v0.1-prd.md` | approved | MVP：灵草种植阶梯 + 定额缴纳 + 任务堂背单词 + 修为境界（目标筑基） |
| lingzhiji | 灵植堂委托（M6b） | `lingzhiji/cultivation-commissions.md` | approved | 月度可选委托，为已有灵草增加目标与用途；2026-11-19 接引擎落地 |
| lingzhiji | 时间解耦与节奏压缩（T49） | `lingzhiji/time-decouple.md` | approved | 入定快进+生长期÷3+删地力透支+测验奖励锚现实日；设计见 `design/lingzhiji/time-decouple.md` |
| lingzhiji | 奇遇系统（三档机缘，T55） | `lingzhiji/encounters.md` | approved | 普通/特殊/传说·机缘三档；特殊档预告绑定必兑现；v1 自动结算 |
| lingzhiji | 灵植图鉴与稀有变异（T56） | `lingzhiji/herb-codex.md` | approved | 草药 6→15 首批扩容+收获时 3% 变异株+只读图鉴弹层；关键选型按推荐案确认 |
| lingzhiji | 市场事件与行情周期（T57） | `lingzhiji/market-events.md` | approved | 月度市场事件池（炼丹大会/宗门采购等）+15 日预告下月+按草定向系数；移除旧全局行情事件 |
| lingzhiji | 入定挂起抉择 | `lingzhiji/encounter-choices.md` | approved | 入定中特殊/传说奇遇挂起，出关二选一结算；选择式奇遇二期提前；已落地（T63 确认后实施） |
| lingzhiji | 炼丹坊（T63） | `lingzhiji/alchemy.md` | approved | 灵草+灵石+灵气→丹药→修为/心得；5 丹方+炉位；灵石消耗端与高阶草价值倍增；已落地（T63 确认后实施） |
| lingzhiji | 灵植词根杂交（T80 落地） | `lingzhiji/herb-hybrid.md` | approved | 词根作遗传因子：15 草词根表+5 组确定性配方+邻作相融触发+杂交灵植 realm=9 长线；已随 T80 落地并于 2026-11-29 数值定稿 |
| lingzhiji | 筑基渡劫试炼（T83） | `lingzhiji/tribulation.md` | approved | 修为 520 拦截 + 9 题限时拼写渡劫，零惩罚可重试；2026-11-30 复活并落地 |
| lingzhiji | 杂交与委托种植目标（T80） | `lingzhiji/farming-goals.md` | approved | 杂交提示、组合委托、筑基后图鉴目标；替代渡劫门槛方向；已随 T80 落地 |
| lingzhiji | M5 场景系统（T71–T73） | `lingzhiji/scenes.md` | approved | 五场景导航（灵田/藏经阁/坊市/大殿/洞府）+ 功能内嵌；引擎零改动 |
| lingzhiji | 任务堂答题提示（T89） | `lingzhiji/quiz-hint.md` | approved | 选择题排除一项+拼写露首字母；每现实日 3 次跨场次共享；提示后答对记 Hard；渡劫不适用 |
| lingzhiji | 学习记录与移动端续档（T96） | `lingzhiji/study-review.md` | approved | 分库学习记录、到期词专项复习、移动端续修入口前移 |
| lingzhiji | 成语拾字 | `lingzhiji/idiom.md` | approved | 藏经阁五题补字、释义例句与错题再试 |

## 跨模块公共约束
- 普通功课的抽题、判分与奖励口径见 `lingzhiji/v0.1-prd.md` §8。到期词专项沿用答题口径，独立的抽题与结算规则见 `lingzhiji/study-review.md`。
