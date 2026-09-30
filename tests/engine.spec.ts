import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'

test('JVM rejects impossible games and returns legal ranked analysis', async ({ request }) => {
  const bad = await request.post('/simplefish', { data: 'e2e5' })
  expect(bad.status()).toBe(400)
  const rows = (await (await request.post('/simplefish', { data: 'f2f3 e7e5 g2g4' })).text()).split(
    '\n',
  )
  expect(rows.length).toBe(3)
  expect(rows[0]).toMatch(/score mate 1 .* pv d8h4 /)
  for (const row of rows) {
    const [info, terms] = row.split(' | ')
    expect(terms.split(' ').map(Number)).toHaveLength(7)
    const b = new Chess()
    for (const token of ('f2f3 e7e5 g2g4 ' + info.split(' pv ')[1]).split(' ')) b.move(token)
  }
})
for (const browser of [false, true]) {
  test(
    (browser ? 'Wasm' : 'JVM') + ' candidates, current-board static terms and private verification',
    async ({ page }) => {
      const external: string[] = []
      let local = 0,
        wasm = 0
      page.on('request', (r) => {
        if (/stockfish|\/analysis/i.test(r.url())) external.push(r.url())
        if (r.url().endsWith('/simplefish')) local++
        if (r.url().endsWith('/simplefish.wasm')) wasm++
      })
      if (browser)
        await page.route('**/', async (route) => {
          const res = await route.fetch()
          await route.fulfill({
            response: res,
            body: (await res.text()).replace('<meta name=java>', ''),
          })
        })
      await page.goto('/')
      const select = page.getByLabel('Analysis engine')
      await expect(select).toHaveCount(0)
      await expect(page.locator('.pick')).toHaveCount(3)
      expect(local > 0).toBe(!browser)
      expect(wasm > 0).toBe(browser)
      const check = page.locator('.engineCheck')
      await expect(check.locator('button')).toHaveCount(0)
      await expect(page.locator('.positional')).toBeVisible()
      const toggle = check.locator('details > summary').first()
      const totals = check.locator('.scoreSummary dd')
      const factors = check.locator('.staticFactors dd')
      const number = (s: string) => Number(s.replace('−', '-'))
      const top = await page.locator('.pick strong').first().innerText()
      await expect(toggle).toContainText('Overall ' + top)
      await toggle.click()
      await expect(page.locator('.scale')).toHaveAttribute(
        'aria-label',
        'Evaluation for White ' + top,
      )
      await expect(totals.first()).toHaveText(top)
      await expect(check.locator('p, .searchReason, .searchMoves')).toHaveCount(0)
      await expect(check).not.toContainText('What the search found')
      const scores = await totals.allTextContents()
      const [overall, snapshot, change] = scores.map(number)
      expect(overall - snapshot).toBeCloseTo(change, 2)
      await check.locator('.staticFactors summary').click()
      await expect(factors).toHaveCount(9)
      await expect(check).toContainText('NNUE adjustment')
      await expect(check).not.toContainText(/Stockfish|nodes|PV|Depth|line for/i)
      const before = await factors.allTextContents()
      const sum = before.slice(0, -1).reduce((n, v) => n + number(v), 0)
      expect(number(before.at(-1)!)).toBeCloseTo(sum, 2)
      expect(sum).toBeCloseTo(snapshot, 2)
      expect(before.at(-2)).toBe('+0.12')
      await page.locator('.pick').nth(1).click()
      await expect(factors).toHaveText(before)
      await expect(totals).toHaveText(scores)
      await expect(page.locator('body')).not.toContainText(/Stockfish/i)
      expect(external).toEqual([])
      await page.getByTitle('Import game').click()
      await page.locator('textarea').fill('1. f3 e5 2. g4')
      await page.locator('dialog .primary').click()
      await expect(page.getByLabel('Analysis engine')).toHaveCount(0)
      await page.getByText('Next moves', { exact: true }).click()
      await expect(page.locator('.pick').first()).toContainText('Qh4#')
      await toggle.click()
      await expect(totals.first()).toHaveText('−M1')
      await expect(totals.last()).toHaveText('—')
      await expect(check).not.toContainText('Qh4#')
      await check.locator('.staticFactors summary').click()
      await expect(factors.nth(7)).toHaveText('−0.12')
      expect(external).toEqual([])
      await expect(page.locator('.scale span')).toHaveText('M1')
    },
  )
}
test('Java candidates survive a verification outage', async ({ page }) => {
  let called = false
  await page.route('**/verify', (r) => {
    called = true
    return r.fulfill({ status: 503 })
  })
  await page.goto('/')
  await expect(page.locator('.pick')).toHaveCount(3)
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill('1. f3 e5 2. g4')
  await page.locator('dialog .primary').click()
  await expect(page.locator('.lastReview .positional')).toContainText('Qh4#')
  expect(called).toBe(true)
  await expect(page.locator('body')).not.toContainText(/Stockfish|verification unavailable/i)
})

for (const side of ['w', 'b']) {
  test('play as ' + side + ' against Java, pause for history, then review', async ({ page }) => {
    const browser = side === 'b'
    if (browser)
      await page.route('**/', async (route) => {
        const res = await route.fetch()
        await route.fulfill({
          response: res,
          body: (await res.text()).replace('<meta name=java>', ''),
        })
      })
    await page.goto('/')
    await page.getByTitle('New game').click()
    await page.getByLabel('Game mode').selectOption(side)
    await page.getByText('Start game').click()
    await expect(page.locator('.playMatch')).toBeVisible()
    await expect(page.locator('.scale')).not.toBeVisible()
    await expect(page.locator('.choices')).toHaveCount(0)
    if (side === 'w') {
      await page.locator('[data-square=e2]').click()
      await page.locator('[data-square=e4]').click()
    }
    await expect(page.locator('.playMatch')).toContainText('Your move')
    const moves = page.locator('.moves button')
    await expect(moves).toHaveCount(side === 'w' ? 2 : 1)
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.playMatch')).toContainText('Reviewing earlier moves')
    await page.getByText('Return to game', { exact: true }).click()
    await expect(page.locator('.playMatch')).toContainText('Your move')
    await page.getByText('Switch to analysis').click()
    await expect(page.locator('.scale')).toBeVisible()
    await expect(page.getByLabel('Analysis engine')).toHaveCount(0)
    await expect(moves).toHaveCount(side === 'w' ? 2 : 1)
  })
}
