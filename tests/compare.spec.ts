import { test, expect } from '@playwright/test'
test('book grade stays consistent without Stockfish in live analysis, review and history', async ({
  page,
}) => {
  await page.route('**/verify', (r) => r.fulfill({ status: 503 }))
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill('1. e4 e5 2. Nf3 Nc6 3. Bc4')
  await page.locator('dialog .primary').click()
  await expect(page.locator('.lastReview .verdict')).toHaveText(/Book move/)
  await expect(page.locator('.board .book')).toHaveCount(1)
  const compare = page.locator('.compareLine')
  await expect(compare).toContainText('Compare Bc4')
  const buttons = compare.locator('button')
  await buttons.nth(1).click()
  await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(compare.locator('.compareRow').nth(1)).toContainText(
    await buttons.nth(1).innerText(),
  )
  await page.getByText('Game review', { exact: true }).click()
  await expect(page.locator('.grades .book')).toHaveCount(5)
  await expect(page.locator('.moves .book')).toHaveCount(5)
  await page.locator('.grades button').nth(1).click()
  await expect(page.locator('.lastReview .verdict')).toHaveText(/Book move/)
  await expect(page.locator('.lastReview h2')).toContainText('e5')
})
test('the selected alternative changes without playing a move on the main board', async ({
  page,
}) => {
  await page.goto('/')
  const section = page.locator('.compareLine')
  await expect(section.locator('.compareRow')).toHaveCount(2)
  await section.locator('button').nth(1).click()
  await expect(page.locator('.moves button')).toHaveCount(0)
  await page.getByText('Analyze position').click()
  await expect(section).toBeVisible()
  await page.setViewportSize({ width: 375, height: 830 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
