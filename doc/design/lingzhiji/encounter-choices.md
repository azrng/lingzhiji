---
doc_id: DES-LINGZHIJI-ECHOICE-001
doc_type: design
module: lingzhiji
feature: encounter-choices
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/encounter-choices.md
  - doc/design/lingzhiji/encounters.md
  - doc/design/lingzhiji/save.md
---

# 入定挂起抉择设计

> 状态：approved（2026-11-21 用户确认「炼丹坊 + 入定挂起依次开发」后随实施置稿，炼丹坊之后落地）。存档 v10 与炼丹坊共享窗口（同一 v9→v10 迁移补 alchemy 与 pendingChoice）。

## 1. 需求追溯

- 关联需求：REQ-LINGZHIJI-ECHOICE-001（全节）
- 覆盖：挂起管线、抉择卡 UI、选项表、存档 v10、验证方案
- 未覆盖：普通档挂起、多挂起、选项失败态（需求 §2 不包含）

## 2. 契约引用

无新对外契约。`EncounterState` 扩展 `pendingChoice` 字段随存档 v10 走 save.md migrations 链。

## 3. 技术设计

### 3.1 数据结构

```ts
interface EncounterChoiceOption { label: string; text: string; effect: EventEffect }
// 只保存待决机缘编号
interface EncounterState { pendingChoice: EncounterId | null }
```

基础选项表在 `constants.ts`。`encounterOptions.ts` 根据当前田况、图鉴和境界计算实际选项。弹窗和结算共用此函数，搁下后重新打开会反映新的田况。

### 3.2 管线改动（engine.ts）

```text
endDay 1b 步（现 applyEncounter 直结算）：
  if (s.encounter.pendingChoice) 照常自动结算（挂起上限 1：已占位时不挂）
  else if (入定管线 && def.tier !== 'common'):
    s.encounter.pendingChoice = def.id
    日志「机缘待决 · <名>」（入定折叠保留清单加此前缀）
  else 照常 applyEncounter
runMeditationBatch：挂起时 trace.encounter 记录但标记 pending（出关摘要显示「机缘待决」行）
```

- 手动 END_DAY 路径不挂（endDay 不知道调用方——加参数 `fromMeditation`，入定管线传 true）
- 挂起时立即从新奇遇候选中排除同一机缘。玩家选择后才开始计算冷却，传说机缘同时标记为已领取。

### 3.3 选项与目标

| id | 选项 A | 选项 B |
|---|---|---|
| hermitSeeds | 收下赠种（seed topRealm×2） | 改要盘缠（stones +25） |
| fieldMutation | 指定当茬保底变异，无目标时取种 | 优先选已成熟田，基础产量 +2。空田时灵石 +12 |
| youngBeast | 救治幼兽（修为 +5、心得 +5），筑基后跟随幼兽寻种 | 解开荆棘，收下谢礼（灵石 +18） |
| buriedCache | 独占遗藏（stones +30） | 上缴宗门（contribution +12） |
| masterCave | 参悟遗刻（修为 +25），筑基后寻访旧药圃取种 | 搬空宝藏（insight +22、stones +15） |
| ancientSpring | 生长中田进度 +3，无生长中田则取种 | 修为 +18，筑基后淘洗灵砂得灵石 +36 |

灵田异变从生长中和成熟田中选择。已有保底或按当前产量已能触发首次变异保底的田跳过。优先未记录变异的杂交草，再选未记录变异的普通草，最后考虑已记录的草。同档按田号。增产优先成熟田。卡片显示田号、草名和结果，横屏可滚动。

上述取种选项给一枚境界内最高档普通种子。筑基后优先寻找已发现、未出变异、当前无种且未在田中的杂交草，补给一枚当前缺少且未种的父本种子。杂交种只能通过相融获得。神秘修士仍只给普通种子两枚。

幼兽的初次相遇、循迹重逢、送别归山依次沿用同一奇遇编号和冷却。初见选项决定重逢叙述，第二次选择决定第三次相遇地点与可选收益。送别后按旧友来访处理。明日预告、抉择卡与自动日结复用当前章节。自动结算沿第一项，挂起仅在选择时推进，旧档从初见开始。

| 章节 | A | B |
|---|---|---|
| 铜铃引路 | 进竹林寻种 | 沿溪修路，贡献 +9 |
| 竹林送别 | 灵田异变，无合适灵植则取种 | 交给灵植堂，贡献 +12 |
| 溪畔送别 | 全部生长中灵植进度 +3，无生长中田则取种 | 淘取灵砂，灵石 +24 |
| 白鹿归来（练气） | 取种 | 灵石 +18 |
| 生发季（筑基） | 取种 | 可改良空田中地力最低的一块 +1，同档选较小田号。无目标则灵石 +18 |
| 长养季（筑基） | 生长中田进度 +2，无目标则取种 | 灵气最多 +2，已满则贡献 +9 |
| 收藏季（筑基） | 沿用灵田异变选田，无目标则取种 | 修为 +18，筑基圆满后贡献 +12 |

筑基并送别后以当前游戏月派生季节。预告、挂起卡片与日结共用当前场景，搁下后重开按当前季节、田况和资源重算，不抽取随机数。旧档沿用 `home` 进度。改良只作用于空田，地力上限 2，不能修改在田产量。

### 3.4 UI（EncounterChoiceModal，唯一新 UI）

- 触发：App 层 `phase === 'day' && g.encounter.pendingChoice` 自动弹（modal 一层）；quota 相不弹（定额优先，结算后自然满足）
- 内容：奇遇名（档位卡面）+ 伏笔文案（ENCOUNTER_BY_ID[id].hint）+ 两个选项块（label 标题 + text 收益）+「暂且搁下」关闭（pendingChoice 保留）
- 选择：dispatch `ENCOUNTER_CHOOSE { option: 0 | 1 }` → 结算入账 + 日志「机缘了结 · <选项 label>」→ pendingChoice 清空 → 卡关

### 3.5 存档 v10

- v9 → v10 补 `pendingChoice: null`。后续只接受空值或可抉择机缘白名单内的编号，目标和选项不入档。

## 4. 界面原型

2026-12-09 T93 视觉调整（用户已确认）：标题左侧使用对应档位的机缘卡面（特殊 / 传说），其余文案、选项与交互保持原样。普通档不进入此弹层，在奇遇日志和提示中显示对应卡面。

```text
┌ 机缘待决（z-60 模态）──────────────┐
│ [特殊档卡面] 神秘修士赠种                      │
│ 「山道尽头似有人影伫立……」           │
│ ┌ A · 收下赠种 ─────────────────┐  │
│ │ 当前境界可种最高档种子 ×2        │  │
│ └───────────────────────────────┘  │
│ ┌ B · 改要盘缠 ─────────────────┐  │
│ │ 灵石 +25                        │  │
│ └───────────────────────────────┘  │
│ [暂且搁下]                          │
└─────────────────────────────────────┘
```

加载/错误/权限不适用（纯本地）。空态不适用（有 pendingChoice 才渲染）。

## 5. 交互与异常

| 场景 | 行为 |
|---|---|
| 出关落 quota | 卡延到定额结算后首个 day 相（App 渲染条件天然保证） |
| 挂起后又遇特殊档 | 第二个照常自动结算（上限 1 口径） |
| 选择时目标缺失 | 按 §3.3 替换为可兑现的备选项，日志记录实际收益 |
| 搁下后多日不选 | 每次进游戏 day 相首弹（不腐烂） |

## 6. 验证方式

1. vitest：入定挂起（特殊/传说挂、普通与手动不挂）、上限 1、出关弹卡前置（day 相）、ENCOUNTER_CHOOSE 两选项结算与冷却限次、搁下持久、v10 迁移与校验
2. e2e/smoke：抉择卡展示/选择/搁下流转
3. sim：不跑（挂起只改变结算时点不改变收益期望的上界）

## 7. 实施同步项

- encounters.md 标注「选择式二期已随 encounter-choices 落地」；save.md v10；三索引
