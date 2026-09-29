import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { pawnDecision, pawnOutcome } from '../src/kpk'
import { describeMove } from '../src/describeMove'
import { comparison } from '../src/counterfactual'
import { decision } from '../src/decision'
import type { Line } from '../src/game'

test('one king move wins, pushing instead lets the defender draw with Kd8', () => {
  const fen = '4k3/8/3K4/4P3/8/8/8/8 w - - 0 1'
  const board = new Chess(fen)
  const good = board.move('Ke6')
  assert.equal(decision([good], board, []).grade.label, 'Great move')
  const report = describeMove({ root: good, pv: [] })
  assert.match(report.follow!, /e6 would leave a draw.*Kd8/)
  board.undo()
  const bad = board.move('e6')
  assert.equal(decision([bad], board, []).grade.label, 'Blunder')
  assert.match(describeMove({ root: bad, pv: [] }).why, /draw.*Kd8.*White to move/)
  assert.equal(pawnOutcome(fen.replace('0 1', '93 1')), undefined)
  assert.equal(pawnOutcome(new Chess().fen()), undefined)
})
test('the defender can also spoil a draw, including with reversed colors', () => {
  const board = new Chess('8/8/8/8/8/3pk3/8/3K4 w - - 0 1')
  assert.equal(pawnOutcome(board.fen()), 'draw')
  const mistake = board.move('Kc1')
  assert.equal(pawnOutcome(board.fen()), 'b')
  assert.match(pawnDecision(mistake)!.why, /a draw into a win for Black/)
})
test('a rook promotion avoids stalemate, but sometimes even a rook stalemates', () => {
  const fen = '8/k1P5/2K5/8/8/8/8/8 w - - 0 1'
  const queen = new Chess(fen).move('c8=Q')
  assert.match(pawnDecision(queen)!.follow!, /c8=R keeps a win/)
  assert.match(pawnDecision(new Chess(fen).move('c8=R'))!.follow!, /c8=Q would stalemate/)
  const both = '8/1P6/8/8/8/K7/8/k7 w - - 0 1'
  for (const p of ['Q', 'R'])
    assert.match(pawnDecision(new Chess(both).move('b8=' + p))!.why, /stalemate/)
})
function line(fen: string, moves: string, amount: number): Line {
  const b = new Chess(fen)
  return {
    pv: moves.split(' ').map((m) => b.move(m)),
    engine: 'SimpleFish',
    score: String(amount),
    type: 'cp',
    amount,
    depth: 9,
  }
}
test('a quiet knight jump fails on the other board because a pawn can take it', () => {
  const fen = '6k1/8/5n2/8/8/8/2P4P/6K1 w - - 0 1'
  const a = line(fen, 'c4 Kf7', 50)
  const b = line(fen, 'h3 Nd5', -100)
  assert.match(
    comparison(a.pv[0], [a, b])!.explanation!,
    /h3.*Nd5.*c4.*cxd5.*without an immediate recapture/,
  )
})
test('do not call a swap settled while the last pawn can still be recaptured', () => {
  for (const defended of [false, true]) {
    const fen = '6k1/8/8/2p5/3n4/' + (defended ? '2P5' : '8') + '/7P/3R2K1 w - - 0 1'
    const a = line(fen, 'h3 Kf7', 10)
    const b = line(fen, 'Rxd4 cxd4', -200)
    const text = comparison(a.pv[0], [a, b])!.explanation ?? ''
    assert.equal(text.includes('Black wins the exchange'), !defended, text)
  }
})
test('Carlsen–Nepomniachtchi 40.Nxe4 deflects the queen only on acceptance', () => {
  const b = new Chess('8/5pk1/5p2/2N4p/pq2p2P/b3P1P1/R2R1P1K/8 w - - 0 40')
  const root = b.move('Nxe4')
  const accepted = line(root.after, 'Qxe4 Rxa3 Qb4 Rda2 Kg6 Rxa4', 0).pv
  const pv = line(root.after, 'Qb3 Rac2', 0).pv
  const story = describeMove({ root, pv, offer: accepted[0], accepted })
  assert.match(story.why, /queen on b4.*bishop on a3.*Qxe4.*Rxa3.*pawn ahead/)
  assert.match(story.follow!, /Qb3.*Rxa3.*Qxa3/)
})
