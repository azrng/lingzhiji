import { expect, test } from '@playwright/test'
import { IDIOMS } from '../src/data/idioms'
import type { SaveData } from '../src/game/save'

const SAVE_KEY = 'lingzhiji.save.v1'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('手机续档后查阅分库记录，单题专项退出或刷新后仍可结算', async ({ page }) => {
  const resume = page.getByRole('button', { name: '继续修行', exact: true })
  const chooseCharacter = page.getByRole('radio', { name: /可爱小师妹/ })
  const library = page.getByRole('button', { name: '藏经阁场景' })
  const records = page.getByRole('region', { name: '学习记录' })
  const review = page.getByRole('dialog', { name: '到期词复习' })

  await page.goto('/lingzhiji/')
  await expect(resume).toHaveCount(0)
  await page.getByRole('button', { name: '以此形象开始修行' }).click()
  await page.getByRole('button', { name: '跳过指引' }).click()
  await library.click()
  await expect(records.getByText('暂无到期词')).toBeVisible()
  await expect(records.getByRole('button', { name: '复习到期词' })).toHaveCount(0)
  await expect(records.getByText('—', { exact: true })).toHaveCount(2)

  const oldSave = await page.evaluate((key) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const { game } = save
    const today = game.realDay.today
    const dueCard = { due: today, stability: 3, difficulty: 5, state: 2, lapses: 0, last: today - 4 }
    game.learning.cards.ability = dueCard
    game.learning.cards.abide = dueCard
    Object.assign(game.learning.libs.cet4, {
      attempts: 3, distinctWords: ['ability'], firstCorrect: { hit: 1, total: 1 }, reviewCorrect: { hit: 1, total: 2 },
    })
    save.version = 14
    Reflect.deleteProperty(game, 'meditationDays')
    localStorage.setItem(key, JSON.stringify(save))
    return { character: game.characterId, resources: game.resources, streak: game.streak }
  }, SAVE_KEY)

  await page.reload()
  await expect(resume).toBeInViewport({ ratio: 1 })
  expect((await resume.boundingBox())!.y).toBeLessThan((await chooseCharacter.boundingBox())!.y)
  await page.keyboard.press('Tab')
  await expect(resume).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(chooseCharacter).toBeFocused()
  await resume.click()
  await library.click()
  await expect(records.getByText('50%', { exact: true })).toBeVisible()
  await expect(records.getByText('100%', { exact: true })).toBeVisible()
  await expect(records.getByText(/今日到期\s*1\s*词/)).toBeVisible()
  const six = records.getByRole('button', { name: '英语六级' })
  await six.click()
  await expect(six).toHaveAttribute('aria-pressed', 'true')
  await expect(records.getByText('—', { exact: true })).toHaveCount(2)
  await records.getByRole('button', { name: '复习到期词' }).click()
  await expect(review.getByText('1/1', { exact: true })).toBeVisible()
  await expect(review.getByText(/^abide\b/)).toBeVisible()
  await review.getByRole('button', { name: 'v. 忍受；遵守', exact: true }).click()
  await expect(review.getByRole('status')).toContainText('下次复习')
  await page.keyboard.press('Escape')
  const continueReview = records.getByRole('button', { name: '继续复习' })
  await expect(continueReview).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(review.getByRole('status')).toContainText('正确')

  await page.reload()
  await resume.click()
  await library.click()
  await expect(six).toHaveAttribute('aria-pressed', 'true')
  await continueReview.click()
  await expect(review.getByRole('status')).toContainText('正确')
  await review.getByRole('button', { name: '查看结果' }).click()
  await expect(review.getByRole('heading', { name: '本轮复习完成' })).toBeVisible()
  await expect(review.getByRole('button', { name: '确认并返回' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(records.getByRole('heading', { name: '学习记录' })).toBeFocused()
  await expect(records.getByText('暂无到期词')).toBeVisible()
  await expect(records.getByText('100%', { exact: true })).toHaveCount(2)

  const save: SaveData = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SAVE_KEY)
  expect(save.version).toBe(21)
  expect(save.game.meditationDays).toBe(0)
  expect(save.game.characterId).toBe(oldSave.character)
  expect(save.game.resources).toEqual(oldSave.resources)
  expect(save.game.streak).toEqual(oldSave.streak)
  expect(save.game.quizDaily).toMatchObject({ done: false, session: null })
  expect(save.game.learning.libs.cet4.attempts).toBe(3)
  expect(save.game.learning.libs.cet6).toMatchObject({ attempts: 1, distinctWords: ['abide'], sessions: 0 })
})

test('成语拾字支持触屏、键盘和错题重试，返回后英语原题与整份存档不变', async ({ page }) => {
  await page.goto('/lingzhiji/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('以此形象开始修行').tap()
  await button('跳过指引').tap()
  await button('藏经阁场景').tap()
  await button('进入任务堂').tap()
  await button('开始今日任务').tap()
  await button('已看完，开始测验').tap()
  const lesson = page.getByRole('dialog', { name: '任务堂' })
  await expect(lesson.getByText('1/10', { exact: true })).toBeVisible()
  const original = await lesson.innerText()
  await page.keyboard.press('Escape')
  const getSave = () => page.evaluate(key => localStorage.getItem(key), SAVE_KEY)
  const before = await getSave()
  expect(before).toBeTruthy()

  const enter = button('成语拾字')
  await enter.tap()
  const game = page.getByRole('dialog', { name: '成语拾字' })
  const choices = game.getByRole('group').getByRole('button')
  const progress = game.getByRole('status')
  async function answer(correct: boolean) {
    await expect(choices.first()).toBeFocused()
    const prompt = await game.getByRole('heading', { level: 3 }).locator(':scope > span').allTextContents()
    const gap = prompt.findIndex(ch => ch.includes('？'))
    const [phrase, a, b, meaning, example] = IDIOMS.find(([word]) => prompt.every((ch, i) => i === gap || ch === word[i]))!
    const [, , tip] = [a, b].find(([position]) => position === gap)!
    await expect(game.getByText(tip)).toHaveCount(0)
    const options = await choices.allTextContents()
    const index = options.findIndex(text => text.includes(phrase[gap]) === correct)
    if (correct) await page.keyboard.press(String(index + 1))
    else await choices.nth(index).tap()
    await expect(progress).toContainText(correct ? '答对了' : '应填')
    if (correct) await expect(progress).not.toContainText('记一记')
    else await expect(progress).toContainText(tip)
    await expect(progress).toContainText(meaning)
    await expect(progress).toContainText(example)
    await expect(choices.first()).toBeDisabled()
    return phrase
  }

  const first: string[] = []
  for (let i = 0; i < 5; i++) {
    first.push(await answer(i !== 0))
    const next = button(i === 4 ? '查看结果' : '下一题')
    await expect(next).toBeFocused()
    if (i === 4) await page.setViewportSize({ width: 740, height: 360 })
    await page.keyboard.press('Enter')
  }
  await expect(game.getByText('本轮拾字完成')).toBeFocused()
  await expect(game.getByText('4 / 5', { exact: true })).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(button('错题再试（1）')).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await button('错题再试（1）').tap()
  expect(await answer(true)).toBe(first[0])
  await button('查看结果').tap()
  await expect(game.getByText('错题全部补齐')).toBeVisible()
  await expect(game.getByText('首轮答对 4 / 5')).toBeVisible()
  await button('再来一局').tap()
  const second = await answer(true)
  expect(first).not.toContain(second)
  await page.keyboard.press('Escape')
  await expect(enter).toBeFocused()
  expect(await getSave()).toBe(before)

  // 离开场景后重开，不带入旧成绩，也不会连着抽回刚才做过的成语。
  await button('灵田场景').tap()
  await button('藏经阁场景').tap()
  await enter.tap()
  await expect(game.getByText('第 1 / 5 题')).toBeVisible()
  const third = []
  for (let i = 0; i < 5; i++) {
    third.push(await answer(true))
    await button(i === 4 ? '查看结果' : '下一题').tap()
  }
  expect(new Set([...first, second, ...third]).size).toBe(11)
  await expect(game.getByText('五题全对')).toBeVisible()
  await expect(game.getByText(/首轮答对/)).toHaveCount(0)
  await button('结束拾字').tap()
  await button('进入任务堂').tap()
  await expect(lesson.getByText('1/10', { exact: true })).toBeVisible()
  expect(await lesson.innerText()).toBe(original)
})

test('存档冲突保护另一标签页的作答，键盘可载入新进度', async ({ page, context }) => {
  await page.goto('/lingzhiji/')
  await page.getByRole('button', { name: '以此形象开始修行' }).click()
  await page.getByRole('button', { name: '跳过指引' }).click()
  await page.evaluate((key) => {
    const save: SaveData = JSON.parse(localStorage.getItem(key)!)
    const today = save.game.realDay.today
    save.game.learning.cards.abide = { due: today, stability: 3, difficulty: 5, state: 2, lapses: 0, last: today - 4 }
    localStorage.setItem(key, JSON.stringify(save))
  }, SAVE_KEY)
  await page.reload()
  await page.getByRole('button', { name: '继续修行', exact: true }).click()
  await page.getByRole('button', { name: '藏经阁场景' }).click()
  await page.getByRole('button', { name: '英语六级' }).click()
  await page.getByRole('button', { name: '复习到期词' }).click()

  const other = await context.newPage()
  try {
    await other.goto('/lingzhiji/')
    await other.getByRole('button', { name: '继续修行', exact: true }).click()
    await other.getByRole('button', { name: '藏经阁场景' }).click()
    await other.getByRole('button', { name: '继续复习' }).click()
    const otherReview = other.getByRole('dialog', { name: '到期词复习' })
    await otherReview.getByRole('button', { name: 'v. 忍受；遵守', exact: true }).click()
    await expect(otherReview.getByRole('status')).toContainText('正确')
    const latest = await other.evaluate((key) => localStorage.getItem(key), SAVE_KEY)

    const review = page.getByRole('dialog', { name: '到期词复习' })
    const conflict = page.getByRole('dialog', { name: '其他标签页的存档已更新' })
    const load = conflict.getByRole('button', { name: '载入最新存档' })
    await expect(load).toBeFocused()
    // 模拟弹层出现时已有答题事件排队，存档保护仍应拦截旧会话。
    await review.getByRole('button', { name: 'v. 忍受；遵守', exact: true }).evaluate((button: HTMLButtonElement) => button.click())
    await expect(review.getByRole('status')).toHaveCount(0)
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(latest)
    await page.keyboard.press('Tab')
    await expect(conflict.getByRole('button', { name: '留在此页继续' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(load).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(load).toHaveCount(0)
    await expect(review.getByRole('status')).toContainText('正确')
    await expect(review.getByRole('button', { name: '查看结果' })).toBeFocused()
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(latest)

    await otherReview.getByRole('button', { name: '查看结果' }).click()
    await otherReview.getByRole('button', { name: '确认并返回' }).click()
    const confirmed = await other.evaluate((key) => localStorage.getItem(key), SAVE_KEY)
    await expect(load).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(conflict).toHaveCount(0)
    await expect(review.getByRole('button', { name: '查看结果' })).toBeFocused()
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(confirmed)
  } finally {
    await other.close()
  }
})

test.describe('现实日切换', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('夏令时换钟日仍在当地 4 点刷新到期词、任务奖励和在途提示', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-08T03:59:55-04:00'))
    await page.goto('/lingzhiji/')
    await page.getByRole('button', { name: '以此形象开始修行' }).click()
    await page.getByRole('button', { name: '跳过指引' }).click()
    const startDay = await page.evaluate((key) => {
      const save: SaveData = JSON.parse(localStorage.getItem(key)!)
      const { game } = save
      const today = game.realDay.today
      game.quizDaily.done = true
      game.quizDaily.hintsUsedToday = 3
      Object.assign(game.streak, { count: 1, best: 1, checkins: 1, lastCheckinDay: today, history: [today] })
      game.learning.cards.ability = { due: today, stability: 3, difficulty: 5, state: 2, lapses: 0, last: today - 4 }
      game.learning.cards.able = { ...game.learning.cards.ability, due: today + 1 }
      localStorage.setItem(key, JSON.stringify(save))
      return today
    }, SAVE_KEY)
    await page.reload()
    await page.getByRole('button', { name: '继续修行', exact: true }).click()
    await page.getByRole('button', { name: '藏经阁场景' }).click()
    const records = page.getByRole('region', { name: '学习记录' })
    await expect(records.getByText(/今日到期\s*1\s*词/)).toBeVisible()
    await expect(page.getByRole('button', { name: /任务堂 · 今日奖励已领/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /道心/ })).toHaveAttribute('title', /今日已打卡/)
    await records.getByRole('button', { name: '复习到期词' }).click()
    const review = page.getByRole('dialog', { name: '到期词复习' })
    await expect(review.getByRole('button', { name: '今日提示已用完' })).toBeDisabled()
    const savedBefore = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)

    await page.clock.setFixedTime(new Date('2026-03-08T04:00:01-04:00'))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const hint = review.getByRole('button', { name: /提示（剩 3）/ })
    await expect(hint).toBeEnabled()
    await review.getByRole('button', { name: '关闭到期词复习' }).click()
    await expect(records.getByText(/今日到期\s*2\s*词/)).toBeVisible()
    await expect(page.getByText('今日可领奖励', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /任务堂 · 今日可领奖励.*今日到期 2 词/ })).toBeVisible()
    const streak = page.getByRole('button', { name: /道心/ })
    await expect(streak).toHaveAttribute('title', /今日未打卡/)
    await streak.click()
    await expect(page.getByRole('dialog').getByText(/今日未打卡/)).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(savedBefore)

    await records.getByRole('button', { name: '继续复习' }).click()
    await hint.click()
    await expect(review.getByRole('button', { name: '已用提示' })).toBeDisabled()
    expect(await page.evaluate((key) => {
      const { game }: SaveData = JSON.parse(localStorage.getItem(key)!)
      return { today: game.realDay.today, used: game.quizDaily.hintsUsedToday, rewarded: game.quizDaily.done }
    }, SAVE_KEY)).toEqual({ today: startDay + 1, used: 1, rewarded: false })
  })
})
