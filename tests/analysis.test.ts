import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { study, explain, reviewText, parseLine, type Line } from '../src/analysis'
import { assess } from '../src/verdict'

const demo = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5'
function line(pgn: string, score: number): Line {
  const moves = study(pgn).moves
  return { pv: moves, score: String(score / 100), type: 'cp', depth: 14, amount: score }
}
test('supports a central pawn break and identifies real targets', () => {
  const pv = study(demo + ' 4. c3 Nf6 5. d4').moves.slice(6)
  assert.match(explain(pv), /supports d4.*Nf6.*bishop on c5.*pawn on e5/)
  assert.doesNotMatch(explain(pv.slice(0, 2)), /After Nf6, d4/)
})
test('explains the actual exchange before discussing incidental pressure', () => {
  const game = new Chess()
  game.loadPgn(demo + ' 4. d4')
  const reply = parseLine('info depth 14 multipv 1 score cp 132 pv c5d4 f3d4 c6d4', game.fen())
  const best = line(demo + ' 4. c3', 40)
  best.pv = best.pv.slice(6)
  const text = reviewText(game.history({ verbose: true }).at(-1)!, [best], reply, game)
  assert.match(text, /Bxd4.*Nxd4/)
  assert.doesNotMatch(text, /pin|b2/)
})
test('a check with a hanging queen is explained from the mover’s perspective', () => {
  const game = new Chess()
  game.loadPgn('1. e4 e5 2. Qh5 Nc6 3. Qxe5+')
  const reply = parseLine('info depth 14 multipv 1 score cp 665 pv c6e5 g1f3', game.fen())
  const best = line('1. e4 e5 2. Qh5 Nc6 3. Bc4', -20)
  best.pv = best.pv.slice(4)
  const move = game.history({ verbose: true }).at(-1)!
  assert.equal(assess(move, [best], reply, game).label, 'Blunder')
  assert.match(
    reviewText(move, [best], reply, game),
    /queen.*e5.*Nxe5.*cannot immediately recapture/,
  )
})
test('the side to move changes the sign of a UCI evaluation', () => {
  const game = new Chess()
  game.move('e4')
  assert.equal(parseLine('info depth 12 multipv 1 score cp -43 pv e7e5', game.fen()).amount, 43)
})
test('an immediate mate explains a legal defense in the better line', () => {
  const game = new Chess()
  game.loadPgn('1. f3 e5 2. g4')
  const best = line('1. f3 e5 2. e4', -60)
  best.pv = best.pv.slice(2)
  const reply = parseLine('info depth 14 multipv 1 score mate 1 pv d8h4', game.fen())
  assert.match(
    reviewText(game.history({ verbose: true }).at(-1)!, [best], reply, game),
    /Qh4#.*e4.*Qh4\+.*g3/,
  )
})
