import { test, expect } from '@playwright/test'
test('open a verified Sicilian line, navigate back and branch from the live diagram', async ({
  page,
}) => {
  await page.goto('/')
  const play = async (san: string) => {
    const choices = page.locator('.openingLines')
    await expect(choices).toHaveCount(1)
    await choices.locator('summary').click()
    await choices.getByRole('button', { name: 'Play book move ' + san, exact: true }).click()
    await expect(page.locator('.lastReview h2')).toContainText(san)
    await expect(page.locator('.lastReview .verdict')).toHaveText(/Book move/)
  }
  await play('e4')
  await play('c5')
  await expect(page.locator('.openingLines summary')).toContainText('Sicilian')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.lastReview h2')).toContainText('e4')
  await play('e5')
  await expect(page.locator('.moves button')).toHaveCount(2)
  await expect(page.locator('.moves button').last()).toContainText('e5')
})
