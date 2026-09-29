import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'

const request = (path, body) =>
  fetch('http://127.0.0.1:' + (process.env.TEST_PORT || 8080) + path, {
    method: 'POST',
    body,
  })
test('critical move verification returns a category and never any lines', async () => {
  const result = await request('/verify', 'f2f3 e7e5 g2g4')
  assert.equal(result.status, 200)
  assert.equal(await result.text(), 'allows-mate')
  assert.equal((await request('/analysis', 'e2e4')).status, 404)
  assert.equal((await request('/stockfish-18-lite-single.wasm', '')).status, 404)
})
test('rejects illegal and injected histories', async () => {
  for (const body of ['e2e5', 'e2e4\nquit', 'a1a1', '', 'e2e4q'])
    assert.equal((await request('/verify', body)).status, 400)
})
test('simultaneous checks return the result of the correct game', async () => {
  const response = await Promise.all(
    ['e2e4', 'f2f3 e7e5 g2g4'].map(async (body) => (await request('/verify', body)).text()),
  )
  assert.deepEqual(response, ['sound', 'allows-mate'])
})
import { planFor } from './src/position.ts'
import { motifs } from './src/ideas.ts'
for (const [name, fen, variation] of [
  ['Fork', 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['Nc7+']],
  ['Pin', '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', ['Bb5']],
  ['Skewer', '4q3/8/2k5/8/8/8/8/5BK1 w - - 0 1', ['Bb5+']],
  ['Discovered attack', '4k3/8/8/8/8/8/4B3/4R1K1 w - - 0 1', ['Bc4+']],
  ['Overloaded defender', '1r1q3k/3r4/8/8/8/8/8/1R1R2K1 w - - 0 1', ['Rxd7', 'Qxd7', 'Rxb8+']],
]) {
  test(name, () => {
    const board = new Chess(fen)
    const patterns = motifs(variation.map((san) => board.move(san)))
    assert.ok(
      patterns.some((motif) => motif.name === name),
      JSON.stringify(patterns),
    )
  })
}
test('a plan under check must first address the check', () => {
  const board = new Chess()
  board.loadPgn('1. e4 d5 2. Bb5+')
  assert.equal(planFor([board.move('c6')], 0).theme, 'evasion')
})
test('an unconfirmed deflection is not an overload', () => {
  const board = new Chess('1r1q3k/3r4/8/8/8/8/8/1R1R2K1 w - - 0 1')
  assert.ok(!motifs([board.move('Rxd7')]).some((motif) => motif.name === 'Overloaded defender'))
})
