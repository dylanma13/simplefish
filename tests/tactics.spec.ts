import { test, expect } from '@playwright/test'

test('the f7 fork leads candidate, played-move and plan views without an opening banner', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.studyLayout .heading')).toHaveCount(0)
  await expect(page.getByText('Starting position', { exact: true })).toHaveCount(0)
  await expect(page.locator('.turn')).toContainText('White to move')
  await expect(page.getByText('AI explanations')).toHaveCount(0)
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill('1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d6 5.Nxf7')
  await page.locator('dialog .primary').click()
  const idea = page.locator('.positional')
  await expect(idea).toContainText(/fork.*queen on d8.*rook on h8/i)
  await page.keyboard.press('ArrowLeft')
  await page.getByText('Next moves', { exact: true }).click()
  await expect(page.locator('.pick').first()).toContainText('Nxf7')
  await expect(page.getByText('Italian Game', { exact: true })).toHaveCount(0)
  await expect(page.locator('.replyPicker button')).toHaveCount(3)
  for (const button of await page.locator('.replyPicker button').all()) {
    await button.click()
    await expect(idea).toContainText('Knight fork on f7')
    await expect(idea).toContainText('bishop on c4')
    await expect(idea).not.toContainText('Hold the center')
  }
  await page.getByText('Analyze position', { exact: true }).click()
  await expect(page.locator('.plan').first()).toContainText(/fork.*queen on d8.*rook on h8/i)
})
