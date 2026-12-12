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
