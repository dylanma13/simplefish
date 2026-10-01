import { test, expect } from '@playwright/test'
import { positions } from './positions'

test('an unranked queen capture is checked, selectable and separate from the best reply', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill(positions[1].pgn)
  await page.locator('dialog .primary').click()
  const idea = page.locator('.lastReview .positional')
  const picker = page.locator('.replyPicker')
  await expect(page.locator('.lastReview .verdict')).toContainText('Brilliant')
  await expect(idea).toContainText(/Bxd1.*Bxf7\+.*Ke7.*Nd5#/, { timeout: 30000 })
  const best = picker.locator('button').first()
  await expect(best).not.toHaveText('Bxd1')
  const capture = picker.getByText('Bxd1', { exact: true })
  await expect(capture).toHaveAttribute('aria-pressed', 'false')
  const variation = page.locator('.inlineIdea .variation')
  await expect(variation).not.toContainText('Nd5#')
  await capture.click()
  await expect(variation).toContainText(/Bxd1.*Nd5#/)
  await expect(idea).not.toContainText('Qxh5')
  await expect(page.locator('.inlineIdea .primary')).toHaveText('Play Bxd1')
  await best.click()
  await expect(variation).not.toContainText('Nd5#')
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('Nxe5')
  for (const width of [1440, 1024, 375]) {
    await page.setViewportSize({ width, height: 900 })
    for (const badge of [page.locator('.board .badge'), page.locator('.lastReview .badge')]) {
      await expect(badge.locator('circle')).toHaveAttribute('r', '16')
      const box = await badge.boundingBox()
      expect(box!.height).toBeCloseTo(box!.width, 1)
    }
    await page.locator('[data-square=c6]').click()
    for (const selector of ['.board .target', '.board .capture']) {
      const [w, h, r] = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el, '::after')
          return [s.width, s.height, s.borderRadius]
        })
      expect(parseFloat(w)).toBeCloseTo(parseFloat(h), 1)
      expect(r).toBe('50%')
    }
    await page.locator('[data-square=c6]').click()
  }
  expect(errors).toEqual([])
})

test('Ding 29.Nd6 shows why the queen cannot take and keeps Rxe5 separate', async ({ page }) => {
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill(positions[0].pgn.split(' Qxb2')[0])
  await page.locator('dialog .primary').click()
  await page.locator('.moves button').filter({ hasText: /^Nd6$/ }).first().click()
  const idea = page.locator('.lastReview .positional')
  await expect(page.locator('.verdict')).toContainText('Brilliant')
  await expect(idea).toContainText(/Qxd6.*Rxe8\+.*diagonal.*g3 to d6.*queen for a knight/)
  const replies = page.locator('.replyPicker button')
  await replies.filter({ hasText: 'Rxe5' }).click()
  await expect(idea).toContainText(/Rxe5 removes.*Qxe5/)
  await replies.filter({ hasText: 'Qxd6' }).click()
  await expect(idea).toContainText(/Kh7 allows Qxd6.*Qf8 allows Rxf8\+/)
  await expect(page.locator('.inlineIdea .variation')).toContainText(/Qxd6.*Rxe8\+.*Rxe8.*Qxd6/)
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('Nd6')
})
