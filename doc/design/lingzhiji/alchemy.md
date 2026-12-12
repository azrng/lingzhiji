---
doc_id: DES-LINGZHIJI-ALCHEMY-001
doc_type: design
module: lingzhiji
feature: alchemy
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/alchemy.md
  - doc/design/lingzhiji/economy.md
  - doc/design/lingzhiji/save.md
  - doc/design/lingzhiji/core-loop.md
---

# 炼丹坊设计（T63）

> 状态：approved（2026-11-21 用户确认「炼丹坊 + 入定挂起依次开发」后随实施置稿；2026-11-23 T67 校准经用户确认「门控移至筑基」）。存档 v10 与入定挂起抉择共享窗口，炼丹坊先落地定号。

## 1. 需求追溯

- 关联需求：REQ-LINGZHIJI-ALCHEMY-001（全节）
- 覆盖：丹方表、炉位状态机、动作与校验、洞府炼丹坊、存档 v10、sim 方案
- 未覆盖：丹药库存、buff 类效果、多炉位（需求 §2 不包含）

## 2. 契约引用

无新对外契约。`s.alchemy` 新增随存档 v10；效果只复用修为/心得（`gainCultivation` 统一口）。

## 3. 技术设计

### 3.1 丹方表（constants.ts ELIXIRS，sim 校准定稿）

| id | 名称 | 境界 | 材料 | 灵石 | 灵气 | 天数 | 效果 |
|---|---|---|---|---|---|---|---|
| juqi | 聚气丹 | 0 | 青灵草×5 | 10 | 1 | 3 | 修为 +10 |
| ningshen | 凝神丹 | 2 | 凝露花×3 紫云芝×1 | 30 | 1 | 4 | 心得 +25 |
| peiyuan | 培元丹 | 4 | 金铃藤×2 玄参×2 | 60 | 2 | 5 | 修为 +60 |
| longxue | 龙血丹 | 6 | 碧髓竹×2 幽冥花×2 龙血藤×1 | 120 | 2 | 6 | 修为 +150 |
| tianxin | 天心丹 | 9 | 天心莲×2 紫金葫芦×1 | 200 | 3 | 7 | 修为 +320 |

- 数值原则：丹药修为效率略高于「卖草买残卷」路径（价值倍增来源）；**sim 500 局校准定稿**——初版聚气丹 +15 使筑基提速 16%（>10% 硬上限），下调至 +10 后提速恰 10.0%（40→36 游戏日）、定额达成率 96.0%（≥95% 目标线，与基线 97.0% 差 1 点属波动）
- 表内天数为基础丹期。筑基中期起，新开炉减少 1 天，最低 1 天。丹方预览和实际开炉共用 `brewDays`，已在炉中的丹仍按原完成日领取。
- 材料跨草组合刻意制造「种什么」的规划决策（如龙血丹需要 r5+r6+r6 三草接力）
- 天心丹定位（T67 校准，2026-11-23）：开炼门 realm 8→9，收正为「筑基后长线内容」——练气九层（修为 ≥410）单颗 +320 三倍覆盖筑基缺口 110、服即通关（T66 走查遗留③）；且练气九层内修为 410~520 浮动，任何正数丹效都无法稳健避开终局跨越，只能以门控收正。筑基四阶段保留 +320，初期到中期需 380 修为，刚渡劫时一颗仍需配合经营或功课；龙血丹（境界 6）在练气九层后期可小幅跨越筑基（溢出 ≤40），实测凑料时机稀疏，接受不改

```ts
interface ElixirDef { id; name; realm; herbs: Partial<Record<HerbId, number>>; stones; qi; days; effect: { kind: 'cultivation' | 'insight'; amount } }
```

### 3.2 状态与动作

```ts
// types.ts（存档 v10）
s.alchemy = { brewing: { recipe: ElixirId; doneDay: number } | null }
// actions
ALCHEMY_BREW { recipe: ElixirId }   // 校验序：境界→炉位空→材料→灵石→灵气；一次性扣除；doneDay = s.day + brewDays(s, recipe)
ALCHEMY_COLLECT                      // s.day >= doneDay → 效果生效 + 日志「丹成 · <名>」；炉位清空
```

- endDay 不主动结算炉位（领取时比对 doneDay 即可，无每日管线改动）；入定批量推进 s.day 天然使 doneDay 相对提前
- phase 门控沿全局口径；ReasonCode 复用（REALM_LOCKED / NO_HERB / NO_STONES / NO_QI / ALREADY_DONE 炉位占用 / NOT_MATURE 未成丹）

### 3.3 洞府炼丹坊

- 从洞府选「炼丹坊」进入 `AlchemyContent`。炉位有丹且当日达到 `doneDay` 时，洞府入口和炼丹坊页签显示「丹成可领」徽记。
- 上部炉位卡展示空闲、剩余天数或「领取」按钮。下部五行丹方展示材料、持有数、消耗、效果及开炼条件。可开炼时显示扣料后的定额折算量，低于目标时提醒补足，刚好达标时，第 1 至 20 天提醒灵雀风险，第 21 至 30 天显示护仓状态。若本次开炉会占用已接委托的材料，逐种显示需要补回的株数。不可开炼时直接显示原因，区分丹炉使用中和丹成待领取。

```text
┌ 炼丹坊 ─────────────────────────────┐
│ 🔥 炉位：炼制中 · 龙血丹（剩 2 天）    │
│ ─────────────────────────────────  │
│ 聚气丹  青灵草×5 · 10灵石 · 1灵气     │
│         3 天 → 修为 +10    [开炼]    │
│ …（5 行，境界锁行灰显）                │
└─────────────────────────────────────┘
```

状态：全部纯本地渲染；loading/error 不适用。

### 3.4 存档 v10

- v9 → v10：`alchemy: { brewing: null }` 补空；导入校验：brewing null 或 { recipe 白名单, doneDay 正整数 }。
  **实施修订**：doneDay 不设「≥ day」下限——成丹后可多日不领（`doneDay < day` 是合法挂起态），硬校验会误杀此类存档（与 T45 save.validate 误杀同类风险，save.md §3.3 已同步）

## 4. 交互与异常

| 场景 | 行为 |
|---|---|
| 炉位占用再开 | ALREADY_DONE（按钮禁用 + title 说明） |
| 成丹日恰为月末 | quota 相不能领，出关后领（phase 门控） |
| 材料草被同时用于委托交付 | 开炼已扣的不受影响；未开炼的按开炼时点校验 |
| 旧档导入 | 补空炉位 |

## 5. 验证方式

1. vitest：开炼校验序与扣除、doneDay 推进（入定快进等价）、领取效果与炉位释放、互斥、v10 迁移与校验
2. sim 500 局：新 `炼丹策略`（高境界草全部炼丹）对照基线——筑基提速 ≤10%、定额达成率不劣化
3. 在洞府炼丹坊开炼，回灵田加速至丹成徽记出现，再回炼丹坊领取。

## 6. 实施同步项

- economy.md（灵石消耗端补炼丹）、farming.md（高阶草去向）、save.md v10、PRD §6/§12、三索引
- roadmap-assets：炼丹炉素材（可选，emoji 兜底先行）
