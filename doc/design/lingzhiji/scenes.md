---
doc_id: DES-LINGZHIJI-SCENES-001
doc_type: design
module: lingzhiji
feature: scenes
status: in-review
last_updated: 2026-11-29
relations:
  - doc/requirements/lingzhiji/scenes.md
  - doc/design/lingzhiji/roadmap-assets.md
---

# M5 场景系统设计

> 状态：in-review（2026-11-29 补齐阶段 0，随 REQ-LINGZHIJI-SCENES-001 待确认）。素材 #5–#9 已交付；实现拆 T71（骨架+坊市+大殿）→ T72（洞府）→ T73（藏经阁）三步，每步独立提交与走查。

## 1. 需求追溯

关联 REQ-LINGZHIJI-SCENES-001；存档零变更（SAVE_VERSION 11 不动，场景态不入档）。本设计为**交互改版**，命中 frontend-AGENTS「原型设计与确认」启用门槛；选型=**沉淀型真栈原型**（T71 在正式工程内实现骨架与坊市/大殿页，页面可运行即提交用户确认，确认后成为视觉与交互基线，T72/T73 复用骨架）——沿用本项目 T39/T49 先例，不另建原型工程；旧原型 game-proto 随 T71 删除（正式实现早已沉淀，无同步价值）。

## 2. 技术设计

### 2.1 场景状态与骨架

- `useUiStore` 新增 `scene: 'field' | 'library' | 'market' | 'hall' | 'cave'`（瞬态，不入档不持久，默认 `'field'`）+ `setScene`。多标签页存档冲突横幅、弹层开关等既有状态不受影响。
- `GameScreen` 布局改为：TopBar → **场景页签行**（5 页签：灵田 + icon-nav-library/market/hall/cave 四枚，当前景高亮，`aria-current="true"`）→ 场景主体。灵田场景主体 = 现 FieldGrid + 行动区；非灵田场景 = **场景画框**（`scene-*.webp` cover 背景 + 标题行 + 内嵌面板容器），淡入过渡走 CSS（theme.css 新增 `fx-scene-fade`，reduced-motion 降级为直切，同 fx-* 先例）。
- **全局行动栏**：现 ActionPanel 拆层——浇灌 / 吐纳 / 灌注 / 加速时光 / 暂停等种田与时间操作留灵田场景；跨场景入口（任务堂 / 坊市 / 图鉴 / 仓库 / 炼丹 / 灵植堂 / 功法）移入全局栏，点击行为从「开弹层」变为「切场景 + 定位页签」（如点炼丹 → `setScene('cave')` 且洞府炼丹页签激活）。丹成可领徽记跟随入口按钮。

### 2.2 弹层 → 内嵌映射（逻辑零改动）

| 现弹层 | 去向 | 改动性质 |
|---|---|---|
| MarketPanel | 坊市场景主体 | 组件改挂场景容器，交易逻辑与 store 调用不动 |
| QuotaModal | 大殿定额面板 | **阻塞语义不变**：`phase==='quota'` 时强制切大殿、面板不可关闭，QUOTA_RESOLVE 走原 dispatch |
| CodexModal / WarehouseModal / AlchemyModal | 洞府三页签 | 三组件复用，页签态为洞府局部 useState |
| CommissionModal + GongfaModal | 藏经阁页签（委托 / 功法） | 同上；藏经阁另加功课概览卡（今日任务堂状态 + 奖励，只读派生） |
| QuizModal | 保留弹层形态 | 仅衬底背景换 `scene-library.webp`，BGM study 不变（答题是模态流程，不适配常驻页签） |

`phase==='quota'` 的强制大殿切换在 App 层实现（quota 时忽略 scene 状态渲染大殿定额面板），引擎 quota 门控、月末语义零改动。

### 2.3 素材与音效

零新增素材：四张内景（scene-market/hall/cave/library.webp）+ 4 枚导航图标已交付（roadmap-assets #5–#9）；灵田沿用 `spirit-garden-*.webp` 物候三季底图（theme.css 既有规则不动）。BGM 不新增音轨：新场景沿 field 曲目（audio.ts `setBgmScene` 现仅 field/study），任务堂仍 study。

## 3. 实现拆分与验收

| 任务 | 范围 | 验收要点 |
|---|---|---|
| T71 | 骨架（页签/画框/全局行动栏）+ 坊市、大殿内嵌 + 删 game-proto | 五页签可切、quota 大殿阻塞不变、e2e 7 例适配（坊市定位器改场景容器）、vitest 275 不动；沉淀型原型提交用户确认 |
| T72 | 洞府三页签（图鉴/仓库/炼丹）+ 丹成可领页签提示 | 三功能行为与原弹层逐项一致；e2e 补洞府走查 1 例 |
| T73 | 藏经阁（功课概览 + 委托 + 功法）+ 任务堂衬底换藏经阁 | 委托 / 功法行为不变；e2e 补藏经阁走查 1 例 |

每任务独立提交，收尾核对 game-proto 引用清零（T71 后）。测试基线以现行为准（vitest 275 / e2e 7）。

## 4. 风险与坑位

- e2e 大面积定位器变化是主要成本：坊市 / 图鉴 / 炼丹用例在 T71/T72 各改一轮，先例见 T79 改名适配（accelDays 模式）。
- toast（z-60）在弹层（z-50）之上的既有层级保留；场景画框属内容层（z-auto），不与 toast / 弹层争层。
- quota 强制切大殿时若用户停在其它场景，切回原场景与否为交互细节，T71 沉淀型原型确认时定（推荐：缴纳完成回灵田）。
- 「其他标签页更新存档」横幅（z-70）保持最高，场景化不改变其层级。

## 5. 关联

- 素材：roadmap-assets.md #5–#9（已交付）、#28 行 M5 状态随本设计更新为已立项
- 立项依据：tasks/T74.md 体验缺口（高境界解锁感弱 / 筑基断崖）
- 任务：tasks/T71.md、tasks/T72.md、tasks/T73.md
