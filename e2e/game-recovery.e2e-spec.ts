import { expect, test, type Page } from '@playwright/test'
import type { SaveData } from '../src/game/save'

const SAVE_KEY = 'lingzhiji.save.v1'

async function start(page: Page) {
  await page.goto('/lingzhiji/')
  await page.getByRole('button', { name: '以此形象开始修行' }).click()
  await page.getByRole('button', { name: '跳过指引' }).click()
}

async function resume(page: Page) {
  await page.reload()
  await page.getByRole('button', { name: '继续修行', exact: true }).click()
}

async function resumeThirstyField(page: Page, day: number) {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.clock.install({ time: new Date('2026-12-13T03:00:00Z') })
  await start(page)
  await page.evaluate(({ key, day }) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const g = save.game
    Object.assign(g, { day, ap: 0, rngState: 1 })
    Object.assign(g.resources, { qi: 0, stones: 60 })
    Object.assign(g.fields[0], { status: 'growing', herb: 'qingling', progress: 2, dry: 2, halved: false, curYield: 6 })
    localStorage.setItem(key, JSON.stringify(save))
  }, { key: SAVE_KEY, day })
  await page.clock.pauseAt(new Date('2026-12-13T03:01:00Z'))
  await resume(page)
  const actions = page.locator('#journey-actions')
  await expect(actions.getByRole('button', { name: /^浇灌/ })).toHaveAccessibleDescription(/1 号田今晚再缺水，预计少收 3 株/)
  await expect(page.locator('#journey-fields')).toContainText('今晚再缺水，预计减至 3 株')
  return actions
}

test('缺水预警与自然过日一致，读档后不重复报损', async ({ page }) => {
  const actions = await resumeThirstyField(page, 3)
  await expect(actions).toContainText('加速期间免缺水')
  await expect(page.locator('header')).toContainText('约 60 秒后自动进入下一日')
  await page.clock.runFor(60_000)
  await expect(page.locator('header')).toContainText('第 1 月 · 第 4 天')
  await expect(actions).not.toContainText('预计少收')
  await resume(page)
  const fields = page.locator('#journey-fields')
  await expect(fields).toContainText('预计产量 3 株')
  await expect(fields).toContainText('本茬不会再因缺水减产')
  const game: SaveData['game'] = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
  expect(game.fields[0]).toMatchObject({ curYield: 3, halved: true, dry: 0 })
  expect(game.log.filter(row => row.title === '缺水减产').map(row => row.text)).toEqual(['1 号田连续缺水，预计产量 6 → 3 株'])
})

test('月末无行动力仍可用润土符护田，回田和过日后产量一致', async ({ page }) => {
  const actions = await resumeThirstyField(page, 29)
  await expect(actions).toContainText('坊市润土符可护田（60 灵石）')
  await page.getByRole('button', { name: '坊市场景' }).click()
  const charm = page.getByRole('group', { name: '润土符' })
  await expect(charm).toContainText('预计少收 3 株')
  await charm.getByRole('button', { name: '购买' }).click()
  await expect(charm.getByRole('button', { name: '今日已浇灌' })).toBeDisabled()
  await expect(charm).not.toContainText('预计少收')
  await page.getByRole('button', { name: '灵田场景' }).click()
  await expect(actions).not.toContainText('预计少收')
  await actions.getByRole('button', { name: '准备好了，进入次日' }).click()
  await expect(page.locator('header')).toContainText('第 1 月 · 第 30 天')
  const game: SaveData['game'] = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
  expect(game.resources.stones).toBe(0)
  expect(game.fields[0]).toMatchObject({ curYield: 6, halved: false, dry: 0 })
})

test('同一天换档撤销旧加速、重新计时，不重播另一页的历史提示', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install({ time: new Date('2026-12-13T03:00:00Z') })
  await start(page)
  await page.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const { game } = save
    game.rngState = 1
    Object.assign(game.fields[0], { status: 'growing', herb: 'qingling', progress: 4, dry: 0, halved: false, curYield: 5 })
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await page.clock.pauseAt(new Date('2026-12-13T03:01:00Z'))
  await resume(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const preview = page.getByRole('dialog', { name: '加速时光' })
  const wait = preview.getByRole('checkbox', { name: '等到可收获' })
  const timer = page.locator('header')
  await expect(timer).toContainText('约 60 秒后自动进入下一日')
  await page.clock.runFor(56_000)
  await expect(timer).toContainText('约 4 秒后自动进入下一日')
  await button('加速时光').click()
  await wait.check()
  await expect(preview).toContainText('将推进 1 天')

  const other = await context.newPage()
  await other.goto('/lingzhiji/')
  const replace = (progress: number) => other.evaluate(({ key, progress }) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    save.game.fields[0].progress = progress
    save.game.log.unshift({ day: 1, kind: 'event', title: '另一页的事件', text: '已经发生' })
    localStorage.setItem(key, JSON.stringify(save))
  }, { key: SAVE_KEY, progress })
  await replace(2)
  await button('留在此页继续').click()
  await expect(wait).toBeChecked()
  await expect(preview).toContainText('将推进 1 天')
  await page.clock.runFor(6_000)
  await expect(timer).toContainText('剩余 4 秒')

  await replace(0)
  await expect(button('载入最新存档')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(preview).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(preview).toHaveCount(0)
  await page.clock.runFor(500)
  await expect(timer).toContainText('约 60 秒后自动进入下一日')
  await expect(page.getByRole('status').filter({ hasText: '另一页的事件' })).toHaveCount(0)
  await page.clock.runFor(5_000)
  await expect(timer).toContainText('约 55 秒后自动进入下一日')
  await button('加速时光').click()
  await expect(wait).not.toBeChecked()
  await expect(preview).toContainText('将推进 3 天')
  await expect(preview).toContainText('1 号田的青灵草还需约 2 天成熟')
  await button('加速 3 天').click()
  await expect(timer).toContainText('第 1 月 · 第 4 天')
  await expect(page.getByRole('status').filter({ hasText: '入定 3 天' })).toBeVisible()
})

test('凌晨四点跨日时，播种、顶栏和首轮指引同步任务堂奖励状态，查看提示不写档', async ({ page }) => {
  const boundary = await page.evaluate(() => new Date(2026, 11, 13, 4).getTime())
  await page.clock.setFixedTime(new Date(boundary - 30_000))
  await start(page)
  await page.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    save.game.resources.qi = 0
    save.game.quizDaily.done = true
    save.game.firstJourney.dismissed = false
    save.game.meditationDays = 2
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await resume(page)
  const stored = () => page.evaluate(key => localStorage.getItem(key), SAVE_KEY)
  const before = await stored()
  const qi = page.locator('header [title^="灵气来源"]')
  await expect(qi).toHaveAttribute('title', /今日功课奖励已领.*再累计加速 1 天/)
  await expect(page.getByText(/今日任务奖励已领，再累计加速 1 天/)).toBeVisible()
  await page.getByRole('button', { name: '1 号灵田，选择种子' }).click()
  const seed = page.getByRole('group', { name: '青灵草播种方案' })
  await expect(seed).toContainText('还缺 1 点')
  const hint = page.getByRole('dialog').getByText(/补充灵气/)
  await expect(hint).toContainText('今日功课奖励已领')
  await page.clock.setFixedTime(new Date(boundary))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(hint).toContainText('任务堂合格 +3')
  await expect(qi).toHaveAttribute('title', /任务堂合格 \+3/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /任务堂 · 今日可领奖励/ })).toBeVisible()
  await page.getByRole('button', { name: '前往任务堂' }).click()
  await expect(page.getByRole('dialog', { name: '任务堂' })).toBeVisible()
  expect(await stored()).toBe(before)
})

test('连欠收田预告可取消，跨凌晨四点先核对晨露，实扣和退种只结算一次', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const boundary = await page.evaluate(() => new Date(2026, 11, 13, 4).getTime())
  await page.clock.install({ time: new Date(boundary - 90_000) })
  await start(page)
  await page.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const g = save.game
    Object.assign(g, { day: 90, phase: 'quota', rngState: 1 })
    g.month.unpaidStreak = 1
    Object.assign(g.resources, { stones: 4, contribution: 3 })
    g.inventory.qingling = 15
    for (const f of g.fields) Object.assign(f, {
      status: 'growing', herb: f.id === 2 ? 'ninglu' : 'qingling', progress: 2, curYield: 4, dry: 0, halved: false,
    })
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await page.clock.pauseAt(new Date(boundary - 30_000))
  await resume(page)
  const read = (): Promise<SaveData['game']> => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
  const before = await read()
  const skip = page.getByRole('button', { name: '本月不缴' })
  const confirm = page.getByRole('alertdialog', { name: '放弃本月定额' })
  const proceed = confirm.getByRole('button', { name: '仍不缴纳' })
  await page.getByRole('button', { name: /自动预填/ }).click()
  await expect(skip).toHaveAccessibleDescription(/贡献 −3、灵石 −4.*收回 2 号田/)
  await skip.click()
  await expect(confirm).toContainText('退还凝露花种子 1 粒')
  await expect(confirm).toContainText('已选的 15 当量仍留在仓库')
  await expect(confirm.getByRole('button', { name: '返回清点' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(skip).toBeFocused()
  await expect(page.getByRole('button', { name: '确认缴纳' })).toBeEnabled()
  await skip.click()
  await page.clock.setSystemTime(new Date(boundary + 1000))
  await proceed.click()
  await expect(confirm).toContainText('晨露先到账 8 灵石')
  await expect(confirm).toContainText('贡献 −3、灵石 −10')
  await expect(proceed).toBeInViewport({ ratio: 1 })
  expect(await read()).toEqual(before)
  await proceed.click()
  await expect(page.locator('header')).toContainText('第 4 月 · 第 1 天')
  await resume(page)
  const after = await read()
  expect(after.resources).toMatchObject({ contribution: 0, stones: 2 })
  expect(after.month.unpaidStreak).toBe(0)
  expect(after.month.ledger).toHaveLength(1)
  expect(after.month.ledger[0].detail).toContain('贡献 −3、灵石 −10，收回 2 号田')
  expect(after.inventory).toEqual(before.inventory)
  expect(after.fields[1]).toMatchObject({ status: 'confiscated', refundSeed: 'ninglu' })
  expect(after.seeds.ninglu).toBe(before.seeds.ninglu + 1)
  expect(after.log.filter(e => e.title === '晨露凝而复聚')).toHaveLength(1)
})

test('坊市说明留料护仓范围，售罄时键盘焦点就近保留，清仓后回出售页签', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await start(page)
  await page.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const g = save.game
    g.day = 51
    Object.assign(g.inventory, { qingling: 19, ninglu: 1 })
    g.commissions.active = { id: 'one', herb: 'qingling', count: 5, reward: { kind: 'stones', amount: 40 } }
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await resume(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('大殿场景').click()
  await expect(page.getByText('留出已备委托材料后，定额储备 16/15 当量。')).toBeVisible()
  await button('坊市场景').click()
  const sell = button('出售')
  await sell.click()
  const herb = page.getByRole('group', { name: '出售青灵草', exact: true })
  await expect(herb).toContainText('留料后定额 15/15')
  await expect(herb).toContainText('委托材料仍可能被取走')
  await expect(herb).not.toContainText('宗门护仓至月末')
  await button('青灵草数量设为最大').click()
  await button('出售 ×19').click()
  await page.keyboard.press('Escape')
  await expect(button('出售 ×19')).toBeFocused()
  await page.keyboard.press('Enter')
  await button('仍要出售').click()
  await expect(page.getByRole('group', { name: '出售凝露花', exact: true })).toBeFocused()
  await button('出售 ×1').click()
  await button('仍要出售').click()
  await expect(sell).toBeFocused()
  await expect(page.getByText(/暂无灵草可出售/)).toBeVisible()
})

test('载入另一页的月末库存后清空预填和欠缴确认，按新库存结算', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.evaluate((key) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    Object.assign(save.game, { phase: 'quota', day: 60 })
    save.game.inventory.qingling = 15
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await resume(page)
  const fill = page.getByRole('button', { name: /自动预填/ })
  const submit = page.getByRole('button', { name: '确认缴纳' })
  await fill.click()
  await expect(submit).toBeEnabled()
  await page.getByRole('button', { name: '本月不缴' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  const other = await context.newPage()
  await other.goto('/lingzhiji/')
  await other.evaluate((key) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    Object.assign(save.game.inventory, { qingling: 0, ninglu: 8 })
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await page.getByRole('button', { name: '载入最新存档' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(submit).toBeDisabled()
  await expect(page.getByText(/最少超额 1 当量/)).toBeVisible()
  await fill.click()
  await submit.click()
  await expect(page.getByText('第 3 月 · 第 1 天')).toBeVisible()
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).game.inventory.ninglu, SAVE_KEY)).toBe(0)
})

test('载入另一页的药材库存后撤销旧开炉确认', async ({ page, context }) => {
  await start(page)
  await page.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    save.game.day = 60
    save.game.inventory.qingling = 15
    save.game.resources.qi = 1
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await resume(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('洞府场景').click()
  await button('炼丹坊页').click()
  const brew = page.getByRole('group', { name: '聚气丹' }).getByRole('button', { name: '开炼' })
  await brew.click()
  await expect(page.getByRole('alertdialog', { name: '开炼聚气丹' })).toBeVisible()
  const other = await context.newPage()
  await other.goto('/lingzhiji/')
  await other.evaluate(key => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    save.game.inventory.qingling = 20
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await button('载入最新存档').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText(/开炼后定额储备 15\/15 当量/)).toBeVisible()
  await brew.click()
  await expect(page.getByRole('status').filter({ hasText: '炼制中' })).toBeVisible()
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game.inventory.qingling, SAVE_KEY)).toBe(15)
})

test('坊市旧交易不接收存档冲突的键盘操作，换档清空待确认的购买和出售', async ({ page, context }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await start(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('坊市场景').click()
  await page.getByRole('group', { name: '紫云芝种' }).getByRole('button', { name: '购买' }).click()
  const purchase = page.getByRole('alertdialog', { name: '确认购买' })
  await expect(purchase).toBeInViewport({ ratio: 1 })
  await expect(purchase).toContainText('需练气三层才可播种')
  const other = await context.newPage()
  await other.goto('/lingzhiji/')
  const replaceStock = (qty: number) => other.evaluate(({ key, qty }) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    save.game.inventory.qingling = qty
    localStorage.setItem(key, JSON.stringify(save))
  }, { key: SAVE_KEY, qty })
  await replaceStock(10)
  const load = button('载入最新存档')
  await expect(load).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button('留在此页继续')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(load).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(purchase).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(purchase).toHaveCount(0)
  await button('出售').click()
  await button('青灵草数量设为最大').click()
  await button('出售 ×10').click()
  await expect(page.getByRole('alertdialog', { name: '出售确认' })).toBeVisible()
  await replaceStock(25)
  await load.click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await button('出售').click()
  await expect(button('出售 ×1')).toBeVisible()
  await button('灵田场景').click()
  await button('1 号灵田，选择种子').click()
  await replaceStock(30)
  await load.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).game, SAVE_KEY)
  expect(after.inventory.qingling).toBe(30)
  expect(after.resources.stones).toBe(50)
  expect(after.seeds.ziyun).toBe(0)
})

test('当前词库无到期词时仍可看到其他词库的总数', async ({ page }) => {
  await start(page)
  await page.evaluate((key) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const today = save.game.realDay.today
    save.game.learning.cards.abandonment = { due: today, stability: 3, difficulty: 5, state: 2, lapses: 0, last: today - 4 }
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await resume(page)
  await page.getByRole('button', { name: /任务堂 ·/ }).click()
  const quiz = page.getByRole('dialog', { name: '任务堂' })
  await expect(quiz.getByText(/当前词库今日到期 0 词 · 全部词库到期 1 词/)).toBeVisible()
  await quiz.getByRole('button', { name: /英语六级/ }).click()
  await expect(quiz.getByText(/当前词库今日到期 1 词 · 全部词库到期 1 词/)).toBeVisible()
})

for (const voice of [false, true]) {
  test(`听音题在${voice ? '本机和在线发音均失败' : '发音关闭'}时保留原题并显示释义`, async ({ page }) => {
    await start(page)
    await page.evaluate(({ key, voice }) => {
      localStorage.setItem('lingzhiji.audio', JSON.stringify({ voice, sfx: false, bgm: false, autoRead: false }))
      const save: SaveData = JSON.parse(localStorage.getItem(key)!)
      save.game.quizDaily.session = {
        mode: 'review', lib: 'cet4', idx: 0, answers: [null], phase: 'testing', hints: [null],
        questions: [{ word: 'river', meaning: 'n. 河流', from: 'review', kind: 'listen', opts: ['river', 'cloud', 'field', 'seed'] }],
      }
      localStorage.setItem(key, JSON.stringify(save))
    }, { key: SAVE_KEY, voice })
    await resume(page)
    await page.evaluate(() => {
      speechSynthesis.getVoices = () => []
      HTMLMediaElement.prototype.play = async () => { throw new Error('无法播放') }
    })
    await page.getByRole('button', { name: /任务堂 ·/ }).click()
    const quiz = page.getByRole('dialog', { name: '到期词复习' })
    await expect(quiz.getByText('n. 河流')).toBeVisible()
    await quiz.getByRole('button', { name: 'river' }).click()
    await expect(quiz.getByRole('status')).toContainText('正确')
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).game.quizDaily.session.answers, SAVE_KEY)).toEqual(['river'])
  })
}

test('生产首访后断网可续档，激活只清理游戏旧缓存', async ({ page, context }) => {
  await page.goto('/lingzhiji/sw.js')
  await page.evaluate(async () => {
    await caches.open('other-app')
    await caches.open('lingzhiji-v1')
  })
  await start(page)
  test.skip(!await page.locator('script[src*="/assets/index-"]').count(), '开发环境不注册离线缓存')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open('lingzhiji-v2')
    const keys = (await cache.keys()).map((item) => item.url)
    return ['index-', 'GameScreen-', 'words-cet4-', 'words-cet6-'].every((part) =>
      keys.some((url) => url.includes(part) && url.endsWith('.js')))
  })).toBe(true)
  const names = await page.evaluate(() => caches.keys())
  expect(names).toContain('other-app')
  expect(names).not.toContain('lingzhiji-v1')
  await context.setOffline(true)
  await resume(page)
  await expect(page.getByRole('button', { name: '灵田场景' })).toBeVisible()
  await page.getByRole('button', { name: /任务堂 ·/ }).click()
  await expect(page.getByRole('button', { name: '开始今日任务' })).toBeVisible()
})
