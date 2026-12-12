import { expect, type Locator, type Page, test } from '@playwright/test'

// 玩家完整旅程 e2e（T29）：按真人游玩路径固化核心循环——
// 启动页选形象 → 入门指引 → 任务堂先学后测 → 领奖打卡 → 播种/浇灌/吐纳 → 坊市 → 结束一天日结算。
// 每个用例独立浏览器上下文，localStorage 互不污染；存档键 lingzhiji.save.v1 即真相源。

const SAVE_KEY = 'lingzhiji.save.v1'

// 先断言入口可用，再走真实点击。缺失、禁用或被遮挡时在当前步骤报错。
async function clickButton(locator: Locator): Promise<void> {
  await expect(locator).toBeEnabled()
  await locator.click()
}

// 入定批量结算中特殊/传说奇遇随机挂起（≈5%/天），出关回灵田后机缘卡自动弹出——
// 用例涉及入定路径时先搁下卡再继续（卡不腐烂，搁下不影响后续断言）
async function dismissChoiceIfVisible(page: Page): Promise<void> {
  const card = page.getByRole('alertdialog', { name: /机缘待决/ })
  if (await card.isVisible().catch(() => false)) {
    await clickButton(card.getByRole('button', { name: '暂且搁下' }))
    await expect(card).toBeHidden()
  }
}

// 待决机缘会挡加速（canAccelerate 门控 pendingChoice）：卡自动弹出或已「暂且搁下」都重新打开
// 并选第一个选项结清——搁下只藏卡不清挂起态，不结清则加速入口一直禁用
async function resolveChoiceIfPending(page: Page): Promise<void> {
  const card = page.getByRole('alertdialog', { name: /机缘待决/ })
  const reopen = page.getByRole('button', { name: '处理待决机缘' })
  const cardVisible = await card.isVisible().catch(() => false)
  if (!cardVisible && !(await reopen.isVisible().catch(() => false))) return
  if (!cardVisible) await clickButton(reopen)
  await expect(card).toBeVisible()
  await clickButton(card.getByRole('button').filter({ hasNotText: '暂且搁下' }).first())
  await expect(card).toBeHidden()
}

// 灵雨和阵法波动都会改变成熟日。跟随玩家看到的收获按钮或丹成徽记推进。
async function accelerateUntilVisible(page: Page, target: Locator): Promise<void> {
  for (let round = 0; round < 10 && !(await target.isVisible()); round++) {
    const accelBtn = page.getByRole('button', { name: '加速时光' })
    await expect(accelBtn).toBeEnabled()
    await clickButton(accelBtn)
    const accelDialog = page.getByRole('dialog', { name: '加速时光' })
    const planText = await accelDialog.getByText(/将推进 \d+ 天/).innerText()
    const days = Number(planText.match(/将推进 (\d+) 天/)![1])
    await clickButton(accelDialog.getByRole('button', { name: new RegExp(`加速 ${days} 天`) }))
    await expect(accelDialog).toBeHidden()
    await resolveChoiceIfPending(page)
  }
  await expect(target).toBeVisible()
}

// 读当前存档：断言资源与引擎状态的真相源，避免依赖顶栏 DOM 顺序
async function readSave(page: Page): Promise<{
  day: number
  phase: string
  resources: { stones: number; contribution: number; qi: number; insight: number }
  cultivation: number
  realm: number
  quizDone: boolean
  streakCount: number
  fields: { status: string; herb?: string; halved?: boolean }[]
  alchemy?: { brewing?: { doneDay: number } | null }
}> {
  return page.evaluate((key) => {
    const game = JSON.parse(localStorage.getItem(key) ?? '{}').game
    return {
      day: game.day,
      phase: game.phase,
      resources: game.resources,
      cultivation: game.cultivation,
      realm: game.realm,
      quizDone: game.quizDaily.done,
      streakCount: game.streak.count,
      fields: game.fields.map((f: { status: string; herb?: string; halved?: boolean }) => ({ status: f.status, herb: f.herb, halved: f.halved })),
      alchemy: game.alchemy,
    }
  }, SAVE_KEY)
}

// 任务堂答题循环：满分路径按 learnMap 点正确释义；全错路径点一个确定的错误释义；
// 词表里查不到映射时退回点第一个可用选项。
// 全错路径不能偷懒点第一个：选项顺序由新档种子（Date.now()）乱序，每题有 1/4 概率蒙对，
// 蒙对 ≥6 题就走进合格发奖分支（实测约 1.7%），「未合格档发奖」断言会偶发失败
async function answerQuiz(page: Page, learnMap: Record<string, string>, mode: 'fullScore' | 'allWrong'): Promise<void> {
  const dialog = page.getByRole('dialog', { name: '任务堂' })
  for (let i = 0; i < 10; i++) {
    const word = await dialog.locator('.font-serif.text-4xl').textContent()
    const meaning = word ? learnMap[word.trim()] : undefined
    const option = !meaning
      ? dialog.locator('.grid button:not([disabled])').first()
      : mode === 'fullScore'
        ? dialog.getByRole('button', { name: meaning, exact: true })
        : dialog.locator('.grid button:not([disabled])').filter({ hasNotText: meaning }).first()
    await clickButton(option)
    // 作答后出现对错反馈与「下一题」（第 10 题为「查看结果」）
    await expect(dialog.getByRole('button', { name: /下一题|查看结果/ })).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: /下一题|查看结果/ }))
  }
  // 结果页放行文案按路径钉死：走错分支（如全错路径蒙对合格）在这里直接暴露
  await expect(dialog.getByText(mode === 'fullScore' ? /^合格/ : /未达合格线/)).toBeVisible()
}

// 从任务堂学习页抓取「词 → 释义」映射：新档首场 10 词全部来自该页展示
async function captureLearnMap(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const cards = document.querySelectorAll('[role="dialog"] .grid.grid-cols-1 > div')
    const map: Record<string, string> = {}
    cards.forEach((card) => {
      const word = card.querySelector('.font-serif')?.textContent?.trim()
      const meaning = card.querySelector('.leading-6')?.textContent?.trim()
      if (word && meaning) map[word] = meaning
    })
    return map
  })
}

// 从启动页开新档并走完（或跳过）三步指引
async function startNewGame(page: Page, tutorial: 'finish' | 'skip'): Promise<void> {
  await page.goto('/lingzhiji/')
  await expect(page.getByRole('heading', { name: '灵植记' })).toBeVisible()
  await expect(page.getByRole('radio', { name: /可爱小师妹/ })).toBeChecked()
  await clickButton(page.getByRole('button', { name: '以此形象开始修行' }))

  const tutorialDialog = page.getByRole('dialog', { name: '入门指引' })
  await expect(tutorialDialog).toBeVisible()
  if (tutorial === 'skip') {
    await clickButton(tutorialDialog.getByRole('button', { name: '跳过指引' }))
  } else {
    await clickButton(tutorialDialog.getByRole('button', { name: '下一步' }))
    await expect(tutorialDialog.getByText('播种的条件')).toBeVisible()
    await clickButton(tutorialDialog.getByRole('button', { name: '下一步' }))
    await expect(tutorialDialog.getByText('首月定额免罚')).toBeVisible()
    await clickButton(tutorialDialog.getByRole('button', { name: '开始修行' }))
  }
  await expect(tutorialDialog).toBeHidden()
  await expect(page.getByRole('heading', { name: '我的灵田' })).toBeVisible()
}

// 完成当日任务：选四级词库 → 先学（抓词表）→ 后测 → 确认领奖
async function finishDailyQuiz(page: Page, mode: 'fullScore' | 'allWrong'): Promise<void> {
  await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
  const dialog = page.getByRole('dialog', { name: '任务堂' })
  await expect(dialog.getByText('今日功课')).toBeVisible()
  await clickButton(dialog.getByRole('button', { name: /英语四级/ }))
  await clickButton(dialog.getByRole('button', { name: '开始今日任务' }))

  // 先学：断言 10 张新词卡并抓取词义映射
  await expect(dialog.getByText(/本场新词 10 个/)).toBeVisible()
  const learnMap = await captureLearnMap(page)
  expect(Object.keys(learnMap)).toHaveLength(10)

  await clickButton(dialog.getByRole('button', { name: '已看完，开始测验' }))
  await answerQuiz(page, learnMap, mode)
  await clickButton(dialog.getByRole('button', { name: '确认结果，领取奖励' }))
  await expect(dialog).toBeHidden()
}

test.describe('灵植记 · 玩家旅程', () => {
  test('窄屏开局不用答题，预览本田净收、最低境界，第一株可直接播种', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await startNewGame(page, 'finish')
    const field = page.getByRole('button', { name: '1 号灵田，选择种子' })
    await expect(field.getByText('＋ 选择种子')).toBeInViewport({ ratio: 1 })
    await clickButton(field)
    const dialog = page.getByRole('dialog', { name: '1 号田 · 播种' })
    await expect(dialog.getByText('预计 6 株 · 净收 19 灵石')).toBeVisible()
    await expect(dialog.getByText(/最低需练气二层/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '播种', exact: true }).first())
    expect((await readSave(page)).resources.qi).toBe(0)
    await expect(page.getByText(/预计产量 6 株/)).toBeVisible()
    await accelerateUntilVisible(page, page.getByRole('button', { name: '收获 · 1 行动力' }))
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }))
    await expect(page.getByText('为收成安排去处')).toBeVisible()
    expect((await readSave(page)).quizDone).toBe(false)
  })

  test('出售预览按行情计收入、按基础价计定额，取消清仓保留数量', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const save = JSON.parse(localStorage.getItem(key)!)
      save.game.inventory.qingling = 13
      save.game.inventory.ninglu = 2
      save.game.codex.qingling.unlocked = save.game.codex.ninglu.unlocked = true
      save.game.market.current = 'sectPurchase'
      localStorage.setItem(key, JSON.stringify(save))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: '坊市场景' }))
    const market = page.locator('section[aria-label="坊市场景"]')
    await clickButton(market.getByRole('button', { name: '出售', exact: true }))
    await expect(market.getByText('留足定额可卖 2 株')).toBeVisible()
    await expect(market.getByText('留足定额可卖 1 株')).toBeVisible()
    await expect(market.getByText(/刚好达标，留意灵雀偷食/)).toBeVisible()
    await clickButton(market.getByRole('button', { name: '青灵草数量设为最大' }))
    await expect(market.getByText('可得 78 灵石 · 售后定额 4/15 · 还差 11')).toBeVisible()
    await clickButton(market.getByRole('button', { name: '出售 ×13' }))
    const prompt = page.getByRole('alertdialog', { name: '出售确认' })
    await expect(prompt).toBeInViewport({ ratio: 1 })
    expect(await prompt.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return Math.abs(rect.left + rect.width / 2 - innerWidth / 2) + Math.abs(rect.top + rect.height / 2 - innerHeight / 2)
    })).toBeLessThan(2)
    await clickButton(page.getByRole('button', { name: '取消' }))
    await expect(market.getByRole('button', { name: '出售 ×13' })).toBeVisible()
    await clickButton(market.getByRole('button', { name: '出售 ×1', exact: true }))
    await expect(market.getByText('持有灵石 59')).toBeVisible()
    await expect(market.getByText('留足定额可卖 0 株')).toHaveCount(2)
    await page.evaluate(key => {
      const save = JSON.parse(localStorage.getItem(key)!)
      save.game.day = 21
      save.game.inventory.qingling = 16
      save.game.inventory.ninglu = 0
      localStorage.setItem(key, JSON.stringify(save))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: '坊市场景' }))
    await clickButton(market.getByRole('button', { name: '出售', exact: true }))
    await expect(market.getByText(/刚好达标，宗门护仓至月末/)).toBeVisible()
  })

  test('杂交父本一株先熟时避免误收，双成熟后才推荐收获', async ({ page }) => {
    await startNewGame(page, 'skip')
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      Object.assign(data.game, { realm: 3, cultivation: 80 })
      Object.assign(data.game.fields[0], { status: 'mature', herb: 'ninglu', progress: 7, curYield: 3, dry: 0, halved: false })
      Object.assign(data.game.fields[1], { status: 'growing', herb: 'chisui', progress: 10, curYield: 2, dry: 0, halved: false })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const tips = page.getByRole('region', { name: '当前要事' })
    await expect(tips.getByText(/1 号田请等邻株成熟再收/)).toBeVisible()
    await expect(page.getByRole('button', { name: /提前收获，放弃相融/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '加速时光' })).toBeEnabled()
    await accelerateUntilVisible(page, tips.getByText(/号田可相融/))
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }).first())
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.seeds.xuelu, SAVE_KEY)).toBe(2)
  })

  test('完整一日：指引 → 满分答题 → 播种照料 → 加速时光推进进入次日', async ({ page }) => {
    await startNewGame(page, 'finish')
    const firstJourney = page.getByRole('region', { name: '首轮修行' })
    await expect(firstJourney.getByText('种下第一株灵草')).toBeVisible()
    await expect(page.getByText('第 1 月 · 第 1 天')).toBeVisible()
    await expect(page.getByRole('button', { name: /道心 0 今日未打卡/ })).toBeVisible()

    const journeyEntry = page.getByRole('button', { name: /任务堂 · 今日可领奖励/ })
    await journeyEntry.click()
    await expect(page.getByRole('dialog', { name: '任务堂' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(journeyEntry).toBeFocused()

    // 任务堂满分：合格奖励灵气 +3、贡献 +5、心得 +8 + 满分加成 +4，并完成道心打卡
    await finishDailyQuiz(page, 'fullScore')
    await expect(page.getByRole('button', { name: /任务堂 · 今日奖励已领 ✓/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /道心 1 今日已打卡/ })).toBeVisible()
    const afterQuiz = await readSave(page)
    expect(afterQuiz.quizDone).toBe(true)
    expect(afterQuiz.resources.qi).toBe(4)
    expect(afterQuiz.resources.contribution).toBe(5)
    expect(afterQuiz.resources.insight).toBe(12)
    await expect(page.getByRole('region', { name: '首轮修行' }).getByText('种下第一株灵草')).toBeVisible()

    // 播种：灵气 4 足够种一块青灵草（消耗 1 灵气，不占行动力）
    await clickButton(page.getByRole('button', { name: '1 号灵田，选择种子' }))
    const plantDialog = page.getByRole('dialog', { name: '1 号田 · 播种' })
    await expect(plantDialog).toBeVisible()
    await expect(plantDialog.getByText('库存 3')).toBeVisible() // 初始青灵草种子 ×3，其余种子均为 0
    await clickButton(plantDialog.getByRole('button', { name: '播种', exact: true }).first())
    await expect(plantDialog).toBeHidden()
    await expect(page.getByText(/生长 0\/5 天/)).toBeVisible()
    await expect(page.getByRole('region', { name: '首轮修行' }).getByText('等待灵草成熟')).toBeVisible()

    // 照料：浇灌与吐纳各耗 1 行动力（3 → 1）
    await clickButton(page.getByRole('button', { name: '浇灌 1 行动力' }))
    await clickButton(page.getByRole('button', { name: '吐纳 1 行动力' }))
    const afterTuna = await readSave(page)
    expect(afterTuna.cultivation).toBeGreaterThanOrEqual(1) // 吐纳 15% 灵光一闪额外 +1（T62 随机源）

    // 坊市场景只看不买（T71 场景化：坊市弹层改挂场景容器；进入非灵田场景自动计时冻结）
    await clickButton(page.getByRole('button', { name: '坊市场景' }))
    const marketScene = page.locator('section[aria-label="坊市场景"]')
    await expect(marketScene.getByText('持有灵石 50')).toBeVisible()
    await expect(page.locator('header').getByText('离开灵田 · 计时已暂停')).toBeVisible()
    await clickButton(page.getByRole('button', { name: '灵田场景' }))
    await expect(page.locator('header').getByText(/约 \d+ 秒后自动进入下一日/)).toBeVisible()

    // 结束一天（T79 时制）：手动日结已由「加速时光」取代，从预览读实际推进天数（≤3、待决机缘处停）
    await clickButton(page.getByRole('button', { name: '加速时光' }))
    const accelDialog = page.getByRole('dialog', { name: '加速时光' })
    const planText = await accelDialog.getByText(/将推进 \d+ 天/).innerText()
    const days = Number(planText.match(/将推进 (\d+) 天/)![1])
    await clickButton(accelDialog.getByRole('button', { name: new RegExp(`加速 ${days} 天`) }))
    await expect(accelDialog).toBeHidden()
    await dismissChoiceIfVisible(page) // 停在待决机缘时出卡，搁下继续
    // 次日重置（行动力 3/3、测验奖励锚现实日不随游戏日重置、自然生长 +推进天数）
    await expect(page.getByText(`第 1 月 · 第 ${1 + days} 天`)).toBeVisible()
    // T49 时间解耦：地力透支已删，同现实日推游戏日无任何惩罚标签
    await expect(page.getByText(/地力透支/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /任务堂 · 今日奖励已领 ✓/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '浇灌 1 行动力' })).toBeEnabled()
    const nextDay = await readSave(page)
    expect(nextDay.day).toBe(1 + days)
    expect(nextDay.quizDone).toBe(true) // 奖励锚现实日：游戏日推进不重置
  })

  test('首屏与导航收敛：导航一行、操作条与首块田在首屏、要事空态一行（T91）', async ({ page }) => {
    await startNewGame(page, 'skip')
    const nav = page.locator('nav[aria-label="场景切换"]')
    // 五个场景页签与任务堂同在导航行；坊市 / 炼丹 / 仓库 / 图鉴 / 灵植堂 / 功法随场景页签进入，不再有重复入口
    await expect(nav.getByRole('button')).toHaveCount(6)
    await expect(nav.getByRole('button', { name: /任务堂 · 今日可领奖励/ })).toBeVisible()
    await expect(page.locator('section[aria-label="全局行动栏"]')).toHaveCount(0)
    for (const name of ['坊市', '炼丹', '仓库', '图鉴', '灵植堂', '功法 Lv1']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
    }

    // 操作条排在要事与灵田之前；默认视口 1280×800 下浇灌 / 加速与首块田的播种入口都在首屏内
    const order = await page.evaluate(() => {
      const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top
      return { actions: top('#journey-actions'), tips: top('section[aria-label="当前要事"]'), fields: top('#journey-fields') }
    })
    expect(order.actions).toBeLessThan(order.tips)
    expect(order.tips).toBeLessThan(order.fields)
    await expect(page.getByRole('button', { name: '浇灌 1 行动力' })).toBeInViewport()
    await expect(page.getByRole('button', { name: '加速时光' })).toBeInViewport()
    await expect(page.getByRole('button', { name: '1 号灵田，选择种子' })).toBeInViewport()

    // 要事无线索时收成一行；有机缘等线索时才展开成卡片（高约 100px 起）
    const tips = page.getByRole('region', { name: '当前要事' })
    expect((await tips.boundingBox())!.height).toBeLessThan(60)
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.encounter.pendingChoice = 'buriedCache'
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const card = page.getByRole('alertdialog', { name: /机缘待决/ })
    await clickButton(card.getByRole('button', { name: '暂且搁下' }))
    await expect(card).toBeHidden()
    // 搁下后入口落在导航行，要事展开并给出同一条线索
    await expect(nav.getByRole('button', { name: '处理待决机缘' })).toBeVisible()
    await expect(tips.getByText(/有一份机缘等待抉择/)).toBeVisible()
    expect((await tips.boundingBox())!.height).toBeGreaterThan(60)

    // 键盘 Tab 按桌面的视觉顺序自左向右走顶栏：暂停时间 → 道心 → 设置，再进导航行。
    // 顶栏窄屏的行序靠 order 调整，DOM 一旦改回窄屏顺序，桌面同一行就会从右往左走。
    // 从导航行第一个页签倒着 Shift+Tab 取顶栏按钮：弹层关掉后浏览器的顺序焦点起点不固定，从 body 正着走不稳
    await page.evaluate(() => (document.querySelector('nav[aria-label="场景切换"] button[aria-label="灵田场景"]') as HTMLElement).focus({ preventScroll: true }))
    const headerOrder: string[] = []
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Shift+Tab')
      headerOrder.unshift(await page.evaluate(() => {
        const el = document.activeElement
        if (!el || !el.closest('header')) return '不在顶栏'
        return (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ')
      }))
    }
    expect(headerOrder.map((name) => name.slice(0, 4))).toEqual(['暂停时间', '道心 0', '设置'])

    // 切场景回到页面顶部（清点面板、别的场景里都要滚到下面才点得到按钮，回灵田时不该停在页面中段）。
    // 用键盘切场景：用点击的话 Playwright 会先把页签滚回视野，页面本来就接近顶部，验不到这条
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    await page.evaluate(() => (document.querySelector('nav[aria-label="场景切换"] button[aria-label="藏经阁场景"]') as HTMLElement).focus({ preventScroll: true }))
    await page.keyboard.press('Enter')
    await expect(page.locator('section[aria-label="藏经阁场景"]')).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)

    // 进游戏同样回顶：窄屏开始页比视口高，开始按钮在页面底部，点它之前页面已经被滚下去。
    // 先清掉本用例的存档：带着旧档点开始会先弹覆盖确认，startNewGame 不处理这一步
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => localStorage.clear())
    await startNewGame(page, 'skip')
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('方向键选弟子、Tab 开局与存档导入纠错', async ({ page }) => {
    await page.goto('/lingzhiji/')
    const first = page.getByRole('radio', { name: /可爱小师妹/ })
    await expect(first).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(first).toBeFocused()
    await first.press('ArrowLeft')
    await expect(page.getByRole('radio', { name: /药锄老翁/ })).toBeChecked()
    await page.keyboard.press('ArrowRight')
    await expect(first).toBeChecked()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('radio', { name: /药锄老翁/ })).toBeChecked()
    await page.keyboard.press('ArrowDown')
    await expect(first).toBeChecked()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: /帅气师兄/ })).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: '以此形象开始修行' })).toBeFocused()
    // 原生媒体后端的音频请求不一定经过 Playwright 的网络事件，直接观察媒体播放结果。
    const hasWebAudio = await page.evaluate(() => 'AudioContext' in window || 'webkitAudioContext' in window)
    if (!hasWebAudio) {
      await page.evaluate(() => {
        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function () {
          const playing = play.call(this)
          if (this.src.endsWith('/audio/bgm-field.mp3')) {
            void playing.then(() => { document.documentElement.dataset.fieldMusicPlaying = 'true' }, () => {})
          }
          return playing
        }
      })
    }
    const fieldMusic = hasWebAudio
      ? page.waitForResponse(response => response.url().endsWith('/audio/bgm-field.mp3') && response.ok())
      : expect(page.locator('html')).toHaveAttribute('data-field-music-playing', 'true')
    await Promise.all([fieldMusic, page.keyboard.press('Enter')])
    await page.getByRole('button', { name: '跳过指引' }).click()
    await page.reload()
    await expect(page.getByRole('radio', { name: /帅气师兄/ })).toBeChecked()
    await page.getByRole('button', { name: '继续修行' }).click()

    const settingsButton = page.getByRole('button', { name: '设置', exact: true })
    await settingsButton.click()
    const settings = page.getByRole('dialog', { name: '设置 · 存档' })
    const input = settings.getByRole('textbox', { name: '导入存档' })
    const submit = settings.getByRole('button', { name: '导入', exact: true })
    await input.fill('  ')
    await expect(submit).toBeDisabled()
    const before = await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)
    await input.fill('无效的导码')
    await submit.click()
    await page.getByRole('alertdialog').getByRole('button', { name: '覆盖并导入' }).click()
    await expect(settings.getByRole('alert')).toContainText('原档已保留')
    await expect(input).toHaveValue('无效的导码')
    expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBe(before)
    await page.keyboard.press('Escape')
    await expect(settingsButton).toBeFocused()
  })

  test('窄屏导入清点存档、缴纳定额后立即打开任务堂', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await startNewGame(page, 'skip')
    const settingsButton = page.getByRole('button', { name: '设置', exact: true })
    await settingsButton.click()
    const settings = page.getByRole('dialog', { name: '设置 · 存档' })
    const code = await settings.getByRole('textbox', { name: /导出存档/ }).inputValue()
    const data = JSON.parse(Buffer.from(code, 'base64').toString('utf8'))
    data.game.day = 30
    data.game.phase = 'quota'
    data.game.inventory.qingling = 15
    data.game.market.next = 'sectPurchase'
    await settings.getByRole('textbox', { name: '导入存档' }).fill(Buffer.from(JSON.stringify(data)).toString('base64'))
    await settings.getByRole('button', { name: '导入', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '覆盖并导入' }).click()

    const quota = page.getByRole('region', { name: '宗门定额，第 1 月' })
    const quiz = page.getByRole('button', { name: /^任务堂 ·/ })
    await expect(quota).toBeVisible()
    await expect(settings).toHaveCount(0)
    await expect(settingsButton).toBeDisabled()
    await expect(quiz).toBeDisabled()
    await expect(page.getByText('定额清点中 · 结算后进入下一日')).toBeVisible()
    const minus = quota.getByRole('button', { name: '减少青灵草缴纳数量' })
    const plus = quota.getByRole('button', { name: '增加青灵草缴纳数量' })
    await expect(minus).toBeDisabled()
    await quota.getByRole('button', { name: /自动预填/ }).click()
    await expect(plus).toBeDisabled()
    await minus.click()
    await expect(quota.getByRole('button', { name: '确认缴纳' })).toBeDisabled()
    await plus.click()
    expect(await quota.evaluate(el => [el, ...el.querySelectorAll('div')].every(box => box.scrollWidth <= box.clientWidth + 1))).toBe(true)
    await quota.getByRole('button', { name: '确认缴纳' }).click()
    await expect(page.getByText('第 2 月 · 第 1 天')).toBeVisible()
    await expect(settings).toHaveCount(0)

    // 按钮和提示的实际位置必须分开；只检验 click 会漏掉等提示自行消失后才成功的回归。
    const notifications = page.getByRole('status').filter({ has: page.getByRole('button', { name: '关闭提示' }) })
    await expect(notifications.getByText('第 1 月定额缴纳')).toBeVisible()
    await expect(notifications.getByText('坊市行情 · 宗门采购')).toBeVisible()
    const toastTop = await notifications.evaluate(el => el.getBoundingClientRect().top)
    const actionsBottom = await page.locator('#journey-actions').evaluate(el => el.getBoundingClientRect().bottom)
    expect(toastTop).toBeGreaterThan(actionsBottom)
    await page.getByRole('button', { name: '吐纳 1 行动力' }).click()
    await expect(page.getByText('今日已吐纳 ✓', { exact: false })).toBeVisible()
    await quiz.click()
    await expect(page.getByRole('dialog', { name: '任务堂' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(quiz).toBeFocused()
  })

  test('首轮收获与要事：真实状态、刷新恢复和委托导航', async ({ page }) => {
    await startNewGame(page, 'finish')
    // 将现有合法存档推进到成熟场景，集中验证收获后的引导与刷新恢复。
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.day = 26
      data.game.fields[0] = { id: 1, status: 'mature', fertility: 1, herb: 'qingling', progress: 5, curYield: 5, dry: 0, halved: false }
      data.game.commissions.active = { id: 'journey-test', herb: 'ninglu', count: 2, reward: { kind: 'stones', amount: 30 } }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const guidance = page.getByRole('region', { name: '首轮修行' })
    const tasks = page.getByRole('region', { name: '当前要事' })
    await expect(guidance.getByText('收获成熟的灵草')).toBeVisible()
    await expect(tasks.getByText(/定额还差 15 当量/)).toBeVisible()
    await expect(tasks.getByText(/凝露花 2 株/)).toBeVisible()
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }))
    await expect(guidance.getByText('为收成安排去处')).toBeVisible()
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await expect(guidance.getByText('为收成安排去处')).toBeVisible()
    await clickButton(guidance.getByRole('button', { name: '知道了' }))
    await expect(guidance).toHaveCount(0)
    await clickButton(page.getByRole('button', { name: '1 号灵田，选择种子' }))
    const seeds = page.getByRole('dialog', { name: '1 号田 · 播种' })
    await expect(seeds.getByText('委托还差 2 株')).toBeVisible()
    await expect(seeds.getByText(/^(青灵草|凝露花)$/).first()).toHaveText('凝露花')
    await page.keyboard.press('Escape')
    await clickButton(tasks.getByRole('button', { name: '查看委托' }))
    await expect(page.getByRole('heading', { name: '灵植堂委托 · 第 1 月' })).toBeVisible()
  })

  test('答题全错：未达合格线仍放行，按未合格档发奖', async ({ page }) => {
    await startNewGame(page, 'skip')
    await finishDailyQuiz(page, 'allWrong')

    // 未合格奖励：灵气 +1、心得 +2、无贡献；打卡不看正确率
    const saved = await readSave(page)
    expect(saved.quizDone).toBe(true)
    expect(saved.resources.qi).toBe(2)
    expect(saved.resources.insight).toBe(2)
    expect(saved.resources.contribution).toBe(0)
    expect(saved.streakCount).toBe(1)
    await expect(page.getByRole('button', { name: /任务堂 · 今日奖励已领 ✓/ })).toBeVisible()
  })

  test('刷新恢复：测验中途关页，继续修行回到作答进度', async ({ page }) => {
    await startNewGame(page, 'skip')
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    const dialog = page.getByRole('dialog', { name: '任务堂' })
    await clickButton(dialog.getByRole('button', { name: /英语四级/ }))
    await clickButton(dialog.getByRole('button', { name: '开始今日任务' }))
    await clickButton(dialog.getByRole('button', { name: '已看完，开始测验' }))

    // 答两题（首题点首个选项保证可控），然后直接刷新
    for (let i = 0; i < 2; i++) {
      await clickButton(dialog.locator('.grid button:not([disabled])').first())
      await expect(dialog.getByRole('button', { name: /下一题|查看结果/ })).toBeVisible()
      await clickButton(dialog.getByRole('button', { name: /下一题|查看结果/ }))
    }
    await page.reload()
    await expect(page.getByRole('button', { name: '继续修行' })).toBeVisible()
    await clickButton(page.getByRole('button', { name: '继续修行' }))

    // 恢复后仍在第 1 天，任务堂回到第 3 题（已答 2 题）
    await expect(page.getByText('第 1 月 · 第 1 天')).toBeVisible()
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    await expect(dialog.getByText('3/10')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '下一题' })).toBeHidden()
  })

  test('覆盖确认：有存档时开始新修行需游戏内弹窗确认，取消不丢档', async ({ page }) => {
    // 先造出一个存档：完整答完当日任务（弹窗确认只在 hasSave 时出现）
    await startNewGame(page, 'skip')
    await finishDailyQuiz(page, 'fullScore')
    await page.reload()
    await expect(page.getByRole('button', { name: '继续修行' })).toBeVisible()

    // 点开始修行 → 游戏内确认弹窗（原生 confirm 已替换）
    await clickButton(page.getByRole('button', { name: '以此形象开始修行' }))
    const confirmDialog = page.getByRole('alertdialog', { name: '开始新修行' })
    await expect(confirmDialog).toBeVisible()
    await expect(confirmDialog.getByText(/覆盖现有存档/)).toBeVisible()

    // 取消 → 留在启动页，旧存档仍在（继续修行入口还在）
    await clickButton(confirmDialog.getByRole('button', { name: '取消' }))
    await expect(confirmDialog).toBeHidden()
    await expect(page.getByRole('heading', { name: '灵植记' })).toBeVisible()
    await expect(page.getByRole('button', { name: '继续修行' })).toBeVisible()

    // 覆盖并开始 → 进入全新的第 1 天
    await clickButton(page.getByRole('button', { name: '以此形象开始修行' }))
    await clickButton(page.getByRole('alertdialog', { name: '开始新修行' }).getByRole('button', { name: '覆盖并开始' }))
    await expect(page.getByRole('heading', { name: '我的灵田' })).toBeVisible()
    await expect(page.getByText('第 1 月 · 第 1 天')).toBeVisible()
    const fresh = await readSave(page)
    expect(fresh.day).toBe(1)
    expect(fresh.resources.stones).toBe(50)
  })

  test('等待收成可撤销，邻株一同成熟后停下并保留事件收入', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 31, rngState: 1, realm: 9, cultivation: 1240, milestoneShown: true })
      g.tribulation.status = 'done'
      g.inventory.qingling = 20
      g.codex.qingling.unlocked = true
      g.resources.qi = 3
      g.commissions.active = { id: 'combo', herb: 'chisui', count: 3, extra: { herb: 'ninglu', count: 1 }, reward: { kind: 'contribution', amount: 84 } }
      Object.assign(g.fields[0], { status: 'growing', herb: 'ninglu', progress: 4, dry: 0, halved: false, curYield: 5 })
      Object.assign(g.fields[1], { status: 'growing', herb: 'chisui', progress: 1, dry: 0, halved: false, curYield: 3 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await expect(page.getByText(/赤髓参 3 株（田中预计 3 株）/)).toBeVisible()
    const open = page.getByRole('button', { name: '加速时光' })
    const dialog = page.getByRole('dialog', { name: '加速时光' })
    const wait = dialog.getByRole('checkbox', { name: '等到可收获' })
    await clickButton(open)
    await expect(wait).not.toBeChecked()
    await expect(dialog.getByText(/将推进 [1-3] 天/)).toBeVisible()
    await expect(dialog).toContainText('1 号田先熟，再等约 8 天，2 号田成熟后可相融')
    await wait.check()
    await expect(dialog.getByText(/将推进 11 天/)).toBeVisible()
    await expect(dialog.getByText(/1、2 号田可收获并相融/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '取消' }))
    const before = await readSave(page)
    expect(before.day).toBe(31)
    await clickButton(open)
    await expect(wait).toBeChecked()
    await clickButton(dialog.getByRole('button', { name: '加速 11 天' }))
    await expect(dialog).toBeHidden()
    const after = await readSave(page)
    expect(after.day).toBe(42)
    expect(after.resources.qi).toBe(6)
    expect(after.resources.stones).toBe(before.resources.stones + 30)
    expect(after.fields.slice(0, 2).map(f => f.status)).toEqual(['mature', 'mature'])
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.log[0].text, SAVE_KEY)).toContain('灵石 +30')
  })

  test('委托材料从坊市余量到月末预填，手动多选时提示并可改回', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      g.day = 31
      g.inventory.qingling = 24
      g.inventory.ninglu = 2
      g.codex.qingling.unlocked = g.codex.ninglu.unlocked = true
      g.commissions.active = { id: 'one', herb: 'qingling', count: 5, reward: { kind: 'stones', amount: 40 } }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const stock = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.inventory.qingling, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: '坊市场景' }))
    await clickButton(page.getByRole('button', { name: '出售', exact: true }))
    await clickButton(page.getByRole('button', { name: '青灵草数量设为最大' }))
    await expect(page.getByText('将用掉委托材料 青灵草 5 株')).toBeVisible()
    await clickButton(page.getByRole('button', { name: '青灵草数量设为余量 8 株' }))
    expect(await stock()).toBe(24)
    await expect(page.getByText(/将用掉委托材料/)).toHaveCount(0)
    await clickButton(page.getByRole('button', { name: '出售 ×8' }))
    await expect.poll(stock).toBe(16)
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      Object.assign(data.game, { day: 60, phase: 'quota' })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const quota = page.getByRole('region', { name: '宗门定额，第 2 月' })
    const autofill = quota.getByRole('button', { name: /自动预填/ })
    await clickButton(autofill)
    await expect(quota.getByText(/将用掉委托材料/)).toHaveCount(0)
    await expect(quota).toContainText('扣除预留委托材料，缴后可用 0 当量')
    await clickButton(quota.getByRole('button', { name: '增加青灵草缴纳数量' }))
    await expect(quota).toContainText('扣除预留委托材料，缴后可用 0 当量')
    await expect(quota.getByText(/将用掉委托材料 青灵草 1 株/)).toBeVisible()
    await clickButton(autofill)
    await clickButton(quota.getByRole('button', { name: '确认缴纳' }))
    await expect.poll(stock).toBe(5)
    await expect(page.getByText(/委托材料已备齐/)).toBeVisible()
    await clickButton(page.getByRole('button', { name: '洞府场景' }))
    const cave = page.locator('section[aria-label="洞府场景"]')
    await clickButton(cave.getByRole('button', { name: '炼丹坊页' }))
    await expect(cave.getByText('将用掉委托材料 青灵草 5 株')).toBeVisible()
    await clickButton(cave.getByRole('button', { name: '开炼' }).first())
    const confirm = page.getByRole('alertdialog', { name: '开炼聚气丹' })
    await expect(confirm).toContainText('将用掉委托材料 青灵草 5 株')
    await clickButton(confirm.getByRole('button', { name: '取消' }))
    await expect(confirm).toBeHidden()
    expect(await stock()).toBe(5)
  })

  test('加速快进：种下青灵草推进至成熟，田块可收获（T49 时间解耦 + T79 加速时光）', async ({ page }) => {
    await startNewGame(page, 'skip')
    // 领测验奖励拿灵气并种一块青灵草（新周期 5 天成熟）
    await finishDailyQuiz(page, 'fullScore')
    await clickButton(page.getByRole('button', { name: '1 号灵田，选择种子' }))
    const plantDialog = page.getByRole('dialog', { name: '1 号田 · 播种' })
    await clickButton(plantDialog.getByRole('button', { name: '播种', exact: true }).first())
    await expect(plantDialog).toBeHidden()

    const harvest = page.getByRole('button', { name: /收获 · 1 行动力/ }).first()
    await accelerateUntilVisible(page, harvest)

    // 存档真相源：灵田成熟即可收——灵雨等事件可提前催熟，日数不必恰在第 6 日，加速入口被成熟门控停用即到位
    const saved = await readSave(page)
    expect(saved.day).toBeGreaterThan(1)
    expect(saved.fields[0]).toMatchObject({ status: 'mature', herb: 'qingling' })

    // 收获闭环：成熟当天即可收获
    await clickButton(harvest)
    const after = await readSave(page)
    expect(after.fields[0].status).toBe('empty')
  })

  test('洞府走查：三页签（图鉴/仓库/炼丹坊）切换与炼丹闭环（T72 场景化；DES-LINGZHIJI-ALCHEMY-001）', async ({ page }) => {
    // 开局种子取自时间：这批青灵草因阵法波动晚熟，收成足够开炼聚气丹。
    await page.clock.setFixedTime(new Date('2026-12-12T04:00:37Z'))
    await startNewGame(page, 'skip')
    await finishDailyQuiz(page, 'fullScore')
    // 种一块青灵草并加速催熟（与加速快进用例同路径）
    await clickButton(page.getByRole('button', { name: '1 号灵田，选择种子' }))
    const plantDialog = page.getByRole('dialog', { name: '1 号田 · 播种' })
    await clickButton(plantDialog.getByRole('button', { name: '播种', exact: true }).first())
    await expect(plantDialog).toBeHidden()
    const harvest = page.getByRole('button', { name: /收获 · 1 行动力/ }).first()
    await accelerateUntilVisible(page, harvest)
    await clickButton(harvest)

    // 导航页签进洞府、再选炼丹坊页签（T91 起原全局行动栏的快捷入口并入场景页签）：
    // 炉位空闲，聚气丹材料齐（收获 ≥5 株青灵草）
    const nav = page.locator('nav[aria-label="场景切换"]')
    const cave = page.locator('section[aria-label="洞府场景"]')
    await clickButton(nav.getByRole('button', { name: '洞府场景' }))
    await expect(cave).toBeVisible()
    await clickButton(cave.getByRole('button', { name: '炼丹坊页' }))
    await expect(cave.getByText('炉位空闲 · 可开新炉')).toBeVisible()

    // 三页签走查：图鉴计数行 → 仓库折算合计 → 回炼丹坊
    await clickButton(cave.getByRole('button', { name: '图鉴页' }))
    await expect(cave.getByText(/收集 \d+ \/ \d+ 种灵植/)).toBeVisible()
    await clickButton(cave.getByRole('button', { name: '仓库页' }))
    await expect(cave.getByText(/定额储备折算合计/)).toBeVisible()
    await clickButton(cave.getByRole('button', { name: '炼丹坊页' }))
    await expect(cave.getByText('炉位空闲 · 可开新炉')).toBeVisible()

    await expect(cave.getByText(/开炼后定额储备/).first()).toBeVisible()
    // 开炼聚气丹：材料一次性扣除
    await clickButton(cave.getByRole('button', { name: '开炼' }).first())
    await expect(cave.getByText(/炼制中 · 聚气丹/)).toBeVisible()
    const brewing = await readSave(page)
    expect(brewing.alchemy?.brewing?.doneDay).toBe(brewing.day + 3)

    await expect(cave.getByText('丹炉使用中').first()).toBeVisible()
    // 炉位互斥：炼制中全部开炼按钮禁用
    await expect(cave.getByRole('button', { name: '开炼' }).first()).toBeDisabled()

    // 回灵田加速到丹成日（doneDay = 开炼日 + 3；加速时光在丹成时停），场景页签（洞府）亮「丹成可领」徽记
    await clickButton(page.getByRole('button', { name: '灵田场景' }))
    await accelerateUntilVisible(page, nav.getByRole('button', { name: '洞府场景' }).getByText(/丹成可领/))

    // 领取：修为 +10 即服入账（gainCultivation 统一口），炉位释放；页签态是瞬态 UI 状态，这里显式选到炼丹坊页签
    await clickButton(nav.getByRole('button', { name: '洞府场景' }))
    await clickButton(cave.getByRole('button', { name: '炼丹坊页' }))
    await clickButton(cave.getByRole('button', { name: '领取' }))
    await expect(cave.getByText('炉位空闲 · 可开新炉')).toBeVisible()
    const saved = await readSave(page)
    // 修为 = 丹药 +10 即服 + 收获修为（≥5 株青灵草 ×1，上品/变异掷点浮动），炉位已释放
    expect(saved.cultivation).toBeGreaterThanOrEqual(15)
    expect(saved.alchemy?.brewing).toBeNull()
  })

  test('藏经阁走查：功课概览 + 委托闭环 + 功法页签（T73 场景化）', async ({ page }) => {
    await startNewGame(page, 'skip')
    await finishDailyQuiz(page, 'fullScore')

    // 场景页签切藏经阁：功课概览只读派生（已领奖励 + 复习计划），委托页签默认激活
    const nav = page.locator('nav[aria-label="场景切换"]')
    const library = page.locator('section[aria-label="藏经阁场景"]')
    await clickButton(nav.getByRole('button', { name: '藏经阁场景' }))
    await expect(library).toBeVisible()
    await expect(library.getByText(/今日奖励已领 ✓/)).toBeVisible()
    await expect(library.getByRole('heading', { name: '灵植堂委托 · 第 1 月' })).toBeVisible()
    const studyEntry = library.getByRole('button', { name: '进入任务堂' })
    await studyEntry.click()
    await expect(page.getByRole('dialog', { name: '任务堂' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(studyEntry).toBeFocused()
    // 新档首月不出委托（引擎口径：第 2 月起），空态文案可见
    await expect(library.getByText('本月暂无可接委托 · 下月初刷新')).toBeVisible()

    // 功法页签：新档功法 Lv1，进阶按钮禁用（合格奖励后心得 12/100 仍不足）
    await clickButton(library.getByRole('button', { name: '功法页' }))
    await expect(library.getByText(/当前：Lv1/)).toBeVisible()
    await expect(library.getByRole('button', { name: '进阶' })).toBeDisabled()

    // 注入第 1 月委托（引擎首月不出委托，注入可控验证接取 → 缺口禁用 → 放弃闭环）
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.commissions.offers = [{ id: 'm1-qingling', herb: 'qingling', count: 2, reward: { kind: 'stones', amount: 30 } }]
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    // 导航页签切藏经阁并定位到委托页签（场景态瞬态，重进默认委托页）
    await clickButton(nav.getByRole('button', { name: '藏经阁场景' }))
    await expect(library.getByText(/青灵草 ×2/)).toBeVisible()
    await expect(library.getByText('还缺 青灵草 2 株')).toBeVisible()
    await clickButton(library.getByRole('button', { name: '接取', exact: true }))
    await expect(library.getByText(/材料未齐/)).toBeVisible()
    await expect(library.getByText(/0 → -2/)).toHaveCount(0)
    // 库存 0：交付缺口禁用；放弃不扣库存，本月资格已消耗
    await expect(library.getByRole('button', { name: '交付', exact: true })).toBeDisabled()
    const abandon = library.getByRole('button', { name: '放弃委托' })
    await clickButton(abandon)
    const confirm = page.getByRole('alertdialog', { name: '放弃委托' })
    await expect(confirm).toHaveAccessibleDescription(/放弃后要到下月才能再接/)
    await expect(confirm.getByRole('button', { name: '取消' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(abandon).toBeFocused()
    await clickButton(abandon)
    await clickButton(confirm.getByRole('button', { name: '确认放弃' }))
    await expect(library.getByText('本月已接过委托，下月可再接。')).toBeFocused()

    // 二次注入：重置接取资格并补足库存，验证交付闭环（引擎月度限制不放宽，仅测试注入）
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.commissions.acceptedThisMonth = false
      data.game.inventory.qingling = 2
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(nav.getByRole('button', { name: '藏经阁场景' }))
    await clickButton(library.getByRole('button', { name: '接取', exact: true }))
    await expect(library.getByText('库存 2 → 0', { exact: true })).toBeVisible()
    await expect(library.getByText('2 → 0', { exact: true })).toBeVisible()
    await clickButton(library.getByRole('button', { name: '交付', exact: true }))
    await expect(library.getByText(/✓ 交付成功：灵石 \+30/)).toBeFocused()
    const saved = await readSave(page)
    expect(saved.resources.stones).toBe(80) // 50 初始 + 30 委托奖励
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).game.commissions.active, SAVE_KEY)).toBeNull()

    // 功课概览「进入任务堂」仍走模态流程（衬底已换藏经阁内景，答题入口不回归）
    await clickButton(library.getByRole('button', { name: '进入任务堂' }))
    const quizDialog = page.getByRole('dialog', { name: '任务堂' })
    await expect(quizDialog.getByText('今日功课')).toBeVisible()
    await clickButton(quizDialog.getByRole('button', { name: '关闭任务堂' }))
    await expect(quizDialog).toBeHidden()
  })

  test('山中花会可自选搭配，跨月续办，取消不扣款，小记入册后可用八滴灵露', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.version = 20
      const g = data.game
      delete g.storyFairs
      Object.assign(g, { day: 361, realm: 9, cultivation: 3300, milestoneShown: true, gongfa: 5, letterDew: 3 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      g.resources = { stones: 3200, insight: 0, contribution: 95, qi: 9 }
      Object.assign(g.inventory, { qingling: 12, xiaoguang: 2, shuangyue: 2, xuelu: 2 })
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const game = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(button('继续修行'))
    }
    await resume()
    await clickButton(button('查看花会'))
    const select = page.getByRole('combobox', { name: '花会主题' })
    await expect(select.getByRole('option')).toHaveCount(10)
    await select.selectOption({ label: '宵光花、血露花 · 已备齐' })
    const heading = page.getByRole('heading', { name: '寄给明年', exact: true })
    await expect(heading).toBeVisible()
    await expect(page.getByText(/邮差逐封盖戳/)).toHaveCount(0)
    await clickButton(button('筹办花会'))
    await expect(heading).toBeInViewport()
    expect(await game()).toMatchObject({ storyFairs: [], letterDew: 3, resources: { stones: 3200 } })
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.day = 391
      data.game.commissions.acceptedThisMonth = false
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await resume()
    await clickButton(button('查看委托'))
    await clickButton(button('举办花会'))
    const confirm = page.getByRole('alertdialog', { name: '举办「寄给明年」' })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await expect(confirm).toContainText('花费 1200 灵石，余 2000 灵石')
    await expect(confirm.getByRole('button', { name: '取消' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(button('举办花会')).toBeFocused()
    expect(await game()).toMatchObject({ storyFairs: [], inventory: { xiaoguang: 2, xuelu: 2 }, resources: { stones: 3200 } })
    await clickButton(button('举办花会'))
    await clickButton(confirm.getByRole('button', { name: '确认举办' }))
    await expect(page.getByRole('heading', { name: '花会小记 · 寄给明年', exact: true })).toBeInViewport()
    expect(await game()).toMatchObject({
      storyFairs: ['post'], letterDew: 8, inventory: { xiaoguang: 0, xuelu: 0, shuangyue: 2 }, resources: { stones: 2000, insight: 0 },
    })
    await resume()
    await clickButton(button('洞府场景'))
    await clickButton(button('图鉴页'))
    await clickButton(button('花会小记 1/10'))
    const entry = page.getByRole('region', { name: '花会小记' }).getByRole('article')
    await expect(entry).toBeInViewport()
    await expect(entry).toContainText('邮差逐封盖戳')
    await expect(page.getByRole('heading', { name: '尾声 · 给种花人的请帖', exact: true })).toHaveCount(0)
    await clickButton(button('灵田场景'))
    await clickButton(button('1 号灵田，选择种子'))
    const row = page.getByRole('group', { name: '青灵草播种方案' })
    await expect(row).toContainText('已计入灵露催长 3 天 · 余 5 滴')
    await clickButton(row.getByRole('button', { name: '播种' }))
    expect((await game()).letterDew).toBe(5)
  })

  test('月末抢收保住相融和花材，缴足后继续筹办', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 1710, rngState: 1, realm: 9, cultivation: 3324, milestoneShown: true, gongfa: 5 })
      g.tribulation.status = 'done'
      g.resources.qi = 2
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      g.commissions.active = {
        id: 'fair-55-dawn', herb: 'tianxi', count: 2, extra: { herb: 'chilong', count: 2 },
        reward: { kind: 'dew', fair: 'dawn', amount: 8, month: 55 },
      }
      Object.assign(g.inventory, { qingling: 13, chilong: 1 })
      Object.assign(g.fields[0], { status: 'growing', herb: 'tianxin', progress: 14, dry: 0, halved: false, curYield: 2 })
      Object.assign(g.fields[1], { status: 'mature', herb: 'qingling', progress: 4, dry: 0, halved: false, curYield: 6 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await clickButton(button('继续修行'))
    const tasks = page.getByRole('region', { name: '当前要事' })
    await expect(tasks).toContainText('今天结算，留花后定额还差 2 当量。先灌注 2 次')
    await clickButton(button('查看定额'))
    await expect(page.getByText('留出已备花材后，定额储备 13/15 当量，还差 2 当量。')).toBeVisible()
    await expect(page.getByText(/足额 ✓/)).toHaveCount(0)
    await clickButton(button('灵田场景'))
    const boost = page.getByRole('button', { name: /^灌注/ })
    const actions = page.locator('#journey-actions')
    await expect(actions.getByRole('button', { name: /^吐纳/ })).toHaveAccessibleDescription(/请留 1 点行动力/)
    await expect(boost).toHaveAccessibleDescription('灌注一次，全田生长 +2 天')
    await clickButton(boost)
    await expect(tasks).toContainText('先灌注 1 次')
    await expect(boost).toHaveAccessibleDescription('灌注一次可催熟 1 号田，收获时可相融')
    await clickButton(boost)
    await expect(boost).toBeDisabled()
    await expect(tasks).toContainText('现在可收 2 号田的青灵草补足，同时获得天息草种子')
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }).nth(1))
    await expect(actions).not.toContainText('请留 1 点行动力')
    await expect(tasks).not.toContainText('定额还差')
    await clickButton(button('准备好了，结算定额'))
    const quota = page.getByRole('region', { name: '宗门定额，第 57 月' })
    await clickButton(quota.getByRole('button', { name: /自动预填/ }))
    const harvest = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.inventory.qingling, SAVE_KEY)
    await expect(quota).toContainText(`扣除预留花材，缴后可用 ${harvest - 15} 当量`)
    await expect(quota).not.toContainText('将用掉委托材料')
    await clickButton(quota.getByRole('button', { name: '增加赤龙果缴纳数量' }))
    await expect(quota).toContainText('将用掉委托材料 赤龙果 1 株')
    await expect(quota).toContainText(`扣除预留花材，缴后可用 ${harvest - 15} 当量`)
    await clickButton(quota.getByRole('button', { name: '减少赤龙果缴纳数量' }))
    await clickButton(button('确认缴纳'))
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    expect(saved.day).toBe(1711)
    expect(saved.month.ledger.at(-1)).toMatchObject({ month: 57, paid: true })
    expect(saved.seeds.tianxi).toBeGreaterThan(0)
    expect(saved.inventory.chilong).toBe(1)
    expect(saved.commissions.active.id).toBe('fair-55-dawn')
  })

  async function prepareLanternFair(page: Page, fullyStocked = false) {
    await page.setViewportSize({ width: 320, height: 640 })
    await startNewGame(page, 'skip')
    await page.evaluate(({ key, fullyStocked }) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 1710, rngState: 2, realm: 9, cultivation: 3324, milestoneShown: true, gongfa: 5, ap: 2 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      g.commissions.active = {
        id: 'fair-55-lantern', herb: 'xiaoguang', count: 2, extra: { herb: 'shuangyue', count: 2 },
        reward: { kind: 'dew', fair: 'lantern', amount: 8, month: 55 },
      }
      g.inventory.shuangyue = 1
      if (fullyStocked) {
        Object.assign(g.inventory, { qingling: 15, shuangyue: 2, xiaoguang: 2 })
        Object.assign(g.resources, { stones: 1200, qi: 2 })
      }
      for (const f of g.fields.slice(0, 2)) {
        Object.assign(f, { status: 'mature', herb: 'ninglu', progress: 6, dry: 0, halved: false, curYield: 3 })
      }
      localStorage.setItem(key, JSON.stringify(data))
    }, { key: SAVE_KEY, fullyStocked })
    await page.reload()
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    await clickButton(button('继续修行'))
    return { button, saved }
  }

  test('坊市与田间补种共用花会费用确认，取消后继续在原田操作', async ({ page }) => {
    const { button, saved } = await prepareLanternFair(page, true)
    const confirm = page.getByRole('alertdialog', { name: '确认购买' })
    const original = await saved()
    await clickButton(button('坊市场景'))
    const market = page.getByRole('region', { name: '坊市场景' })
    const buy = (name: string) => market.getByRole('group', { name, exact: true }).getByRole('button', { name: '购买' })
    await expect(market).toContainText('留花后定额 15/15')
    await clickButton(buy('凝露花种'))
    await expect(confirm).toContainText('需 11 灵石，余 1189 灵石')
    await expect(confirm).toContainText('「一河灯火」还差 11 灵石')
    await expect(button('取消')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(buy('凝露花种')).toBeFocused()
    await clickButton(buy('聚灵符'))
    await expect(confirm).toContainText('「一河灯火」还差 80 灵石')
    await clickButton(button('取消'))
    expect(await saved()).toEqual(original)

    await clickButton(button('灵田场景'))
    await clickButton(button('3 号灵田，选择种子'))
    const row = page.getByRole('group', { name: '凝露花播种方案' })
    const seed = row.getByRole('button', { name: '购买种子 · 11 灵石' })
    await clickButton(seed)
    await expect(confirm).toContainText('需 11 灵石，余 1189 灵石')
    await page.keyboard.press('Escape')
    await expect(seed).toBeFocused()
    expect(await saved()).toEqual(original)
    await clickButton(seed)
    await clickButton(button('仍要购买'))
    const plant = row.getByRole('button', { name: '播种', exact: true })
    await expect(plant).toBeFocused()
    const bought = await saved()
    expect(bought.seeds.ninglu).toBe(1)
    expect(bought.resources.stones).toBe(1189)
    expect(bought.fields[2].status).toBe('empty')
    await clickButton(plant)
    expect((await saved()).fields[2]).toMatchObject({ status: 'growing', herb: 'ninglu' })
    await clickButton(button('坊市场景'))
    await expect(market).toContainText('「一河灯火」还差 11 灵石')
    await clickButton(buy('聚灵符'))
    await expect(button('明日生效')).toBeDisabled()
    expect((await saved()).resources.stones).toBe(1109)
  })

  test('月末开炉留花预览可取消，确认只扣一次，补收后跨月领取', async ({ page }) => {
    const { button, saved } = await prepareLanternFair(page, true)
    const cave = page.getByRole('region', { name: '洞府场景' })
    await clickButton(button('洞府场景'))
    await clickButton(button('炼丹坊页'))
    const recipe = cave.getByRole('group', { name: '聚气丹' })
    const brew = recipe.getByRole('button', { name: '开炼' })
    await expect(cave).toContainText('已留出花材 110 当量')
    await expect(cave).toContainText('田中预计 8 株')
    await expect(recipe).toContainText('下月第 2 天成丹')
    await expect(recipe).toContainText('开炼后定额储备 10/15，还差 5 当量')
    await expect(recipe).toContainText('「一河灯火」费用将差 10 灵石')
    const before = await saved()
    await clickButton(brew)
    const confirm = page.getByRole('alertdialog', { name: '开炼聚气丹' })
    await expect(confirm).toContainText('余 1190 灵石')
    await expect(confirm.getByRole('button', { name: '取消' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(brew).toBeFocused()
    const cancelled = await saved()
    expect(cancelled.inventory).toEqual(before.inventory)
    expect(cancelled.resources).toEqual(before.resources)
    expect(cancelled.alchemy.brewing).toBeNull()

    await clickButton(brew)
    await clickButton(button('仍要开炼'))
    await expect(brew).toBeDisabled()
    await expect(cave.getByRole('status')).toContainText('下月第 2 天成丹 · 剩 2 天')
    const started = await saved()
    expect(started.inventory).toMatchObject({ qingling: 10, xiaoguang: 2, shuangyue: 2 })
    expect(started.resources).toMatchObject({ stones: 1190, qi: 1 })
    expect(started.alchemy.brewing).toEqual({ recipe: 'juqi', doneDay: 1712 })

    await clickButton(button('灵田场景'))
    await clickButton(button('收获 · 1 行动力').first())
    await clickButton(button('收获 · 1 行动力'))
    await clickButton(button('准备好了，结算定额'))
    await clickButton(button(/自动预填/))
    await clickButton(button('确认缴纳'))
    // 窄屏只显示火苗，读屏说明保留完整状态。
    await accelerateUntilVisible(page, button('洞府场景').getByText('🔥'))
    await expect(button('洞府场景')).toHaveAccessibleDescription('丹成可领')
    const ready = await saved()
    expect(ready.day).toBe(1712)
    expect(ready.inventory).toMatchObject({ xiaoguang: 2, shuangyue: 2 })
    expect(ready.commissions.active.id).toBe('fair-55-lantern')
    await clickButton(button('洞府场景'))
    await clickButton(button('炼丹坊页'))
    await clickButton(button('领取'))
    await expect(cave.getByRole('status')).toContainText('已服用聚气丹 · 修为 +10')
    expect((await saved()).cultivation).toBe(ready.cultivation + 10)
  })

  test('月末合收后对比预填，保留霜月草跨月筹办', async ({ page }) => {
    const { button, saved } = await prepareLanternFair(page)
    const tasks = page.getByRole('region', { name: '当前要事' })
    await expect(tasks).toContainText('今天收 1、2 号田，共需 2 点行动力')
    await clickButton(button('收获 · 1 行动力').first())
    await expect(tasks).toContainText('现在可收 2 号田的凝露花补足')
    await clickButton(button('收获 · 1 行动力'))
    await expect(tasks).not.toContainText('定额还差')
    await clickButton(button('准备好了，结算定额'))
    const quota = page.getByRole('region', { name: '宗门定额，第 57 月' })
    const standard = button(/自动预填/)
    const keep = button(/保留花材/)
    await expect(standard).toContainText('占用花材 霜月草 1 株')
    await expect(keep).toContainText('多缴 1 当量')
    await expect(keep).toContainText('凝露花 ×8')
    const before = await saved()
    await clickButton(standard)
    await expect(quota).toContainText('将用掉委托材料 霜月草 1 株')
    await clickButton(keep)
    await expect(keep).toHaveAttribute('aria-pressed', 'true')
    await expect(quota).not.toContainText('将用掉委托材料')
    await clickButton(button('减少凝露花缴纳数量'))
    await expect(keep).toHaveAttribute('aria-pressed', 'false')
    await expect(button('确认缴纳')).toBeDisabled()
    expect((await saved()).inventory).toEqual(before.inventory)
    await clickButton(keep)
    await expect(quota).toContainText('超额 1 当量')
    expect(await quota.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await clickButton(button('确认缴纳'))
    const after = await saved()
    expect(after.inventory).toMatchObject({ ninglu: 0, shuangyue: 1 })
    expect(after.commissions.active.id).toBe('fair-55-lantern')
    expect(after.month.ledger.at(-1).detail).toBe('足额缴纳（凝露花×8，折算 16 当量）')
    expect(after.day).toBe(1711)
  })

  test('花会筹款从播种到按需出售，误卖花材或定额都可取消', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 361, rngState: 1, realm: 9, cultivation: 3324, milestoneShown: true, gongfa: 5, letterDew: 3 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      g.resources = { stones: 1190, insight: 0, qi: 9, contribution: 95 }
      g.market.current = 'sectPurchase'
      Object.assign(g.inventory, { qingling: 15, xiaoguang: 2, shuangyue: 2 })
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const game = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('查看花会'))
    await clickButton(button('筹办花会'))
    await expect(page.getByText(/可在 1 号田种青灵草/).first()).toBeVisible()
    await clickButton(button('灵田场景'))
    await clickButton(button('1 号灵田，选择种子'))
    const field = page.getByRole('dialog', { name: '1 号田 · 播种' })
    const row = field.getByRole('group').first()
    await expect(row).toHaveAccessibleName('青灵草播种方案')
    await expect(row).toContainText('花会筹款 · 预计卖 2 株')
    await clickButton(row.getByRole('button', { name: '播种' }))
    await expect(page.getByText(/青灵草成熟后，留出花材和定额/)).toBeVisible()
    await clickButton(button('加速时光'))
    await clickButton(page.getByRole('dialog', { name: '加速时光' }).getByRole('button', { name: /加速 1 天/ }))
    await clickButton(button('收获 · 1 行动力'))
    await clickButton(button('坊市场景'))
    await clickButton(button('出售'))
    const original = await game()
    const dialog = page.getByRole('alertdialog', { name: '出售确认' })
    await clickButton(button('青灵草数量设为最大'))
    await clickButton(button(`出售 ×${original.inventory.qingling}`))
    await expect(dialog).toContainText('月末定额还差 15 当量')
    await clickButton(button('取消'))
    await clickButton(button('宵光花数量设为最大'))
    await clickButton(button('出售 ×2'))
    await expect(dialog).toContainText('将用掉花会材料 宵光花 2 株')
    await expect(dialog).not.toContainText('月末定额还差')
    await page.keyboard.press('Escape')
    await expect(button('出售 ×2')).toBeFocused()
    await clickButton(button('青灵草数量设为筹款所需 2 株'))
    expect(await game()).toEqual(original)
    const market = page.getByRole('region', { name: '坊市场景' })
    await clickButton(market.getByRole('button', { name: '出售 ×2', exact: true }).first())
    await expect(dialog).toHaveCount(0)
    await expect(market.getByText(/「一河灯火」费用已备齐/)).toBeVisible()
    await expect(button('青灵草数量设为筹款所需 2 株')).toHaveCount(0)
    expect((await game()).resources.stones).toBe(1202)
    await clickButton(button('藏经阁场景'))
    await clickButton(button('举办花会'))
    await clickButton(button('确认举办'))
    const result = await game()
    expect(result).toMatchObject({ storyFairs: ['lantern'], resources: { stones: 2 }, letterDew: 8 })
    expect(result.inventory.qingling).toBeGreaterThanOrEqual(15)
  })

  test('花会只补缺少的相邻父本，取种后播种、收获再举办', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 361, realm: 9, cultivation: 3300, milestoneShown: true, gongfa: 5, letterDew: 4, rngState: 1 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      Object.assign(g.resources, { stones: 2000, qi: 6 })
      Object.assign(g.inventory, { qingling: 15, xiaoguang: 2 })
      Object.assign(g.fields[0], { herb: 'yuejian', status: 'growing', progress: 4, dry: 0, halved: false, curYield: 4 })
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const game = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    const tips = page.getByRole('region', { name: '当前要事' })
    const dialog = page.getByRole('dialog')
    const first = dialog.getByRole('group').first()
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('藏经阁场景'))
    await page.getByRole('combobox', { name: '花会主题' }).selectOption({ label: '宵光花、霜月草 · 缺 2 株' })
    await expect(page.getByText(/留住 1 号田，在 2 号田补种雪芯兰/)).toBeVisible()
    await clickButton(button('筹办花会'))
    await clickButton(button('灵田场景'))
    await expect(tips).toContainText('2 号田补种雪芯兰（买种需 27 灵石）')
    await clickButton(button('加速时光'))
    await expect(dialog).toContainText('留住 1 号田，在 2 号田补种雪芯兰（买种需 27 灵石）')
    await expect(dialog).not.toContainText('1 号田可收获')
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(button('加速 1 天')).toBeInViewport({ ratio: 1 })
    await expect(button('取消')).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 360, height: 740 })
    await clickButton(button('加速 1 天'))
    await expect(page.getByText(/加速时光：1 号田已熟，可先补种/)).toBeVisible()
    await expect(page.getByText(/待收 0 · 待补种 1/)).toBeVisible()
    await clickButton(button('3 号灵田，选择种子'))
    await expect(dialog.getByText(/委托 · 取霜月草种/)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await clickButton(button('2 号灵田，选择种子'))
    await expect(first).toHaveAccessibleName('雪芯兰播种方案')
    await expect(dialog.getByText(/委托 · 取霜月草种/)).toHaveCount(1)
    await clickButton(first.getByRole('button', { name: '购买种子 · 27 灵石' }))
    await clickButton(first.getByRole('button', { name: '播种' }))
    await expect(tips).toContainText('等 1、2 号田都成熟，约 4 天后收一株取种')
    await expect(page.getByText(/再等约 4 天，2 号田成熟后可相融/)).toBeVisible()
    expect(await game()).toMatchObject({ letterDew: 0, resources: { stones: 1973, qi: 4 }, seeds: { xuexin: 0 } })
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('3 号灵田，选择种子'))
    await expect(dialog.getByText(/委托 · 取霜月草种/)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await accelerateUntilVisible(page, tips.getByText(/都已成熟，收一株取种/))
    const harvest = button('收获 · 1 行动力')
    await clickButton(harvest.first())
    expect((await game()).seeds.shuangyue).toBe(3)
    await clickButton(harvest)
    await clickButton(button('1 号灵田，选择种子'))
    await expect(first).toHaveAccessibleName('霜月草播种方案')
    await clickButton(first.getByRole('button', { name: '播种' }))
    await expect(tips).toContainText('霜月草 2 株（田中预计')
    await accelerateUntilVisible(page, harvest)
    await clickButton(harvest)
    await expect(tips).toContainText('材料已备齐')
    const before = await game()
    await clickButton(button('查看委托'))
    await clickButton(button('举办花会'))
    await clickButton(button('确认举办'))
    expect(await game()).toMatchObject({
      storyFairs: ['lantern'], letterDew: 8, inventory: { xiaoguang: 0, shuangyue: before.inventory.shuangyue - 2 },
      resources: { stones: before.resources.stones - 1200 },
    })
  })

  test('山中花会先看田间备料，收齐即读尾声，满露重办只记重逢', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 691, realm: 9, cultivation: 3300, milestoneShown: true, gongfa: 5, letterDew: 8 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.storyReplies = [...g.storyArts, ...g.storyArts]
      g.storyFairs = ['post', 'bell', 'ink', 'envelope', 'echo', 'ferry', 'wing', 'trail', 'dawn']
      g.resources.stones = 3800
      Object.assign(g.inventory, { qingling: 15, xiaoguang: 4, shuangyue: 4 })
      g.seeds.chilong = 2
      Object.assign(g.fields[0], { herb: 'tianxi', status: 'growing', dry: 0, halved: false, progress: 3, curYield: 3 })
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const game = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(button('继续修行'))
      await clickButton(button('藏经阁场景'))
    }
    await resume()
    const select = page.getByRole('combobox', { name: '花会主题' })
    await select.selectOption({ label: '天息草、赤龙果 · 重办 缺 4 株' })
    await expect(page.getByRole('heading', { name: '银河早班船' })).toBeVisible()
    await expect(page.getByText(/田中预计 4 株，首批还需 2 天/)).toBeVisible()
    await expect(page.getByText(/有种子 2 粒待播/)).toBeVisible()
    expect((await game()).commissions).toMatchObject({ active: null, acceptedThisMonth: false })
    await select.selectOption({ label: '宵光花、霜月草 · 已备齐' })
    await expect(page.getByRole('heading', { name: '银河早班船' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '一河灯火' })).toBeVisible()
    await expect(page.getByText(/给种花人的请帖/)).toHaveCount(0)
    await clickButton(button('筹办花会'))
    await expect(page.getByText(/不会被灵雀或散修取走/)).toBeInViewport()
    // 跨月交付，留出本月的再办机会。
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.day += 30
      data.game.commissions.acceptedThisMonth = false
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await resume()
    await clickButton(button('举办花会'))
    await clickButton(button('确认举办'))
    const ending = page.getByRole('heading', { name: '尾声 · 给种花人的请帖', exact: true })
    await expect(ending).toBeInViewport()
    const first = await game()
    expect(first.storyFairs).toHaveLength(10)
    expect(first.resources.stones).toBe(1600)
    await select.selectOption({ label: '宵光花、霜月草 · 重办 已备齐' })
    await clickButton(button('筹办花会'))
    await expect(ending).toHaveCount(0)
    await page.setViewportSize({ width: 568, height: 320 })
    await clickButton(button('举办花会'))
    const confirm = page.getByRole('alertdialog', { name: '举办「一河灯火」' })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await expect(confirm).toContainText('灵露已满')
    await expect(confirm).toContainText('重办不增加小记')
    await expect(page.getByText(/岸在咱们手里呢/)).toHaveCount(0)
    await clickButton(button('确认举办'))
    await expect(page.getByRole('heading', { name: '故人重逢 · 一河灯火', exact: true })).toBeInViewport()
    await expect(ending).toHaveCount(0)
    const replay = await game()
    expect(replay).toMatchObject({ storyFairs: first.storyFairs, resources: { stones: 0 }, letterDew: 8 })
    expect(replay.log[0].text).toContain('岸在咱们手里呢')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('洞府场景'))
    await clickButton(button('图鉴页'))
    await clickButton(button('花会小记 10/10'))
    await expect(ending).toBeInViewport()
    const archive = page.getByRole('region', { name: '花会小记' })
    const pages = archive.getByRole('article')
    await expect(pages).toHaveCount(10)
    await expect(pages.first().getByRole('heading', { name: '一河灯火' })).toBeVisible()
    // 多张小记同时挂载时，不能让背景渐变误用另一张的颜色。
    const gradients = await pages.locator('svg[aria-hidden="true"] linearGradient').evaluateAll(nodes => nodes.map(g => g.id))
    expect(gradients.length).toBeGreaterThanOrEqual(10)
    expect(new Set(gradients).size).toBe(gradients.length)
    await expect(archive.getByRole('article').first()).toContainText('你牵着，咱们一起送它')
    await expect(archive).not.toContainText('岸在咱们手里呢')
  })

  test('普通委托月末先收再交，定额够缴后不再确认，奖励和月末缴纳都只结算一次', async ({ page }) => {
    const { button, saved } = await prepareLanternFair(page)
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g.inventory, { qingling: 16, shuangyue: 0 })
      g.commissions.active = { id: 'm56-qingling', herb: 'qingling', count: 2, reward: { kind: 'stones', amount: 8 } }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('藏经阁场景'))
    const before = await saved()
    await clickButton(button('交付'))
    await expect(page.getByRole('alertdialog', { name: '交付确认' })).toContainText('还差 1 当量。现在可收 1 号田')
    await clickButton(button('取消'))
    expect(await saved()).toEqual(before)
    await clickButton(button('灵田场景'))
    await clickButton(button('收获 · 1 行动力').first())
    await clickButton(button('藏经阁场景'))
    const ready = await saved()
    await clickButton(button('交付'))
    await expect(page.getByRole('status').filter({ hasText: '交付成功' })).toBeFocused()
    expect(await saved()).toMatchObject({
      ap: ready.ap, inventory: { qingling: 14, ninglu: ready.inventory.ninglu },
      resources: { stones: ready.resources.stones + 8 }, commissions: { active: null },
    })
    await clickButton(button('灵田场景'))
    await clickButton(button('准备好了，结算定额'))
    await clickButton(button(/自动预填/))
    await clickButton(button('确认缴纳'))
    expect((await saved()).month.ledger.at(-1)).toMatchObject({ month: 57, paid: true })
  })

  test('跨月回访取消放弃与交付不扣款，灵气溢出和定额缺口合并提醒，完成后可再接', async ({ page }) => {
    const { button, saved } = await prepareLanternFair(page, true)
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g.resources, { stones: 319, insight: 8, qi: 9 })
      Object.assign(g.inventory, { qingling: 10, xiaoguang: 1, shuangyue: 0, xuanshen: 1 })
      g.letterDew = 4
      g.commissions.active = {
        id: 'letter-52-night-2', herb: 'xiaoguang', count: 1, extra: { herb: 'xuanshen', count: 1 },
        reward: { kind: 'qi', art: 'night', month: 52, amount: 4 },
      }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(button('继续修行'))
    await clickButton(button('藏经阁场景'))
    const before = await saved()
    await clickButton(button('放弃委托'))
    const abandon = page.getByRole('alertdialog', { name: '放弃委托' })
    await expect(abandon).toHaveAccessibleDescription(/放弃会用掉本月名额/)
    await clickButton(button('取消'))
    await expect(button('放弃委托')).toBeFocused()
    await clickButton(button('交付'))
    const confirm = page.getByRole('alertdialog', { name: '交付确认' })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await expect(confirm).toContainText('灵气溢出 4 点')
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(confirm.getByRole('heading')).toBeInViewport({ ratio: 1 })
    await expect(button('仍要交付')).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 320, height: 640 })
    await expect(confirm).toContainText('送达后余 119 灵石、0 心得')
    await expect(confirm).toContainText('今天结算，定额还差 5 当量。现在可收 1 号田的凝露花补足')
    await page.keyboard.press('Escape')
    await expect(button('交付')).toBeFocused()
    expect(await saved()).toEqual(before)
    await clickButton(button('交付'))
    await clickButton(button('仍要交付'))
    const receipt = page.getByRole('status').filter({ hasText: '山脚学塾 · 回访完成' })
    await expect(receipt).toBeFocused()
    await expect(receipt).toBeInViewport()
    await expect(receipt).toContainText('不新增回信')
    await expect(receipt).toContainText('交付后定额 10/15 当量 · 本月可再接一份')
    expect(await saved()).toMatchObject({
      storyReplies: before.storyReplies, letterDew: 4, ap: before.ap, resources: { stones: 119, insight: 0, qi: 9 },
      inventory: { xiaoguang: 0, xuanshen: 0, qingling: 10 }, commissions: { active: null, acceptedThisMonth: false },
    })
    await clickButton(button('筹办花会'))
    await expect(receipt).toHaveCount(0)
    expect((await saved()).commissions.acceptedThisMonth).toBe(true)
  })

  test('山中来信从旧档接取，补买保留送达费用，重读回信后用灵露播种', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.version = 19
      const g = data.game
      delete g.storyReplies
      delete g.letterDew
      Object.assign(g, { day: 31, rngState: 1, realm: 9, cultivation: 3324, milestoneShown: true, gongfa: 5 })
      g.tribulation.status = 'done'
      g.storyArts = ['night', 'moon', 'crane', 'seasons', 'river']
      g.resources = { stones: 319, insight: 0, contribution: 95, qi: 9 }
      Object.assign(g.inventory, { qingling: 18, xiaoguang: 1, xuanshen: 1 })
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const game = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(button('继续修行'))
    }
    await resume()
    await clickButton(button('查看来信'))
    await expect(page.getByRole('heading', { name: '山脚学塾 · 初信', exact: true })).toBeVisible()
    await expect(page.getByText(/昨夜教孩子们写/)).toHaveCount(0)
    await clickButton(button('接信'))
    const buy = button('补买残卷 · 120 灵石换 30 心得')
    await expect(button('交付')).toBeDisabled()
    await expect(buy).toBeDisabled()
    await expect(page.getByText(/补买并送达还差 1 灵石/)).toBeVisible()
    await expect(page.getByRole('region', { name: '藏经阁场景' })).toContainText('按现价卖青灵草 1 株可得 4 灵石')
    // 同一份预算在坊市允许玩家主动动用。取消无消耗，补卷筹款只需一株，不能卖掉随信寄出的玄参。
    const before = await game()
    await clickButton(button('坊市场景'))
    const market = page.getByRole('region', { name: '坊市场景' })
    const confirm = page.getByRole('alertdialog', { name: '确认购买' })
    await expect(market).toContainText('补买并送达还差 1 灵石')
    const scroll = market.getByRole('group', { name: '功法残卷' }).getByRole('button', { name: '购买' })
    await clickButton(scroll)
    await expect(confirm).toContainText('余 199 灵石。回信还差 1 灵石')
    await clickButton(button('取消'))
    await clickButton(button('出售'))
    await clickButton(market.getByRole('group', { name: '出售玄参' }).getByRole('button', { name: '出售 ×1' }))
    await expect(page.getByRole('alertdialog')).toContainText('将用掉委托材料 玄参 1 株')
    await clickButton(button('取消'))
    await clickButton(button('青灵草数量设为最大'))
    await clickButton(button('青灵草数量设为筹款所需 1 株'))
    expect(await game()).toEqual(before)
    await expect(market.getByRole('group', { name: '出售青灵草', exact: true })).toContainText('补卷筹款 · 售后费用已足')
    await clickButton(market.getByRole('group', { name: '出售青灵草', exact: true }).getByRole('button', { name: '出售 ×1' }))
    await expect(market).toContainText('可补买残卷并留足送达费')
    expect(await game()).toMatchObject({ resources: { stones: 323 }, inventory: { qingling: 17, xuanshen: 1, xiaoguang: 1 } })
    await clickButton(market.getByRole('group', { name: '坊市交易类型' }).getByRole('button', { name: '购买' }))
    await expect(market).toContainText('购后余 203 灵石，够付送达费')
    // 带着原单进入下月，刚好能付残卷和送达费用。
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.day = 61
      data.game.commissions.acceptedThisMonth = false
      data.game.resources.stones = 320
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await resume()
    await clickButton(button('查看委托'))
    await clickButton(buy)
    expect(await game()).toMatchObject({ storyReplies: [], resources: { stones: 200, insight: 30 } })
    await expect(buy).toHaveCount(0)
    await clickButton(button('交付'))
    const receipt = page.getByRole('status').filter({ has: page.getByText('山脚学塾回信', { exact: true }) })
    await expect(receipt).toBeInViewport()
    await expect(receipt).toContainText('昨夜教孩子们写')
    await expect(receipt).toContainText('灵露 +4')
    await expect(receipt).toContainText('送达后余 0 灵石、22 心得')
    expect(await game()).toMatchObject({ storyReplies: ['night'], letterDew: 4, resources: { stones: 0, insight: 22 } })
    await resume()
    await clickButton(button('洞府场景'))
    await clickButton(button('图鉴页'))
    await clickButton(button('读回信 1/10'))
    const latest = page.getByRole('region', { name: '山中回信' }).getByRole('article').first()
    await expect(latest).toBeInViewport()
    await expect(latest.getByRole('heading', { name: '山脚学塾 · 第 1 封回信' })).toBeVisible()
    await expect(latest).toContainText('昨夜教孩子们写')
    await expect(page.getByText(/两个孩子都到家了/)).toHaveCount(0)
    await clickButton(button('灵田场景'))
    await clickButton(button('1 号灵田，选择种子'))
    const row = page.getByRole('group', { name: '青灵草播种方案' })
    await expect(row).toContainText('已计入灵露催长 3 天 · 余 1 滴')
    await clickButton(row.getByRole('button', { name: '播种' }))
    const after = await game()
    expect(after.fields[0]).toMatchObject({ herb: 'qingling', status: 'growing', progress: 3 })
    expect(after.letterDew).toBe(1)
  })

  test('手机旧档可任选参悟，重载后吐纳、加速和委托返种均兑现', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.version = 18
      const g = data.game
      delete g.storyArts
      Object.assign(g, { day: 31, rngState: 1, realm: 9, cultivation: 2960, milestoneShown: true, gongfa: 5 })
      g.tribulation.status = 'done'
      g.resources = { stones: 3000, insight: 150, contribution: 90, qi: 0 }
      g.commissions.active = { id: 'm2-test', herb: 'ninglu', count: 2, reward: { kind: 'stones', amount: 18 } }
      g.commissions.acceptedThisMonth = true
      g.inventory.ninglu = 2
      g.seeds.ninglu = 0
      for (const id of Object.keys(g.codex)) Object.assign(g.codex[id], { unlocked: true, harvested: 20, mutants: 1 })
      g.codex.tianxi.mutants = 0
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(page.getByRole('button', { name: '继续修行' }))
    }
    await resume()
    const button = (name: string | RegExp) => page.getByRole('button', { name })
    await clickButton(button('藏经阁场景'))
    const library = page.locator('section[aria-label="藏经阁场景"]')
    await expect(button('功法页')).toContainText('可参悟')
    await clickButton(button('功法页'))
    await expect(library.getByText('还缺天息草')).toBeVisible()
    await expect(button('参悟《窗前四季》')).toHaveCount(0)
    await clickButton(button('参悟《鹤信》'))
    await clickButton(button('参悟《借月》'))
    await clickButton(button('参悟《夜读》'))
    await expect(library.getByText('已参悟 3/5 篇')).toBeVisible()
    await expect(button('参悟《银河渡》')).toBeDisabled()
    await expect(library.getByText(/还差 1000 灵石、50 心得、30 贡献/)).toBeVisible()
    await expect(button('功法页')).not.toContainText('可参悟')
    expect(await readSave(page)).toMatchObject({ cultivation: 3200, resources: { qi: 0, insight: 0, stones: 0, contribution: 0 } })
    await resume()
    await clickButton(button(/吐纳.*灵气 \+1/))
    await clickButton(button('加速时光'))
    const dialog = page.getByRole('dialog', { name: '加速时光' })
    await expect(dialog.getByText(/本次聚灵 \+2/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '加速 3 天' }))
    await resolveChoiceIfPending(page)
    expect((await readSave(page)).resources.qi).toBe(3)
    await clickButton(button('藏经阁场景'))
    await clickButton(button('委托页'))
    await expect(library.getByText(/鹤信另赠凝露花种子 ×1/)).toBeVisible()
    await clickButton(library.getByRole('button', { name: '交付', exact: true }))
    await expect(library.getByText(/交付成功.*鹤信另赠凝露花种子 ×1/)).toBeVisible()
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.seeds.ninglu, SAVE_KEY)).toBe(1)
    await clickButton(button('洞府场景'))
    await clickButton(button('图鉴页'))
    await expect(page.getByText(/已参悟 · 每日吐纳多得 1 灵气/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })

  test('白鹿养地后按提示换种，重载和跨季仍可培育首株异变', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const g = data.game
      Object.assign(g, { day: 31, rngState: 1, realm: 9, cultivation: 1342, milestoneShown: true, gongfa: 3 })
      g.tribulation.status = 'done'
      g.resources.qi = 6
      g.encounter.beastPath = 'home'
      g.encounter.pendingChoice = 'youngBeast'
      g.fields[0].lastCrop = 'ninglu'
      for (const id of ['qingling', 'ninglu', 'xuelu', 'shuangyue', 'chilong', 'xiaoguang', 'tianxi']) {
        Object.assign(g.codex[id], { unlocked: true, harvested: 8 })
      }
      for (const id of ['tianxi', 'tianxin', 'bisui']) Object.assign(g.codex[id], { unlocked: true, harvested: 8, mutants: 1 })
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(page.getByRole('button', { name: '继续修行' }))
    }
    await resume()
    const deer = page.getByRole('alertdialog', { name: '机缘待决 · 白鹿归来' })
    await clickButton(deer.getByRole('button', { name: /铺上腐叶土.*1 号空田/ }))
    await expect(page.getByText(/1 号肥沃田种下青灵草.*可读《窗前四季》/)).toBeVisible()
    await clickButton(page.getByRole('button', { name: '1 号灵田，选择种子' }))
    const dialog = page.getByRole('dialog', { name: '1 号田 · 播种' })
    const qingling = dialog.getByRole('group', { name: '青灵草播种方案' })
    await expect(qingling.getByText('应季换种 · 必出变异')).toBeVisible()
    await expect(qingling.getByText('预计 10 株 · 净收 35 灵石')).toBeVisible()
    await expect(dialog.getByRole('group', { name: '天息草播种方案' }).getByText(/必出变异/)).toHaveCount(0)
    await expect(dialog.getByText('连作耗地 · 收后常沃')).toBeVisible()
    await clickButton(qingling.getByRole('button', { name: '播种' }))
    await resume()
    await expect(page.getByText('收获必出变异', { exact: true })).toBeVisible()
    await expect(page.getByText(/生长 0\/4 天 · 预计产量 10 株/)).toBeVisible()
    // 跨季保留田块，模拟再次遭逢白鹿，以泉水完成这次催熟。
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.day = 61
      data.game.fields[0].progress = 2
      data.game.encounter.pendingChoice = 'youngBeast'
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await resume()
    const brook = page.getByRole('alertdialog', { name: '机缘待决 · 白鹿踏溪' })
    await clickButton(brook.getByRole('button', { name: /引清泉入田/ }))
    await expect(page.getByText('预计产量 10 株', { exact: true })).toBeVisible()
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }))
    await clickButton(page.getByRole('button', { name: '洞府场景' }))
    const cave = page.locator('section[aria-label="洞府场景"]')
    await clickButton(cave.getByRole('button', { name: '图鉴页' }))
    await expect(cave.getByText('听风青', { exact: true })).toBeVisible()
    await expect(cave.getByText(/适播 生发季 · 4 天 · 现价 4 灵石/)).toBeVisible()
    await clickButton(cave.getByRole('button', { name: '查看故事 1/5' }))
    await expect(cave.getByText(/雨笛竹。一曲未尽/)).toBeInViewport()
    await expect(cave.getByText(/云海里的白鹤/)).toHaveCount(0)
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.inventory.qingling, SAVE_KEY)).toBeGreaterThanOrEqual(10)
  })

  test('手机续档记住小鹿的谢礼，今日功课能突破筑基中期并缩短丹期', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await startNewGame(page, 'skip')
    const visit = async (day: number) => {
      await page.evaluate(({ key, day }) => {
        const data = JSON.parse(localStorage.getItem(key)!)
        const game = data.game
        if (day === 1) {
          game.realm = 9
          game.tribulation.status = 'done'
          game.cultivation = 870
          game.milestoneShown = true
        }
        game.day = day
        game.encounter.pendingChoice = 'youngBeast'
        localStorage.setItem(key, JSON.stringify(data))
      }, { key: SAVE_KEY, day })
      await page.reload()
      await clickButton(page.getByRole('button', { name: '继续修行' }))
    }
    await visit(1)
    const first = page.getByRole('alertdialog', { name: '机缘待决 · 救助幼兽' })
    await clickButton(first.getByRole('button', { name: /B · 解开荆棘/ }))
    await expect(first).toBeHidden()
    await visit(8)
    const next = page.getByRole('alertdialog', { name: '机缘待决 · 铜铃引路' })
    await expect(next.getByText(/上回留下灵石/)).toBeVisible()
    await clickButton(next.getByRole('button', { name: /A · 进竹林寻种/ }))
    await expect(page.getByText('筑基初期', { exact: true })).toBeVisible()
    await finishDailyQuiz(page, 'fullScore')
    const flash = page.getByRole('status', { name: '突破筑基中期' })
    await expect(flash.getByText('开炉少炼 1 天')).toBeVisible()
    await expect(flash.getByText(/解锁灵植/)).toHaveCount(0)
    await flash.click()
    await expect(page.getByRole('banner').getByText('筑基中期', { exact: true })).toBeVisible()
    await expect(page.getByText(/修为 900\/1800/)).toBeVisible()
    await clickButton(page.getByRole('button', { name: '洞府场景' }))
    const cave = page.locator('section[aria-label="洞府场景"]')
    await clickButton(cave.getByRole('button', { name: '炼丹坊页' }))
    await expect(cave.getByText(/2 天（已减 1 天） → 修为 \+10/)).toBeVisible()
  })

  test('筑基后完成五种杂交可按异株提示去坊市补种，未清定额优先', async ({ page }) => {
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const game = data.game
      game.realm = 9
      game.tribulation.status = 'done'
      game.milestoneShown = true // 已在筑基后经营多月，成绩单已看过
      game.cultivation = 600
      game.day = 21
      for (const id of Object.keys(game.codex)) {
        game.codex[id] = { unlocked: true, harvested: 12, mutants: 1 }
      }
      game.codex.ziyun = { unlocked: true, harvested: 29, mutants: 0 }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const tasks = page.getByLabel('当前要事')
    await expect(tasks.getByText(/距月末 9 天，定额还差 15 当量/)).toBeVisible()
    await expect(tasks.getByText(/异株已收集/)).toHaveCount(0)
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.inventory.qingling = 15
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await expect(tasks.getByText(/异株已收集 19\/20。紫云芝再收至多 1 株/)).toBeVisible()
    await clickButton(tasks.getByRole('button', { name: '前往坊市' }))
    await expect(page.locator('section[aria-label="坊市场景"]')).toBeVisible()
  })

  test('手机灵田异变可作用于成熟田，搁下重载后兑现，图鉴保留异株小记', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      Object.assign(data.game.fields[0], { status: 'mature', herb: 'qingling', progress: 5, curYield: 5, dry: 0, halved: false })
      data.game.encounter.pendingChoice = 'fieldMutation'
      data.game.codex.ninglu = { unlocked: true, harvested: 24, mutants: 0 }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    const resume = async () => {
      await page.reload()
      await clickButton(page.getByRole('button', { name: '继续修行' }))
    }
    await resume()
    const card = page.getByRole('alertdialog', { name: '机缘待决 · 灵田异变' })
    const mutate = card.getByRole('button', { name: /1 号田 · 青灵草，本次收获必出变异/ })
    await expect(mutate).toBeVisible()
    await page.setViewportSize({ width: 568, height: 320 })
    await clickButton(card.getByRole('button', { name: '暂且搁下' }))
    await expect(card).toBeHidden()
    await resume()
    await clickButton(mutate)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByText('收获必出变异', { exact: true })).toBeVisible()
    await clickButton(page.getByRole('button', { name: '收获 · 1 行动力' }))
    await resume()
    await expect(card).toBeHidden()
    await clickButton(page.getByRole('button', { name: '洞府场景' }))
    const cave = page.locator('section[aria-label="洞府场景"]')
    await clickButton(cave.getByRole('button', { name: '图鉴页' }))
    await expect(cave.getByText('听风青')).toBeVisible()
    await expect(cave.getByText(/山谷无风时/)).toBeVisible()
    await expect(cave.getByText('首株变异 · 最多再收 6 株')).toBeVisible()
    await expect(cave.getByText('倒悬珠')).toHaveCount(0)
  })

  test('入定挂起抉择：出关弹二选一卡，选择结算、搁下持久（DES-LINGZHIJI-ECHOICE-001）', async ({ page }) => {
    await startNewGame(page, 'skip')
    // 存档注入挂起机缘（特殊档 buriedCache：入定 4% 概率不可控，直接改档可控验证出关弹卡前置）
    const stonesBefore = await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.encounter.pendingChoice = 'buriedCache'
      localStorage.setItem(key, JSON.stringify(data))
      return data.game.resources.stones
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))

    // day 相自动弹卡（z-60 模态）：奇遇名 + 伏笔 + A/B 两选项
    const card = page.getByRole('alertdialog', { name: '机缘待决 · 掘得遗藏' })
    await expect(card).toBeVisible()
    await expect(card.getByText('整理田埯时挖到一角残破图卷')).toBeVisible()
    await expect(card.getByRole('button', { name: /A · 独占遗藏/ })).toBeVisible()
    await expect(card.getByRole('button', { name: /B · 上缴宗门/ })).toBeVisible()

    // 选 A：灵石 +30 即时入账，卡关，挂起清空
    await clickButton(card.getByRole('button', { name: /A · 独占遗藏/ }))
    await expect(card).toBeHidden()
    const chosen = await page.evaluate((key) => {
      const game = JSON.parse(localStorage.getItem(key)!).game
      return { stones: game.resources.stones, pending: game.encounter.pendingChoice, logTop: game.log[0].title }
    }, SAVE_KEY)
    expect(chosen.stones).toBe(stonesBefore + 30)
    expect(chosen.pending).toBeNull()
    expect(chosen.logTop).toBe('机缘了结 · 独占遗藏')

    // 搁下持久：换一个挂起 → 搁下 → 刷新重进仍弹（不腐烂）
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.encounter.pendingChoice = 'hermitSeeds'
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    const card2 = page.getByRole('alertdialog', { name: '机缘待决 · 神秘修士赠种' })
    await expect(card2).toBeVisible()
    await clickButton(card2.getByRole('button', { name: '暂且搁下' }))
    await expect(card2).toBeHidden()
    const kept = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).game.encounter.pendingChoice, SAVE_KEY)
    expect(kept).toBe('hermitSeeds')
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await expect(page.getByRole('alertdialog', { name: '机缘待决 · 神秘修士赠种' })).toBeVisible()
  })

  test('拼写题回车提交：反馈停留、进度不前进（T88 回车连带触发回归）', async ({ page }) => {
    await startNewGame(page, 'skip')
    // 直接注入进行中的拼写测验（spell 题型 10 场后才解锁，注入保证确定性；存档校验按 spell 口径放行 opts 空数组）
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const words = ['harvest', 'moon', 'stone', 'river', 'cloud', 'field', 'seed', 'root', 'leaf', 'dawn']
      data.game.quizDaily.session = {
        mode: 'lesson',
        lib: 'cet4',
        questions: words.map((w) => ({ word: w, meaning: `n. ${w}`, from: 'review', opts: [], kind: 'spell' })),
        idx: 0,
        answers: Array(10).fill(null),
        phase: 'testing',
        hints: Array(10).fill(null),
      }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    const dialog = page.getByRole('dialog', { name: '任务堂' })
    await expect(dialog.getByText('灵种拼写')).toBeVisible()

    // 进题焦点落拼写输入框（T89 补挂输入框 ref；此前注释声称落输入框但 ref 未挂上）
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('拼写英文单词')

    // 故意拼错并回车提交：反馈与「下一题」必须停留、进度不前进（修复前同一次回车会点掉「下一题」直接跳题）
    const spelling = dialog.getByLabel('拼写英文单词')
    await expect(spelling).toHaveAttribute('spellcheck', 'false')
    await spelling.fill('xxxx')
    for (const event of [{ key: 'Enter', isComposing: true }, { key: 'Enter', keyCode: 229 }, { key: 'Escape', isComposing: true }]) {
      await spelling.dispatchEvent('keydown', event)
    }
    await page.waitForTimeout(80)
    await expect(spelling).toBeFocused()
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.quizDaily.session.answers[0], SAVE_KEY)).toBeNull()
    await page.keyboard.down('Enter')
    await expect(dialog.getByRole('button', { name: '下一题' })).toBeFocused()
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect(dialog.getByRole('status')).toContainText('你的拼写 xxxx · 第 1 个字符应为 h')
    await expect(dialog.getByText('harvest', { exact: true })).toHaveCount(1)
    await expect(dialog.getByText(/✗ 正确答案/)).toBeVisible()
    await expect(dialog.getByText('1/10', { exact: true })).toBeVisible()
    await page.waitForTimeout(400)
    await expect(dialog.getByText(/✗ 正确答案/)).toBeVisible()
    await expect(dialog.getByText('1/10', { exact: true })).toBeVisible()
  })

  test('答后对照只使用当前词库的明确释义，拼写标明末尾缺漏和多余字符', async ({ page }) => {
    await startNewGame(page, 'skip')
    await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key)!)
      const opts = ['n. 月球，月亮；卫星', 'n. 机场，航空港，航空站', 'n. 飞机', 'n. 种(子)，籽，萌芽']
      const questions = [
        { word: 'moon', meaning: opts[0], opts, kind: 'w2c' },
        { word: 'seed', meaning: opts[3], opts, kind: 'w2c' },
        { word: 'harvest', meaning: 'n. 收成', opts: ['airport', 'angle', 'animal', 'harvest'], kind: 'c2w' },
        ...['animal', 'angle', 'cloud', 'field', 'tree', 'root', 'leaf'].map(word => ({ word, meaning: '复习', opts: [], kind: 'spell' })),
      ].map(q => ({ ...q, from: 'review' }))
      data.game.quizDaily.session = { mode: 'lesson', lib: 'cet4', questions, idx: 0, answers: Array(10).fill(null), phase: 'testing', hints: Array(10).fill(null) }
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    const dialog = page.getByRole('dialog', { name: '任务堂' })
    const feedback = dialog.getByRole('status')
    const choose = (name: string) => clickButton(dialog.getByRole('button', { name, exact: true }))
    await expect(feedback).toHaveCount(0)
    await choose('n. 机场，航空港，航空站')
    await expect(feedback).toContainText('你选的释义对应 airport')
    await choose('下一题')
    await choose('n. 飞机')
    await expect(feedback).toContainText('正确答案')
    await expect(feedback).not.toContainText('你选的释义对应')
    await choose('下一题')
    await choose('airport')
    await expect(feedback).toContainText('你选了 airport · n. 机场')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const [answer, detail] of [
      ['anim', '末尾还缺 al'], ['angles', '末尾多了 s'], ['clUd', '第 3 位漏写了 o'],
      ['feild', '第 2、3 位顺序颠倒，应为 ie'], ['trxee', '第 3 位多写了 x'],
      ['rot', '第 3 位漏写了 o'], ['lef', '第 3 位漏写了 a'],
    ]) {
      await choose('下一题')
      await dialog.getByLabel('拼写英文单词').fill(answer)
      await choose('确认拼写')
      await expect(feedback).toContainText(detail)
      await expect(feedback).toBeInViewport({ ratio: 1 })
    }
    await choose('查看结果')
    await expect(dialog.getByText('未达合格线', { exact: false })).toBeInViewport({ ratio: 1 })
    await expect.poll(() => dialog.evaluate(el => el.scrollTop)).toBe(0)
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: '确认结果，领取奖励' })).toBeFocused()
  })

  test('答题提示：四题型排除/首字母 → 用尽灰显 → 刷新恢复 → 跨现实日重置（DES-LINGZHIJI-QUIZ-HINT-001，T89）', async ({ page }) => {
    await startNewGame(page, 'skip')
    // 注入四题型混合测验（spell / c2w / listen 正常游玩数场后才解锁，注入保证确定性）：
    // 每日 3 次依次用在拼写 → 释义 → 反选，第 4 题（听音）验证用尽态；跨日后在同一题补验听音排除
    const questions = [
      { word: 'moon', meaning: 'n. 月亮', from: 'review', opts: [], kind: 'spell' },
      { word: 'abandon', meaning: 'v. 放弃', from: 'review', opts: ['v. 放弃', 'n. 机场', 'n. 角度', 'n. 动物'], kind: 'w2c' },
      { word: 'harvest', meaning: 'n. 收成', from: 'review', opts: ['harvest', 'airport', 'angle', 'animal'], kind: 'c2w' },
      { word: 'river', meaning: 'n. 河流', from: 'review', opts: ['river', 'cloud', 'field', 'seed'], kind: 'listen' },
      ...['stone', 'cloud', 'field', 'seed', 'root', 'leaf'].map((w) => ({ word: w, meaning: `n. ${w}`, from: 'review', opts: [`n. ${w}`, 'n. 甲', 'n. 乙', 'n. 丙'], kind: 'w2c' })),
    ]
    await page.evaluate(({ key, questions }) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.quizDaily.session = { mode: 'lesson', lib: 'cet4', questions, idx: 0, answers: Array(10).fill(null), phase: 'testing', hints: Array(10).fill(null) }
      localStorage.setItem(key, JSON.stringify(data))
    }, { key: SAVE_KEY, questions })
    const openQuiz = async () => {
      await page.reload()
      await clickButton(page.getByRole('button', { name: '继续修行' }))
      await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    }
    const dialog = page.getByRole('dialog', { name: '任务堂' })
    // 被排除选项的无障碍名带「提示已排除」后缀，提示按钮按自身三种文案定位
    const hintBtn = dialog.getByRole('button', { name: /^(💡 提示|已用提示|今日提示已用完)/ })
    const excluded = dialog.locator('.grid button:disabled')
    const hintState = () => page.evaluate((key) => {
      const q = JSON.parse(localStorage.getItem(key)!).game.quizDaily
      return { used: q.hintsUsedToday, hints: q.session.hints, idx: q.session.idx }
    }, SAVE_KEY)
    await openQuiz()

    // 1) 拼写题用提示：只显露首字母、不代填输入框，焦点留在输入框
    await expect(hintBtn).toHaveText('💡 提示（剩 3）')
    await clickButton(hintBtn)
    await expect(dialog.getByText('首字母：m')).toBeVisible()
    await expect(dialog.getByLabel('拼写英文单词')).toHaveValue('')
    await expect(hintBtn).toHaveText('已用提示')
    await expect(hintBtn).toBeDisabled()
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('拼写英文单词')
    // 拼写题已用标记存 ''（首字母不入档，由题面现算）
    const afterSpell = await hintState()
    expect(afterSpell.used).toBe(1)
    expect(afterSpell.hints.slice(0, 4)).toEqual(['', null, null, null])

    // 刷新恢复：首字母标记与已用次数原样（测验中途关页再进）
    await openQuiz()
    await expect(dialog.getByText('首字母：m')).toBeVisible()
    await expect(hintBtn).toHaveText('已用提示')
    expect((await hintState()).used).toBe(1)
    await dialog.getByLabel('拼写英文单词').fill('moon')
    await clickButton(dialog.getByRole('button', { name: '确认拼写' }))
    await expect(dialog.getByText(/✓ 正确/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '下一题' }))

    // 2) 释义题用提示：恰好排除一个错误释义（灰显划线不可点），正确项始终可选；焦点交还首个可选项
    await expect(hintBtn).toHaveText('💡 提示（剩 2）')
    await clickButton(hintBtn)
    await expect(excluded).toHaveCount(1)
    const excludedMeaning = (await excluded.innerText()).trim()
    expect(['n. 机场', 'n. 角度', 'n. 动物']).toContain(excludedMeaning)
    expect(await excluded.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('line-through')
    await expect(dialog.getByRole('button', { name: 'v. 放弃', exact: true })).toBeEnabled()
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent?.trim())).toBe((await dialog.locator('.grid button:not([disabled])').first().innerText()).trim())
    expect((await hintState()).hints[1]).toBe(excludedMeaning)

    // 刷新恢复：排除的是同一项，次数不重置
    await openQuiz()
    await expect(excluded).toHaveText(excludedMeaning)
    expect((await hintState()).used).toBe(2)
    await clickButton(dialog.getByRole('button', { name: 'v. 放弃', exact: true }))
    await expect(dialog.getByText(/✓ 正确/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '下一题' }))

    // 3) 反选题用提示：排除一个错误单词
    await expect(hintBtn).toHaveText('💡 提示（剩 1）')
    await clickButton(hintBtn)
    const excludedWord = (await excluded.innerText()).trim()
    expect(['airport', 'angle', 'animal']).toContain(excludedWord)
    await clickButton(dialog.getByRole('button', { name: 'harvest', exact: true }))
    await expect(dialog.getByText(/✓ 正确/)).toBeVisible()
    await clickButton(dialog.getByRole('button', { name: '下一题' }))

    // 4) 用尽态：不弹窗，按钮灰显「今日提示已用完」，四个选项都可选
    await expect(dialog.getByText('听音辨词')).toBeVisible()
    await expect(hintBtn).toHaveText('今日提示已用完')
    await expect(hintBtn).toBeDisabled()
    await expect(dialog.locator('.grid button:disabled')).toHaveCount(0)
    expect(await hintState()).toMatchObject({ used: 3, idx: 3 })

    // 5) 跨现实日（调试面板走真实 syncRealDay）：次数恢复 3，进行中的会话保留；听音题补验排除错误单词
    await clickButton(dialog.getByRole('button', { name: '关闭任务堂' }))
    await expect(dialog).toBeHidden()
    await page.goto('/lingzhiji/?debug=1')
    await clickButton(page.getByRole('button', { name: '继续修行' }))
    await clickButton(page.getByRole('button', { name: '🐞 调试' }))
    await clickButton(page.getByRole('button', { name: '跳现实日 +1' }))
    expect((await hintState()).used).toBe(0)
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ }))
    await expect(dialog.getByText('听音辨词')).toBeVisible()
    await expect(hintBtn).toHaveText('💡 提示（剩 3）')
    await clickButton(hintBtn)
    await expect(excluded).toHaveCount(1)
    expect(['cloud', 'field', 'seed']).toContain((await excluded.innerText()).trim())
    await clickButton(dialog.getByRole('button', { name: 'river', exact: true }))
    await clickButton(dialog.getByRole('button', { name: '下一题' }))

    // 6) 次数跨场次共享：答完本场确认后开加练，从剩余次数（剩 2）继续扣
    for (let i = 0; i < 6; i++) {
      await clickButton(dialog.locator('.grid button:not([disabled])').first())
      await clickButton(dialog.getByRole('button', { name: /下一题|查看结果/ }))
    }
    await clickButton(dialog.getByRole('button', { name: '确认结果，领取奖励' }))
    await expect(dialog).toBeHidden()
    await clickButton(page.getByRole('button', { name: /任务堂 · 今日奖励已领 ✓/ }))
    await clickButton(dialog.getByRole('button', { name: '加练一场' }))
    await clickButton(dialog.getByRole('button', { name: '已看完，开始测验' }))
    await expect(hintBtn).toHaveText('💡 提示（剩 2）')
    await expect(dialog.locator('.grid button:disabled')).toHaveCount(0)
    const beforePractice = await readSave(page)
    for (let i = 0; i < 10; i++) {
      await clickButton(dialog.locator('.grid button:not([disabled])').first())
      await clickButton(dialog.getByRole('button', { name: /下一题|查看结果/ }))
    }
    await clickButton(dialog.getByRole('button', { name: '完成加练' }))
    expect((await readSave(page)).resources).toEqual(beforePractice.resources)
  })

  test('筑基渡劫走查：雷云压顶开劫 → 三错失败零损耗 → 再渡金身筑基（DES-LINGZHIJI-TRIBULATION-001，T83）', async ({ page }) => {
    await startNewGame(page, 'skip')
    // 存档注入修为圆满（pending 触发链由 vitest 覆盖，e2e 聚焦 UI 走查；沿机缘卡用例的注入模式）
    await page.evaluate((key) => {
      const data = JSON.parse(localStorage.getItem(key)!)
      data.game.realm = 8
      data.game.cultivation = 520
      data.game.tribulation.status = 'pending'
      localStorage.setItem(key, JSON.stringify(data))
    }, SAVE_KEY)
    await page.reload()
    await clickButton(page.getByRole('button', { name: '继续修行' }))

    // 顶栏雷云状态条可见且可点 → 进入全屏渡劫层：9 题 3 灯限时拼写
    const tribBtn = page.getByRole('button', { name: '⚡ 雷云压顶 · 渡劫' })
    await expect(tribBtn).toBeVisible()
    const before = await readSave(page)
    await clickButton(tribBtn)
    const trib = page.getByRole('dialog', { name: '筑基天劫' })
    await expect(trib).toBeVisible()
    await expect(trib.getByText('第 1/9 道')).toBeVisible()
    await expect(trib.getByRole('timer')).toContainText(/⏳ \d+s/)
    // 渡劫不开放答题提示（quiz-hint.md）：限时拼写是考验仪式，界面无提示入口
    await expect(trib.getByRole('button', { name: /提示/ })).toHaveCount(0)

    const field = trib.getByLabel('拼写英文单词')
    await field.fill('test')
    await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await field.dispatchEvent('keydown', { key: 'Enter', repeat: true })
    await page.waitForTimeout(80)
    await expect(field).toHaveValue('test')
    await expect(trib.getByRole('img', { name: '心灯余 3/3' })).toBeVisible()

    // 首渡连错三题：心灯尽灭 → 反馈清场后转失败屏「雷云未散」（渡劫层同一 dialog 切换内容）
    for (let i = 0; i < 3; i++) {
      const word = await page.evaluate((key) => {
        const t = JSON.parse(localStorage.getItem(key)!).game.tribulation
        return t.session.questions[t.session.idx].word
      }, SAVE_KEY)
      await page.getByLabel('拼写英文单词').fill(`${word}x`)
      await clickButton(page.getByRole('button', { name: '渡雷' }))
      await expect(trib.getByText(/✗/)).toBeVisible()
    }
    // 失败屏与渡劫层同根节点但 aria-label 随内容切换（反馈清场后由「筑基天劫」转「雷云未散」）
    const failScreen = page.getByRole('dialog', { name: '雷云未散' })
    await expect(failScreen.getByText('雷云未散')).toBeVisible()
    const failed = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).game.tribulation, SAVE_KEY)
    expect(failed).toMatchObject({ status: 'pending', session: null, attempts: 1, best: 0 })
    // 零惩罚铁律：失败无任何损耗（与开劫前逐字段一致）
    const afterFail = await readSave(page)
    expect(afterFail.resources).toEqual(before.resources)
    expect(afterFail.cultivation).toBe(before.cultivation)
    expect(afterFail.realm).toBe(8)

    // 回灵田后雷云仍在：顶栏状态条复现，可无限重试
    await clickButton(failScreen.getByRole('button', { name: '回灵田' }))
    await expect(failScreen).toBeHidden()
    await expect(tribBtn).toBeVisible()

    // 再渡金身：9 题全对 → 突破筑基金光 + 成绩单（渡劫层让位关闭）；
    // 末题改用回车提交（T88 回归）：成功结算的成绩单不能被同一次回车点掉
    await clickButton(tribBtn)
    await expect(trib).toBeVisible()
    for (let i = 0; i < 9; i++) {
      const word = await page.evaluate((key) => {
        const t = JSON.parse(localStorage.getItem(key)!).game.tribulation
        return t.session.questions[t.session.idx].word
      }, SAVE_KEY)
      const input = page.getByLabel('拼写英文单词')
      await input.fill(word)
      if (i === 8) await input.press('Enter')
      else await clickButton(page.getByRole('button', { name: '渡雷' }))
      if (i < 8) await expect(trib.getByText('✓ 劫雷击散')).toBeVisible()
    }
    const milestone = page.getByRole('dialog', { name: '突破筑基' })
    await expect(milestone).toBeVisible({ timeout: 10_000 })
    await expect(trib).toBeHidden()

    // 成绩单渡劫行：第 2 次渡劫 · 金身徽记；存档侧 status done、best 9、金身日志与杂交种子
    await expect(milestone.getByText('第 2 次渡劫 · 击散 9/9 · 心灯余 3')).toBeVisible()
    await expect(milestone.getByText('🏆 劫火金身')).toBeVisible()
    const done = await page.evaluate((key) => {
      const g = JSON.parse(localStorage.getItem(key)!).game
      return { trib: g.tribulation, realm: g.realm, hasGoldLog: g.log.some((l: { title: string }) => l.title === '劫火金身') }
    }, SAVE_KEY)
    expect(done.trib).toMatchObject({ status: 'done', session: null, attempts: 1, best: 9 })
    expect(done.realm).toBe(9)
    expect(done.hasGoldLog).toBe(true)

    // 继续修行 → 成绩单关闭回灵田
    await clickButton(milestone.getByRole('button', { name: '回到灵田' }))
    await expect(milestone).toBeHidden()
    await expect(page.getByRole('heading', { name: '我的灵田' })).toBeVisible()
    await expect(page.getByRole('region', { name: '当前要事' }).getByText(/杂交灵植已培育 0\/5。试着种下/)).toBeVisible()
  })
})
