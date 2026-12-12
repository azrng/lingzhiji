import { expect, test } from '@playwright/test'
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
  expect(save.version).toBe(15)
  expect(save.game.characterId).toBe(oldSave.character)
  expect(save.game.resources).toEqual(oldSave.resources)
  expect(save.game.streak).toEqual(oldSave.streak)
  expect(save.game.quizDaily).toMatchObject({ done: false, session: null })
  expect(save.game.learning.libs.cet4.attempts).toBe(3)
  expect(save.game.learning.libs.cet6).toMatchObject({ attempts: 1, distinctWords: ['abide'], sessions: 0 })
})
