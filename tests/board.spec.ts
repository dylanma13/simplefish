import { test, expect, type Page } from '@playwright/test'

const square = (page: Page, id: string) => page.locator('[data-square=' + id + ']')
async function drag(page: Page, from: string, to: string, button: 'left' | 'right' = 'left') {
  const target = await square(page, to).boundingBox()
  if (!target) throw Error('Missing square')
  await square(page, from).hover()
  await page.mouse.down({ button })
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 6 })
  if (button === 'left') await expect(page.locator('.ghost')).toBeVisible()
  await page.mouse.up({ button })
}
test('drag a legal move on either orientation, reject illegal drops and ignore right clicks', async ({
  page,
}) => {
  await page.goto('/')
  await drag(page, 'e2', 'e5')
  await expect(page.locator('.moves')).toHaveText('No moves yet.')
  await drag(page, 'e2', 'e4')
  await expect(square(page, 'e4').locator('.piece.w.p')).toHaveCount(1)
  await page.getByTitle('Flip board').click()
  await drag(page, 'c7', 'c5')
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('c5')
  await square(page, 'd4').click({ button: 'right' })
  await drag(page, 'g1', 'f3', 'right')
  await expect(page.locator('.drawn,.paint')).toHaveCount(0)
  const pawn = square(page, 'a2')
  const before = await pawn.evaluate((el) => getComputedStyle(el).backgroundColor)
  await pawn.hover()
  await expect(pawn).toHaveCSS('box-shadow', 'none')
  await expect(pawn).toHaveCSS('background-color', before)
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('c5')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.paint')).toHaveCount(0)
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('e4')
})
test('drag to promote with an explicit choice', async ({ page }) => {
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill('1. a4 h5 2. a5 h4 3. a6 h3 4. axb7 hxg2')
  await page.locator('dialog .primary').click()
  await drag(page, 'b7', 'a8')
  await page.getByRole('button', { name: 'knight', exact: true }).click()
  await expect(square(page, 'a8').locator('.piece.w.n')).toHaveCount(1)
})
test('move navigation keeps the same bar and value during a pending search', async ({ page }) => {
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill('1. f3 e5 2. g4 Qh4#')
  await page.locator('dialog .primary').click()
  const bar = page.locator('.scale div')
  await expect(bar).toHaveAttribute('style', /height: 0%/)
  const element = await bar.elementHandle()
  await page.keyboard.press('ArrowLeft')
  expect(await element!.evaluate((el) => el === document.querySelector('.scale div'))).toBe(true)
  expect(await bar.evaluate((el) => el.style.height)).toBe('0%')
  await expect(page.locator('.scale span')).toHaveText('M1')
  await page.keyboard.press('ArrowLeft')
  expect(await bar.evaluate((el) => el.style.height)).toBe('0%')
  await expect(bar).not.toHaveAttribute('style', /height: 0%/)
})
test('position plans change with the selected variation', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Analyze position', { exact: true }).click()
  const options = page.locator('.options button')
  await expect(options).toHaveCount(3)
  await options.nth(1).click()
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true')
  const move = await options.nth(1).locator('strong').innerText()
  await expect(page.locator('.plan .row small').last()).toContainText('Against ' + move)
  const steps = page.locator('.ideas .replay > button')
  await expect(steps.first()).toContainText('1. ' + move)
  await steps.first().click()
  await expect(page.locator('.studyLayout .left')).toHaveAttribute('aria-label', /^Variation/)
  await page.keyboard.press('ArrowRight')
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('.scale span')).toHaveText(/^\d+\.\d$/)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'Chessboard' })).toBeVisible()
  await expect(page.locator('.studyLayout h1')).toHaveCount(0)
  await expect(page.locator('.moves')).toHaveText('No moves yet.')
})
test('history stays visible and centered on the selected ply across screen sizes', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page
    .locator('textarea')
    .fill('[White "White"]\n[Black "Black"]\n\n1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.c3 Nf6 5.d4 exd4')
  await page.locator('dialog .primary').click()
  const active = page.locator('.moves [aria-current=true]')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [850, 670],
    [768, 1024],
    [375, 812],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(active).toBeInViewport({ ratio: 0.98 })
    await expect(page.locator('.history h3')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
test('library is a searchable page, preserves board state and reopens a game', async ({ page }) => {
  await page.goto('/')
  await drag(page, 'e2', 'e4')
  await drag(page, 'e7', 'e5')
  await page.getByTitle('Save game').click()
  await expect(page.locator('.toast')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await page.getByTitle('Library').click()
  await expect(page).toHaveURL(/#\/library$/)
  await expect(page.locator('.board,dialog')).toHaveCount(0)
  await expect(page.locator('.mini .piece')).toHaveCount(32)
  await page.getByLabel('Search games').fill('unknown')
  await expect(page.locator('.record')).toHaveCount(0)
  await page.getByLabel('Search games').fill('open')
  await expect(page.locator('.record')).toHaveCount(1)
  await page.getByLabel('Search games').fill('e4 e5')
  await expect(page.locator('.record')).toHaveCount(1)
  await page.getByLabel('Search games').fill('e4 c5')
  await expect(page.locator('.record')).toHaveCount(0)
  await page.goBack()
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('e4')
  await page.goForward()
  await page.reload()
  await page.locator('.record').click()
  await expect(page.locator('.moves [aria-current=true]')).toHaveText('e5')
})
test('normal analysis explains alternative replies and play follows the chosen reply', async ({
  page,
}) => {
  await page.goto('/')
  await drag(page, 'e2', 'e4')
  const buttons = page.locator('.replyPicker button')
  await expect(buttons).toHaveCount(3)
  const reply = await buttons.nth(1).innerText()
  await buttons.nth(1).click()
  await expect(page.locator('.inlineIdea .variation')).toContainText('Alternative reply')
  await expect(page.locator('.inlineIdea .variation')).toContainText(reply)
  await page.locator('.inlineIdea .primary').click()
  await expect(page.locator('.moves [aria-current=true]')).toHaveText(reply)
})

test('desktop keeps board, analysis and scoresheet side by side while navigating a long game', async ({
  page,
}) => {
  const { positions } = await import('./positions')
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill(positions[0].pgn)
  await page.locator('dialog .primary').click()
  const current = page.locator('.moves [aria-current=true]')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [850, 670],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(current).toBeInViewport({ ratio: 0.95 })
    const boxes = await page
      .locator('.studyLayout .board, .workspace, .history')
      .evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().toJSON()))
    expect(boxes).toHaveLength(3)
    expect(boxes[0].right).toBeLessThan(boxes[1].left)
    expect(boxes[1].right).toBeLessThanOrEqual(boxes[2].left + 1)
    expect(Math.abs(boxes[1].top - boxes[2].top)).toBeLessThan(1)
    expect(boxes[2].right).toBeLessThanOrEqual(width)
    expect(boxes[2].bottom).toBeLessThanOrEqual(height)
    await expect(page.getByTitle('Next move')).toBeInViewport()
  }
  await page.getByTitle('First position').click()
  await page.keyboard.press('ArrowRight')
  await expect(current).toHaveText('d4')
  await expect(current).toBeInViewport({ ratio: 1 })
  await page.getByTitle('Final position').click()
  await expect(current).toHaveText('d5')
  await expect(current).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})
