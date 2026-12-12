---
doc_id: DES-LINGZHIJI-HYBRID-001
doc_type: design
module: lingzhiji
feature: herb-hybrid
status: approved
last_updated: 2026-12-12
relations:
  - doc/requirements/lingzhiji/herb-hybrid.md
  - doc/design/lingzhiji/farming.md
  - doc/design/lingzhiji/farming-depth.md
  - doc/design/lingzhiji/herb-codex.md
  - doc/design/lingzhiji/save.md
  - doc/design/lingzhiji/roadmap-assets.md
---

# 灵植词根杂交设计（T75 立项，T80 落地）

> 2026-11-24 落地核对（实现提交 7b5b9f1，独立验证走查通过）：§3 全部机制已实现——词根表、5 组配方、相融结算（首发现 ×2）、田格三态徽章、图鉴词根/父本与「发现 X/5 · 已培育 X/5」、播种弹层无购买入口、坊市/赠种/委托种子奖励全路径排除、宵光特质（免阵法波动，engine.applyEvent）与 v10→v11 迁移。与设计的差异见 §8；数值仍为初版建议值（§8 待确认），status 保持 in-review。
>
> 2026-11-29 数值定稿（T80 数值细评，用户拍板）：宵光花 / 天息草 / 赤龙果卖价由 130 / 35 / 170 上调为 160 / 45 / 330，五种杂交草每田每天均不低于较贵父母（§3.2）；定位标准由「每茬总值」改按「每田每天」衡量，`hybrids.test.ts` 固化该标准。

## 1. 需求追溯

- 关联需求：REQ-LINGZHIJI-HYBRID-001（全节）
- 覆盖：词根数据表、杂交配方与数值、相融结算管线、图鉴/田格/播种 UI、存档 v10→v11（本功能先落地定号）、素材程序调色方案、验证方案
- 未覆盖：二期项（二级杂交、词根进 quiz、坊市购买、揭示系统、拆解动画）见需求 §2
- 联动：`save.md` v11 迁移段已随实现更新（2026-11-24，含委托校验存量修复记录）；组合委托侧扩展见 farming-goals.md 与 cultivation-commissions.md §3.1

## 2. 契约引用

无新对外契约。`HERBS` / `HERB_ROOTS` / `HYBRIDS` 事实来源为 `src/game/constants.ts`；`HerbId` 扩容 15→20 随 `types.ts`；存档 v11 见 `save.md` 迁移链。

## 3. 技术设计

### 3.1 词根表（HERB_ROOTS，常量）

15 条（id 对齐现有 HERBS 表；词根与例词为真实构词知识，例词优先四六级高频）：

| 灵植 | 词根 | 释义 | 例词 |
|---|---|---|---|
| 青灵草 | spir- | 气息·灵感 | inspire 鼓舞、respire 呼吸 |
| 凝露花 | aqu- | 水 | aquatic 水生的、aquarium 水族馆 |
| 紫云芝 | viol- | 紫 | violet 紫罗兰 |
| 赤髓参 | sanguin- | 血 | sanguine 乐观的、sanguinary 血腥的 |
| 龙血藤 | draco- | 龙 | dragon 龙、draconian 严酷的 |
| 九叶莲 | foli- | 叶 | foliage 叶子、portfolio 文件夹（叶页） |
| 月见蔓 | lun- | 月 | lunar 月球的、lunatic 疯狂的（月狂） |
| 雪芯兰 | cand- | 白·亮 | candid 坦率的、incandescent 白炽的 |
| 金铃藤 | lumin- | 光 | illuminate 照亮、luminous 发光的 |
| 玄参 | myst- | 玄奥 | mystery 谜、mystify 使困惑 |
| 朱果 | rub- | 红 | ruby 红宝石、rubric 红字标题 |
| 碧髓竹 | chlor- | 绿 | chlorophyll 叶绿素、chlorine 氯（绿气） |
| 幽冥花 | noct- | 夜 | nocturnal 夜行的、equinox 昼夜均分 |
| 天心莲 | cel- | 天 | celestial 天上的、ceiling 天花板 |
| 紫金葫芦 | aur- | 金 | aureate 金色的、Aurora 曙光 |

```ts
// constants.ts：词根是纯展示数据（图鉴），不参与任何结算
export const HERB_ROOTS: Record<HerbId, { root: string; gloss: string; examples: [string, string] | [string] }>
```

### 3.2 杂交配方与数值（HYBRIDS + HERBS 扩容 15→20）

5 组配方（父母对无序，双向匹配）+ 5 种新灵植（**2026-11-29 细评后定稿**；定位筑基后长线——**每田每天不低于较贵父母**，各自按当令亩产折算；其中天息草单茬总值低于天心莲，靠快周转达标）：

| id | 名称 | 父母（词根组合） | realm | 种子价* | 灵气 | 天数 | 株产 | 卖价 | 修为/株 | 适播季 | 特质 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| xiaoguang | 宵光花 | 幽冥花×金铃藤（夜×光） | 9 | 250 | 4 | 18 | 3 | 160 | 15 | 收藏 | **宵光**（新） |
| shuangyue | 霜月草 | 月见蔓×雪芯兰（月×白） | 9 | 120 | 3 | 12 | 4 | 60 | 12 | 长养 | 喜湿（复用） |
| xuelu | 血露花 | 赤髓参×凝露花（血×露） | 9 | 110 | 3 | 10 | 3 | 55 | 20 | 生发·长养 | 无（修为特化） |
| tianxi | 天息草 | 天心莲×青灵草（天×灵息） | 9 | 90 | 2 | 6 | 5 | 45 | 9 | 全季 | 灵韵（复用） |
| chilong | 赤龙果 | 龙血藤×朱果（龙×赤） | 9 | 300 | 5 | 24 | 2 | 330 | 26 | 收藏 | 无（售价特化） |

- *种子价为图鉴展示参考值：杂交种**不进坊市**（见 §3.4 排除），无购买语义
- 数值自洽（2026-11-29 细评口径，功法 Lv5、各自当令亩产折成每田每天）：宵光花 47.1 对幽冥花 45.0、霜月草 32.7 对雪芯兰 18.0、血露花 30.6 对赤髓参 22.7、天息草 54.0 对天心莲 49.4、赤龙果 57.4 对龙血藤 52.5；血露花修为密度最高（筑基后仍可积累修为晋升）；赤龙果单株最贵（330）。初版卖价 130 / 35 / 170 时宵光花、天息草、赤龙果三株低于较贵父母，故上调。与顶阶普通草的关系：按单茬每田每天，赤龙果 57.4、天息草 54.0 已高于筑基可种的紫金葫芦（56.0）、龙血藤（52.5）；按筑基初期重复相融每枚种子都要父母占 2 田测算，按整个循环（含父母自身收成）折算为宵光花 35.3、霜月草 20.2、血露花 18.7、天息草 31.3、赤龙果 46.2，仍全部低于紫金葫芦单作——杂交是图鉴收集与委托货源，不替代顶阶普通草单作
- 「宵光」新特质：生长中不受「阵法波动」事件 progress 回退影响——engine `applyEvent` 阵法波动分支加一行判定（唯一新特质机制点）
- 词根拆解数据随配方：宵光花 = noct-（夜）+ lumin-（光）→「夜间发光之花」

```ts
// constants.ts
export const HYBRIDS: { id: HerbId; parents: [HerbId, HerbId]; roots: [string, string] }[]
// Herb 接口加 hybrid?: true 标志（坊市排除与播种分组驱动），parents/roots 不重复放 Herb 上
```

### 3.3 相融结算（farming.ts harvest 内，确定性纯函数）

```text
HARVEST（farming.ts 收获分支，gainHerb 之后、清茬之前插入）:
  hybrid = matchHybrid(s.fields, fieldId, field.herb!)
    // 遍历 neighborFields(fields, fieldId)（复用 farming.ts:16 邻作口径）：
    // 邻株 status === 'mature' 且 {本株, 邻株} 无序对命中 HYBRIDS 配方 → 返回配方
  if hybrid:
    amount = hybridSeedCount(s, hybrid.id)
    s.seeds[hybrid.id] += amount
    s.codex[hybrid.id].unlocked = true            // 种子入账解锁（gainHerb 口径的平行入口）
    addLog(kind:'event', icon:'✨', title: `灵植相融 · ${名称}`, text: 父本词根和种子实际获得量)
```

- 首次相融得 2 枚种子，重复相融得 1 枚，筑基后期起重复相融也得 2 枚。按本次收获入账修为前的阶段计算。已参悟《银河渡》时在上述基础上再加一枚。筑基圆满后播种杂交草少耗 1 灵气，至少 1 点。灵田和已解锁的图鉴显示当前数量与消耗。
- **不掷 rng**（确定性，区别于变异的概率结算）；不消耗邻株、不占额外 AP
- 双触发天然防护：收获 A 触发后 A 清茬，同日收 B 时邻位已空 → 不再触发
- 田格预兆（UI 层）：两田相邻、都在 growing/mature、构成配方 → 两田挂「相融」徽章（复用相生徽章槽位 `FieldGrid` `top-4 left-4` 行，样式同 `fx-glow-gold`）
- 演出：相融日志走 event toast（4s）+ fx 飘字（`fxForEntry` 加判据：icon '✨' 且 title 含「相融」→ burst 金紫粒子 + 飘字「{名}种子」）

### 3.4 下游同步面（HERBS 扩容的既有惯例自动受益+显式排除）

| 位置 | 变更 |
|---|---|
| `types.ts` | `HerbId` 联合 +5；`Herb` 接口加 `hybrid?: true`；`CodexEntry` 结构不变（codex 键域自然扩到 20） |
| `constants.ts` | HERBS +5（带 `hybrid: true`）；HERB_ROOTS/HYBRIDS 新表；INITIAL.seeds 补 5 键（0） |
| `economy.ts` | BUY_SEED 的坊市种子列表**显式排除 `hybrid` 草**（列表若按 HERBS 驱动会自动混入——必须过滤）；卖出/定额/委托照常全量（成株正常流通） |
| `farming.ts` | harvest 插入相融结算（§3.3）；plant 按 plantingQi 扣除灵气 |
| `engine.ts` | createInitialState 补 codex 5 键、seeds 5 键；applyEvent 阵法波动分支加宵光判定 |
| `save.ts` | SAVE_VERSION 11 + migration v10→v11（seeds/inventory/codex 补 5 键默认值，v8→v9 同款模板）+ validate 扩（codex 20 键双向、seeds/inventory 键域） |
| `sim` | 零适配：sim 策略不种杂交配方组合则不触发相融（条件性结算）；sim 策略若覆盖筑基后期可加相融策略对照（可选，不强制） |

### 3.5 UI 变更

| 组件 | 变更 |
|---|---|
| `CodexModal` | 总览「收集 X/20 · 变异 Y/20」（HERBS.length 派生自动）；杂交草按 realm=9 分出新组「筑基」（REALM_NAMES 派生自动）；条目加**词根行**：普通草显示「词根：noct-（夜）· nocturnal 夜行」；杂交草显示拆解「noct-（夜）× lumin-（光）」+ 父母名；未解锁草词根行同「？？？」（保持收集悬念） |
| `FieldGrid` | 预兆徽章（§3.3）；生长图路由第三分支：`herbIdx>=15 && HYBRID_ASSETS_READY` → `spirit-herbs-growth-hybrid-sheet.webp`（4 列×5 行，row=herbIdx-15），否则 emoji 兜底 |
| `PlantModal`（同文件） | 杂交草 5 行自动进列表（realm 过滤后筑基组）；行内特质位标注「杂交种 · 相融所得」；库存 0 时禁用文案「需相融育种」而非「可去坊市」 |
| `ui.tsx` | `HerbSprite` 第四分支：`idx>=15 && HYBRID_ASSETS_READY` → `spirit-herbs-hybrid-sheet.webp`（3×2 网格，col=(idx-15)%3, row=floor((idx-15)/3)）；新开关 `HYBRID_ASSETS_READY`（初始 false、emoji 兜底；2026-11-28 T78 复核后置 true 点亮） |
| `fx.ts` | `fxForEntry` 相融判据与飘字 label 提取 |

### 3.6 素材（外部绘图 AI 生成，规格登记 roadmap-assets.md）

- 两张新图集：`spirit-herbs-hybrid-sheet.png`（立绘 3×2，5 格用）+ `spirit-herbs-growth-hybrid-sheet.png`（生长 4 阶段×5 行）——规格、逐株父母基因绘制要点与质量硬要求见 `roadmap-assets.md` **#18/#19**（2026-11-24 登记段），由外部绘图 AI 生成
- 交付管线：PNG 原稿落 `design/original-assets/` → `optimize-assets.mjs` SPEC 扩行转 WebP（两图网格整除可安全减半）；复核=T68 同款程序化体检 + 无头实机裁切走查
- 门控：`HYBRID_ASSETS_READY=false` 时 emoji 兜底（杂交草 emoji：宵光花 🌟 / 霜月草 ❄️ / 血露花 🌺 / 天息草 🍃 / 赤龙果 🔥）；实机复核通过后置 true（T65/T68 同款点亮流程）。**2026-11-28 已置 true 点亮**（T78；复核与走查记录见 `roadmap-assets.md` T76 登记段）
- 降级备选：若绘图 AI 产出质量不达标（T64 缺陷同款问题反复），回退程序调色方案（T70 管线，父母底图融合生成）——门控常量切换，零代码风险；手绘精修二期
- 变异光效/商品袋：零新增（变异 shimmer 复用；杂交种不入坊市）

## 4. 界面原型（增量）

```text
┌ 图鉴条目（已解锁·杂交草） ──────────────────────┐
│ ▣ 宵光花 ✨×0   nox+lumin：夜 × 光              │
│   noct-（夜）× lumin-（光）· 幽冥花 × 金铃藤    │
│   宵光特质 · 收藏季 · 18 天 · 卖 130 · 相融所得  │
│                          已收 0 株 · 种子 2     │
└────────────────────────────────────────────────┘

┌ 田格（两株相邻构成配方） ──────┐
│ 3 号灵田  ●●○  上茬：青灵草 ⚭ │  ← ⚭ 相融徽章（金光）
│   [幽冥花·成熟]                │
└───────────────────────────────┘

收获日志（首次）：✨ 灵植相融 · 宵光花
  幽冥花（noct- 夜）与金铃藤（lumin- 光）灵气交融，凝结宵光花种子 ×2
```

| 状态 | 表现 |
|---|---|
| 配方相邻未成熟 | 两田挂相融徽章（预兆），无日志 |
| 邻株未成熟收获 | 不触发，行为与现版一致 |
| 未解锁图鉴 | 杂交草行剪影 +「？？？」+ 筑基名（不剧透词根拆解） |
| 素材未点亮 | emoji 兜底（门控 false），其余链路完全一致；2026-11-28 已点亮，此态仅在门控回退时出现 |
| 旧档（v10） | 迁移补 5 键，未触相融前行为与现版一致 |

## 5. 交互与异常

| 场景 | 行为 |
|---|---|
| 收获 A 与收获 B 都可能触发（A、B 互为配方对） | 先收的一方触发（邻株成熟前提成立）；后收时对位已清茬不触发——天然一次，无需状态 |
| 杂交草收获时邻株是普通草 | 杂交草不在父母池，不触发（无二级配方） |
| 相融与变异/上品同次收获 | 独立并存：变异逐株掷、上品 20% 掷、相融确定性判定，日志拼接无冲突 |
| 杂交草入定额/委托 | 成株照常计入（sell 当量无特判）；委托目标池若按 HERBS 驱动会含杂交草——**委托 offers 生成需排除 `hybrid` 草**（与坊市种子同口径，防止任务要求玩家无法稳定获取的草） |
| 被收回田上的父母对 | confiscated 田 herb 被清（economy 收田逻辑），配方判定自然失效 |
| 存档导入 | v11 校验 codex 20 键域 + seeds/inventory 含杂交键且数值 ≥0；v10 及以下走迁移 |

## 6. 验证方式

1. vitest（新 `hybrids.test.ts` + 扩 `codex.test.ts`/`save` 相关）：配方双向匹配、触发三态（邻株成熟/生长/空）、首次与后续种子量、图鉴解锁口径（相融解锁 = 获得过）、不双触发、宵光特质免疫阵法波动、坊市/委托排除杂交草、v11 迁移与导入校验、20 草全链路（种/收/卖/定额）
2. typecheck + 全量回归（vitest 254+）
3. 素材脚本：生成后 PIL 逐格 alpha/边距复核（T68 同款程序化体检）+ 无头实机裁切走查（田格/图鉴/播种弹层）
4. 无头实机全链：debug 布父母相邻成熟田 → 相融徽章 → 收获 → 图鉴解锁与词根拆解 → 播种宵光花 → 生长/成熟/收获/卖出
5. sim：默认策略零影响回归（相融不触发）；可选加「筑基后相融策略」对照档

## 7. 实施时同步项（阶段 1 清单）

- `save.md` v11 迁移段、`farming.md`/`herb-codex.md`（HERBS 20 与相融分支）随实现同批转 in-review 更新；`roadmap-assets.md` 登记 2 张 hybrid 素材
- `tribulation.md`（DES）与本设计共享 v11 窗口；v11 已由 T80 落地占用，T77 方向已暂停（2026-11-29）
- T71（M5 场景）实现搬移 FieldGrid/CodexModal 时，本包增量（词根行/杂交组/相融徽章/图集路由）随之适配

## 8. 落地差异与待确认（2026-11-24 实现核对）

| 项 | 设计原稿 | 实现口径 | 处置 |
|---|---|---|---|
| HYBRIDS 结构 | `{ id, parents, roots: [string, string] }[]` | `{ id, parents }[]`，词根拆解由父母 `HERB_ROOTS` 派生 | 结构收敛，本文 §3.2 签名以代码为准 |
| HERB_ROOTS 字段 | `gloss` + `examples` 元组 | `meaning` + `examples` 单字符串 | 字段名以代码为准 |
| 相融日志 | 首次「灵气交融，凝结…×2」、后续简写「{名}种子 +1」 | 统一完整文案「{A}（{rootA} {义A}）与{B}（{rootB} {义B}）相融，获得种子 ×{N}」 | 简化实现，如需简写随文案打磨任务 |
| fx 飘字/粒子 | `fxForEntry` 相融判据（icon ✨ + title 含「相融」→ 金紫粒子+飘字） | **未实现**（fx.ts 无相融分支，仅 event toast） | 待补（记入待办，不阻塞玩法） |
| 独立 `hybrids.test.ts` | §6 验证清单第 1 项 | 未建独立文件；迁移用例落 `codex.test.ts`「存档 v11」，其余覆盖由实机走查承担 | **已补（2026-11-26）**：`hybrids.test.ts` 13 例覆盖清单第 1 项全部条目（双向匹配/三态/首次与后续种子量/图鉴解锁/不双触发/宵光免疫阵法波动/坊市与赠种排除/20 草链路抽样/组合委托生成与原子交付）；`extra` 导入校验落 `recovery.test.ts`「存档 v11 组合委托校验」3 例 |
| 数值 | 初版建议值（§3.2） | 2026-11-29 细评后上调三处卖价（宵光花 160 / 天息草 45 / 赤龙果 330），其余不变 | **已定稿（T80 数值细评，用户拍板）**：五种杂交草每田每天均不低于较贵父母，`hybrids.test.ts` 固化；模拟器不种杂交，sim:quick 改动前后一致；定额折算、委托奖励、坊市售价随卖价自动派生。定额随境界失去约束属既有特性，本次不动 |
