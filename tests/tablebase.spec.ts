import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { games } from './ten-games'
import { study, notation } from '../src/game'

test('endgame lookup sends a position only on demand and clears on navigation', async ({
  page,
}) => {
  const moves = study(games[7].pgn).moves.slice(0, 260)
  const m = moves.at(-1)!
  let requests: URL[] = []
  await page.route('https://tablebase.lichess.ovh/**', async (route) => {
    requests.push(new URL(route.request().url()))
    const moves = new Chess(m.before)
      .moves({ verbose: true })
      .map((t) => ({
        uci: t.lan,
        category: ['Qc2', 'Qb1'].includes(t.san) ? 'draw' : 'win',
        dtz: 5,
      }))
    await route.fulfill({ json: { category: 'draw', dtz: 0, moves } })
  })
  await page.goto('/')
  await page.getByTitle('Import game').click()
  await page.locator('textarea').fill(notation(moves, moves.length))
  await page.locator('dialog .primary').click()
  await page.getByText('Last move', { exact: true }).click()
  const check = page.getByRole('button', { name: 'Check tablebase' })
  await expect(check).toBeVisible()
  expect(requests).toHaveLength(0)
  await check.click()
  await expect(page.locator('.tablebase')).toContainText('Qe6 changes a draw into a win for White')
  expect(requests).toHaveLength(1)
  expect([...requests[0].searchParams]).toEqual([['fen', m.before]])
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.tablebase')).not.toContainText('Qe6 changes')
})
