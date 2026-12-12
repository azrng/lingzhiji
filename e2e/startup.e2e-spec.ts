import { expect, test } from '@playwright/test'

const SAVE_KEY = 'lingzhiji.save.v1'
const GAME_MODULE = /\/(?:src\/screens\/GameScreen\.tsx|assets\/GameScreen-[^/]+\.js)(?:\?.*)?$/
const WORD_DATA = /\/(?:data\/words\/cet[46]\.json|assets\/words-cet[46]-[^/]+\.js)(?:\?.*)?$/

function pauseDownload() {
  let release!: () => void
  const ready = new Promise<void>((resolve) => { release = resolve })
  return { ready, release }
}

test.use({ serviceWorkers: 'block' })

test('选角独立加载，确认覆盖后资源下载失败时保留原存档', async ({ page }) => {
  const original = JSON.stringify({ game: { characterId: 'senior-brother' } })
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, data), { key: SAVE_KEY, data: original })
  const gameRequests: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (GAME_MODULE.test(url) || WORD_DATA.test(url)) gameRequests.push(url)
  })
  const download = pauseDownload()
  await page.route(WORD_DATA, async (route) => {
    await download.ready
    await route.abort()
  })

  try {
    await page.goto('/lingzhiji/')
    await expect(page.getByRole('heading', { name: '灵植记' })).toBeVisible()
    const start = page.getByRole('button', { name: '以此形象开始修行' })
    await start.click()
    const confirm = page.getByRole('alertdialog', { name: '开始新修行' })
    await expect(confirm).toBeVisible()
    expect(gameRequests).toEqual([])

    await confirm.getByRole('button', { name: '覆盖并开始' }).click()
    await expect(page.getByRole('status')).toHaveText('正在进入灵田…')
    await expect(start).toBeDisabled()
    download.release()
    await expect(page.getByRole('alert')).toContainText('游戏资源加载失败')
    await expect(start).toBeEnabled()
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(original)
  } finally {
    download.release()
  }
})

test('加载期间另一标签页写入进度时，需重新确认覆盖', async ({ page, context }) => {
  const download = pauseDownload()
  await page.route(GAME_MODULE, async (route) => {
    await download.ready
    await route.continue()
  })

  try {
    const other = await context.newPage()
    await other.goto('/lingzhiji/')
    await page.goto('/lingzhiji/')
    const start = page.getByRole('button', { name: '以此形象开始修行' })
    await start.click()
    await expect(page.getByRole('status')).toHaveText('正在进入灵田…')
    await other.getByRole('button', { name: '以此形象开始修行' }).click()
    await expect(other.getByRole('dialog', { name: /入门/ })).toBeVisible()
    const snapshot = await other.evaluate((key) => localStorage.getItem(key), SAVE_KEY)
    expect(snapshot).not.toBeNull()
    download.release()

    await expect(page.getByRole('alert')).toContainText('存档已有更新')
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(snapshot)
    await start.click()
    await expect(page.getByRole('alertdialog', { name: '开始新修行' })).toBeVisible()
  } finally {
    download.release()
  }
})

test('手机续档的加载与错误反馈留在首屏，词库在点击之后才请求', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const original = JSON.stringify({ game: { characterId: 'senior-brother' } })
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, data), { key: SAVE_KEY, data: original })
  const requests: string[] = []
  page.on('request', (request) => {
    if (GAME_MODULE.test(request.url()) || WORD_DATA.test(request.url())) requests.push(request.url())
  })
  const download = pauseDownload()
  await page.route(WORD_DATA, async (route) => {
    await download.ready
    await route.abort()
  })

  try {
    await page.goto('/lingzhiji/')
    const resume = page.getByRole('button', { name: '继续修行', exact: true })
    await expect(resume).toBeInViewport({ ratio: 1 })
    expect(requests).toEqual([])
    await page.keyboard.press('Tab')
    await expect(resume).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(resume).toBeDisabled()
    const feedback = resume.locator('..')
    await expect(feedback.getByRole('status')).toHaveText('正在进入灵田…')
    await expect(feedback.getByRole('status')).toBeInViewport({ ratio: 1 })
    download.release()
    await expect(feedback.getByRole('alert')).toContainText('游戏资源加载失败')
    await expect(feedback.getByRole('alert')).toBeInViewport({ ratio: 1 })
    await expect(resume).toBeEnabled()
    await expect(resume).toBeFocused()
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(original)
  } finally {
    download.release()
  }
})
