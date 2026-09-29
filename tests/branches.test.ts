import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { convergence, blockade, missedPiece, retryReply } from '../src/branches'
import { recaptureLesson, refutedRecapture } from '../src/deflection'
import { study } from '../src/game'
import { planFor } from '../src/position'
import { comparison } from '../src/counterfactual'
function path(fen: string, san: string) {
  const b = new Chess(fen)
  return san.split(' ').map((m) => b.move(m, { strict: true }))
}
test('compare equivalent move orders without inventing an advantage', () => {
  const a = study('Nf3 d5 d4 Nc6').moves,
    b = study('d4 d5 Nf3 Nc6').moves
  assert.match(convergence(a, b)!, /transpose/)
  const line = (pv: Move[]) => ({
    pv,
    amount: 0,
    depth: 10,
    type: 'cp',
    score: '0.00',
    terms: [0, 18, 0, 0, 0, 0, 0],
    beforeTerms: [0, 0, 0, 0, 0, 0, 0],
  })
  const pair = comparison(a[0], [line(a), line(b)])!
  assert.equal(pair.main, undefined)
  assert.match(pair.explanation!, /transpose/)
  assert.equal(convergence(a, b.slice(0, 2)), undefined)
  assert.equal(convergence(a, study('d4 d5 c4').moves), undefined)
})
test('the king must actually reach the square in front of the passer', () => {
  const fen = '8/6k1/1pr1P1p1/3p1p1p/pP1P3P/P2r4/R3R1K1/8 b - - 0 33'
  const better = path(fen, 'Kf8 e7+ Ke8')
  const played = path(fen, 'Rxd4 e7 Rg4+')
  assert.match(blockade(better, played)!, /e7.*g7.*e8.*Ke8.*blocks promotion/)
  assert.equal(blockade(better.slice(0, 2), played), undefined)
  assert.equal(blockade(better, path(fen, 'Rxd4 Re3')), undefined)
})
test('the only recapture permits a discovered check winning a rook after all six replies', () => {
  const fen = 'r7/p1pk3N/1p1p2p1/4b3/7P/1P1KR1P1/P1P2r2/3R4 w - - 1 27'
  const moves = path(fen, 'Rxe5 Kc6 Re3')
  const result = refutedRecapture(moves[0], moves[1])!
  assert.equal(result.check.san, 'Ke3+')
  assert.equal(result.target, 'f2')
  assert.equal(result.proof.length, 6)
  assert.ok(result.proof.some(([move, win]) => move.san === 'Rd2' && win.to === 'd2'))
  for (const [, win] of result.proof) assert.equal(win.captured, 'r')
  assert.match(recaptureLesson(moves[0], moves[1])!, /dxe5.*Ke3\+.*rook on d1.*rook on f2/)
  assert.match(planFor(moves, 0)!.detail, /Kxf2/)
  const changed = new Chess(fen)
  changed.remove('d1')
  assert.equal(refutedRecapture(changed.move('Rxe5')), undefined)
  const defended = path('r4r2/p1pk3N/1p1p2p1/4b3/7P/1P1KR1P1/P1P5/3R4 b - - 0 26', 'Rf5 Rxe5')
  assert.equal(refutedRecapture(defended[1]), undefined)
})
test('missing an immediate piece capture needs an actual gain', () => {
  const fen = 'rn2kb1r/pbpp1p1p/1p2p3/6qp/3PP1B1/P1N2N2/1PP2PPP/R2QK2R b KQkq - 1 8'
  const [m, ...line] = path(fen, 'Qg6 Ne5 Qg7 Bxh5')
  const alt = path(fen, 'Qxg4 O-O Rg8')
  assert.match(missedPiece(m, line, alt)!, /Qxg4.*bishop on g4.*no legal recapture/)
  assert.equal(missedPiece(m, line, alt.slice(0, 1)), undefined)
})
test('replaying the same reply must be legal and lead to a new material threat', () => {
  const fen = '6k1/5pp1/8/7q/8/2N5/PPP5/6K1 w - - 0 1'
  const better = path(fen, 'Ne4 Qf3')
  const weak = path(fen, 'a3 g6')
  assert.equal(retryReply(better, weak), undefined)
  const threat = path('6k1/5pp1/8/6q1/8/2N5/PPP5/7K w - - 0 1', 'Ne4 Qe5')
  const other = path(threat[0].before, 'a3 f6')
  assert.equal(retryReply(threat, other), undefined)
  const loose = path(threat[0].before, 'a3 f5')
  assert.match(retryReply(threat, loose)!, /Ne4.*Nxg5.*queen on g5/)
})

import { guardFork } from '../src/branches'
import { compareExchanges } from '../src/opportunity'
test('explain why the fork square became safe, even when the fork gives check', () => {
  for (const [fen, move, fork, best] of [
    ['r3kb1r/pp1bnppp/1q2p3/2ppPnN1/5PB1/2PP3P/PP4K1/RNBQ1R2 w kq - 5 14', 'Nd2', 'Ne3+', 'a4'],
    ['2r2rk1/pp2bppp/1qb1p3/3pPn2/1P1P1P2/P1N2N2/6PP/R1BQ1RK1 w - - 1 14', 'Bb2', 'Ne3', 'g4'],
  ]) {
    const [a, f] = path(fen, move + ' ' + fork),
      b = path(fen, best)[0]
    const explanation = guardFork(a, f, b)
    if (move === 'Bb2') assert.match(explanation!, /bishop.*c1.*guarded e3.*Bxe3/)
    else assert.match(explanation!, /Nd2 blocks the bishop on c1.*e3.*Bxe3/)
    assert.equal(guardFork(a, f, a), undefined)
  }
})
test('count material through an intermediate check before recapturing', () => {
  const fen = '2rq1rk1/pb1n1ppN/3bp3/1pp5/3P2n1/P1NBP3/1PQ2PPP/R1B2RK1 w - - 1 14'
  const [m, ...line] = path(fen, 'f4 cxd4 h3 dxc3 hxg4')
  const best = path(fen, 'Nxf8 Bxh2+ Kh1 Nxf8 f3')
  assert.match(
    compareExchanges(m, line, best)!,
    /taking the rook on f8.*insert Bxh2\+.*Nxf8.*trades a pawn and a knight for a rook/,
  )
  assert.equal(compareExchanges(m, line, best.slice(0, 3)), undefined)
})

import { castleTiming, isolatedTarget } from '../src/branches'
test('the same defense must actually prevent castling in the other line', () => {
  const b = study('e4 e5 Nf3 Nc6').moves.at(-1)!.after
  const strong = path(b, 'Bc4 Nf6 O-O')
  assert.match(
    castleTiming(strong, path(b, 'Nc3 Nf6'))!,
    /clears f1.*castle kingside.*bishop still occupies f1/,
  )
  assert.equal(castleTiming(strong, path(b, 'Bb5 Nf6')), undefined)
  assert.equal(castleTiming(strong.slice(0, 2), path(b, 'Nc3 Nf6')), undefined)
})
test('connect a newly isolated pawn to a concrete attack, avoiding static penalties', () => {
  const fen = 'r3k3/8/4p3/3p4/2P5/8/1P6/4K3 w - - 0 1'
  const strong = path(fen, 'c5 Rd8')
  assert.match(isolatedTarget(strong, path(fen, 'cxd5 Rd8'))!, /pawn on d5 is isolated.*Rd8.*rook/)
  assert.equal(isolatedTarget(strong, path(fen, 'cxd5 Ra6')), undefined)
  assert.equal(isolatedTarget(strong, path(fen, 'cxd5 exd5')), undefined)
})

import { evidence } from '../src/counterfactual'
test('king safety names the attack or the piece shutting the line', () => {
  const [attack, defense] = path('6k1/6pp/8/8/8/3B4/8/6K1 w - - 0 1', 'Bc4+ Kh8')
  const g = [0, 0, 0, 0, 0, 0, 0],
    h = [0, 0, 0, 0, 0, 25, 0]
  assert.match(evidence(attack, g, h)!.fact, /bishop to c4.*king on g8/)
  const [block] = path(attack.after, 'Kf8')
  assert.equal(evidence(block, h, g), undefined)
  assert.equal(evidence(defense, h, g), undefined)
})
