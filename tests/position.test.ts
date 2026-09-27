import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { study } from '../src/analysis.ts'
import { positionalIdea, overview, strategy } from '../src/position.ts'

test('the opening plan is supported by a continuation for each side', () => {
  const pv = study('1.e4 e6 2.d4 d5 3.e5 c5').moves
  const lines = [{ pv, amount: 30, score: '+0.30', type: 'cp', depth: 14 }]
  assert.match(positionalIdea(pv), /two-pawn center/)
  assert.doesNotMatch(positionalIdea(pv.slice(0, 2)), /two-pawn center/)
  assert.match(strategy(lines, 0), /d4/)
  assert.match(strategy(lines, 1), /d5/)
})
test('identifies a passed pawn and its location', () => {
  const game = new Chess('4k3/8/8/3P4/8/8/4K3/8 w - - 0 1')
  assert.match(overview(game), /passed pawn on d5/)
  assert.match(positionalIdea([game.move('d6')]), /passed pawn on d6/)
})
test('a rook can take an open file and an isolated pawn is vulnerable', () => {
  const game = new Chess('4k3/p7/8/8/8/P7/8/R3K3 w - - 0 1')
  assert.match(overview(game), /isolated pawn on a3/)
  assert.match(positionalIdea([game.move('Rc1')]), /open c-file/)
})
test('unknown players do not inherit black from another game', () => {
  const pgn = '[White "Player"]\n[Black "Rival"]\n\n1. e4'
  assert.equal(study(pgn, 'Other').bottom, undefined)
  assert.equal(study(pgn, 'rIvAl').bottom, 'b')
  assert.equal(study(pgn, 'PLAYER').bottom, 'w')
})
