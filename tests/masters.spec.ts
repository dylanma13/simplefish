import { test, expect } from '@playwright/test'
import { games } from './master-games'
for (const example of [
  { game: 3, ply: 81, move: 'd5', idea: /e6.*Qf7.*Qxg8\+.*Rf8#/ },
  { game: 1, ply: 53, move: 'c5', idea: /c6.*b7.*Bxc6.*a8.*a6/ },
]) {
  test('Master game analysis for ' + games[example.game].title, async ({ page }) => {
    await page.goto('/')
    await page.getByTitle('Import game').click()
    await page.locator('textarea').fill(games[example.game].pgn)
    await page.locator('dialog .primary').click()
    const move = page.locator('.moves button').nth(example.ply - 1)
    await expect(move).toHaveText(example.move)
    await move.click()
    const review = page.locator('.lastReview')
    await expect(review.locator('.positional')).toContainText(example.idea, { timeout: 30000 })
    const panel = review.locator('.engineCheck')
    await panel.locator('summary').first().click()
    await expect(panel.locator('.scoreSummary dt')).toHaveText([
      'Overall evaluation',
      'Static evaluation',
      'Search adjustment',
    ])
    await expect(panel.locator('p')).toHaveCount(0)
    await expect(panel).not.toContainText(/What the search found|Stockfish/)
    await expect(review.locator('.positional')).toContainText(example.idea)
    const value = await panel.locator('.scoreSummary dd').first().innerText()
    await expect(page.locator('.scale')).toHaveAttribute(
      'aria-label',
      'Evaluation for White ' + value,
    )
  })
}
