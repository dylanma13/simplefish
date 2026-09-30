import { test, expect } from '@playwright/test'

test('fresh board, evaluation, position plans and detailed moves without coach', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/SimpleFish/)
  await expect(page.getByText('Coach', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Explanation detail')).toHaveCount(0)
  await expect(page.locator('.board .piece')).toHaveCount(32)
  await expect(page.locator('.moves')).toHaveText('No moves yet.')
  await expect(page.locator('.board .last')).toHaveCount(0)
  await expect(page.locator('.scale span')).toHaveText(/^\d+\.\d$/)
  await expect(page.locator('.positional')).toBeVisible()
  await expect(page.locator('.best .badge')).toBeVisible()
  const score = await page.locator('.scale span').textContent()
  await page.getByTitle('Flip board').click()
  await expect(page.locator('.scale.flip span')).toHaveText(score!)
  await page.getByText('Analyze position', { exact: true }).click()
  await expect(page.locator('.ideas')).toContainText('Plan for White')
  await expect(page.locator('.ideas')).toContainText('Plan for Black')
  await expect(page.locator('.ideas')).not.toContainText('loses a tempo')
  await page.locator('[data-square=e2]').click()
  await page.locator('[data-square=e4]').click()
  await page.getByText('Analyze position', { exact: true }).click()
  await expect(page.locator('.ideas')).toContainText('Central pawns occupy e4')
  await expect(page.locator('.ideas h3').first()).toHaveText('Plan for Black')
  await page.getByTitle('New game').click()
  await page.getByText('Start game').click()
  await expect(page.locator('.board button').first()).toHaveAttribute('data-square', 'a8')
  await expect(page.locator('.moves')).toHaveText('No moves yet.')
})

test('Chess.com uses both player colors and matches PGN upload headers on this device', async ({
  page,
}) => {
  const game = (white: string, black: string) => ({
    white: { username: white, result: 'win' },
    black: { username: black, result: 'resigned' },
    time_class: 'rapid',
    rules: 'chess',
    end_time: 1700000000,
    pgn:
      '[Site "Chess.com"]\n[White "' + white + '"]\n[Black "' + black + '"]\n\n1. e4 e5 2. Nf3 Nc6',
  })
  const ownBlack = game('Rival1', 'Dylan'),
    ownWhite = game('Dylan', 'Rival2')
  await page.route('https://api.chess.com/pub/player/dylan/games/**', (route) =>
    route.fulfill({
      json: {
        games: [ownBlack, ownWhite].map((g) => ({
          ...g,
          pgn: g.pgn.replace('Dylan', 'StaleName'),
        })),
      },
    }),
  )
  await page.goto('/')
  for (const [rival, first] of [
    ['Rival1', 'h1'],
    ['Rival2', 'a8'],
  ]) {
    await page.getByTitle('Import game').click()
    await page.getByText('Chess.com', { exact: true }).click()
    await page.getByLabel('Username', { exact: true }).fill('dYlAn')
    await page.getByText('Find games').click()
    await page.locator('.records button').filter({ hasText: rival }).click()
    await expect(page.locator('.board button').first()).toHaveAttribute('data-square', first)
    await expect(page.locator('.players').last()).toContainText('Dylan')
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.board button').first()).toHaveAttribute('data-square', first)
  }
  await page.reload()
  await page.getByTitle('Import game').click()
  await page
    .getByLabel('Upload PGN')
    .setInputFiles({ name: 'game.pgn', mimeType: 'text/plain', buffer: Buffer.from(ownBlack.pgn) })
  await expect(page.locator('textarea')).toHaveValue(ownBlack.pgn)
  await page.locator('dialog .primary').click()
  await expect(page.locator('.board button').first()).toHaveAttribute('data-square', 'h1')
  await expect(page.locator('.players').last()).toContainText('Dylan')
})

test('board labels a blunder and a brilliant queen offer', async ({ page }) => {
  await page.goto('/')
  for (const [pgn, square, grade] of [
    ['1.e4 e5 2.Qh5 Nc6 3.Qxe5+', 'e5', 'Blunder'],
    [
      '1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+',
      'b8',
      'Brilliant',
    ],
  ]) {
    await page.getByTitle('Import game').click()
    await page.locator('textarea').fill(pgn)
    await page.locator('dialog .primary').click()
    await expect(page.locator('.lastReview .verdict')).toContainText(grade, { timeout: 20000 })
    await expect(page.locator('[data-square=' + square + '] .badge')).toHaveAttribute(
      'aria-label',
      grade,
    )
  }
})

test('static edition marks a starting book move and fits a phone', async ({ page }) => {
  await page.route('**/', async (route) => {
    const source = await route.fetch()
    await route.fulfill({
      response: source,
      body: (await source.text()).replace('<meta name=java>', ''),
    })
  })
  await page.setViewportSize({ width: 375, height: 830 })
  await page.goto('/')
  await expect(page.locator('meta[name=java]')).toHaveCount(0)
  await expect(page.locator('.scale span')).toHaveText(/^\d+\.\d$/)
  await expect(page.locator('.best')).toContainText('Book move')
  await page.getByText('Analyze position').click()
  await expect(page.locator('.ideas')).toContainText('Plan for Black')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})

test('the knight, flipped board, opening badge, usernames and clocks match the played position', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.brand .piece.n.w')).toBeVisible()
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', /^data:image\/svg\+xml[;,]/)
  await page.getByTitle('Import game').click()
  await page
    .locator('textarea')
    .fill(
      '[White "White"]\n[Black "Black"]\n[WhiteElo "1957"]\n[BlackElo "1975"]\n\n1.d4 {[%clk 0:02:59.2]} d5 {[%clk 0:02:59]} 2.Nf3 {[%clk 0:02:57]} Nf6 {[%clk 0:02:58]}',
    )
  await page.locator('dialog select').selectOption('b')
  await page.locator('dialog .primary').click()
  await expect(page.locator('[data-square=f6] .piece.b.n')).toBeVisible()
  await expect(page.locator('.board .book')).toBeVisible()
  await expect(page.locator('.players').first()).toContainText('White')
  await expect(page.locator('.players')).toHaveCount(2)
  await expect(page.locator('.players .piece, .avatar')).toHaveCount(0)
  await expect(page.locator('.players').first()).not.toContainText('1957')
  await expect(page.locator('.clock.active')).toHaveText('2:57')
  await expect(page.locator('.clock.b')).toHaveText('2:58')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.clock.active')).toHaveText('2:59')
  await page.getByTitle('Flip board').click()
  await expect(page.locator('.players').last()).toContainText('White')
  await page.getByTitle('First position').click()
  await expect(page.locator('.clock')).toHaveCount(0)
  await page.setViewportSize({ width: 375, height: 810 })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)
})
