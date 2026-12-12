# 灵植记

修仙种田经营网页小游戏：像修仙小说里的灵植弟子那样种灵田、育灵植、供宗门、修自身。任务堂背单词是其中一条线路，为灵田与修行提供资源。纯前端单机、无后端，进度保存在浏览器本地，可导出存档码迁移。

在线体验：<https://azrng.github.io/lingzhiji/>（推送 `main` 后由 GitHub Actions 自动发布）

## 技术栈

- Vite 7 + React 19 + TypeScript（strict）
- Tailwind CSS 4，主题 token 集中在 `src/styles/theme.css`
- Zustand 5：游戏状态与界面瞬态两个 store
- ts-fsrs（复习调度）、howler.js（音频）、motion（动效）
- 测试：Vitest（逻辑层单测）、Playwright（玩家旅程 e2e，使用系统自带的 Edge）

## 项目结构

```text
src/game/        纯逻辑层：引擎、种植、经济、测验与复习、境界、炼丹、渡劫、存档（无界面依赖）
src/components/  界面组件：场景、弹层、灵田、任务堂等
src/screens/     开始页
src/stores/      Zustand store
src/data/words/  四级 / 六级词库
public/assets/   图片与音频素材
e2e/             Playwright e2e
scripts/         平衡模拟器、素材优化、词库脚本
doc/             需求、设计与契约文档
design/          概念图与素材原稿
```

## 环境要求

- Node.js 22（开发验证版本 v22.14.0）与 npm
- e2e 使用系统自带的 Microsoft Edge，无需另外下载浏览器

## 快速开始

```bash
npm ci
npm run dev        # http://localhost:5173/lingzhiji/ ，端口被占时自动顺延
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run typecheck` | TypeScript 类型检查 |
| `npm test` | Vitest 项目单测，自动跳过本地 AI 工具附带的技能脚本 |
| `npm run test:e2e` | Playwright e2e。默认端口 5173；被占用或落入系统保留端口段时换口：`E2E_PORT=4173 npm run test:e2e` |
| `npm run build` | 生产构建，产物在 `dist/` |
| `npm run preview` | 本地预览构建产物，地址为 `http://localhost:<端口>/lingzhiji/` |
| `npm run sim` / `npm run sim:quick` | 平衡模拟器（完整 / 快速），报告写入 `artifacts/sim/`（不入库） |

## 使用说明

- 首页选择弟子形象开始新修行，或「继续修行」读取本地存档；角色只有外观差异。
- 灵田里播种、浇灌、收获。游戏日在前台随时间自动推进。「加速时光」默认最多推进三天，也可勾选「等到可收获」。遇到丹成、待决机缘或聚灵符生效时会停下。
- 新档可跟随首轮修行提示完成首次收获，也可跳过；灵田的「当前要事」汇总待处理的经营事项。
- 任务堂每日作答获得资源奖励，错词按复习计划重现；卡住时可用答题提示（选择题排除一个错误项、拼写题显露首字母），每个现实日 3 次。
- 藏经阁看功课概览、接委托、查功法，洞府有图鉴、仓库与炼丹坊。坊市出售时可点「选余量」留下月末定额和已备的委托材料，再确认出售。月末在大殿清点定额，预填后仍可手动调整。
- 渡劫筑基后可以培育杂交灵植，每日首次功课答对的词也能增加修为。随筑基阶段提升，炼丹更快，相融得种更多，杂交草播种更省灵气。
- 筑基后想培育异株，可以换种青灵草或月见蔓养地。选曾经收获过、还没出异株的品种，在适播季换到肥沃田，收获必出变异。每集齐一组四种异株，就能在洞府图鉴的对应杂交草下读到一篇故事。
- 筑基且功法达到 Lv5 后，到藏经阁的「功法」页任选已集齐的故事参悟。每篇花 1000 灵石、50 心得、30 贡献，获得 80 修为和一种永久效果。想靠加速多聚灵可先学《借月》，常接委托可先学《鹤信》返种。交付杂交草时，白鹤会捎回两种父本的种子。
- 从第二个游戏月起，五篇都参悟后，藏经阁的「委托」页每月多一封山中来信。接信免费，可跨月备料，送达时另付 200 灵石和 8 心得。回礼能补灵气、养空田，放不下的灵气可存成最多 4 滴灵露，下次播种自动催长。十封回信可以在洞府图鉴重读，集齐后仍能回访。
- 加速时光遇到小鹿时可选择如何相助。下次重逢，它会记得你的选择。送别后，筑基弟子还会在不同季节遇到白鹿，借它带来的腐叶土、清泉或花粉照顾灵田。正常过日时也会自动推进这段故事。
- 存档保存在浏览器 localStorage；换设备用「导出存档码 / 导入」迁移。旧存档自动升级到 v20，保留已有异株、参悟进度与委托，不会自动接信。旧客户端无法读取 v20。
- 网址后加 `?debug=1` 打开调试面板（仅验证用）。

## 相关文档

- [doc/index.md](doc/index.md)：文档总索引（需求、设计与契约）
- [doc/requirements/lingzhiji/v0.1-prd.md](doc/requirements/lingzhiji/v0.1-prd.md)：产品需求文档
- [doc/design/lingzhiji/roadmap-assets.md](doc/design/lingzhiji/roadmap-assets.md)：扩展路线与素材清单
- [AGENTS.md](AGENTS.md)：AI 协作规则入口；[TASK.md](TASK.md)：活动任务
