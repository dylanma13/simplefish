import { Chess } from 'chess.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLine, pawnScore, study } from '../src/game'
import { evaluationScores } from '../src/evaluation'
import { materialResult } from '../src/materialResult'
import { describeMove } from '../src/describeMove'
import { planFor } from '../src/position'
import { pressureIdea } from '../src/pressure'
import { captureRoute, turningPoint } from '../src/turningPoint'
import { costlyRecapture } from '../src/exchanges'

function variation(fen: string, moves: string) {
  const board = new Chess(fen)
  return moves.split(' ').map((m) => board.move(m))
}
const attack = '2bqnrk1/5p1p/5PpQ/3pP1P1/2pP4/1pP3N1/6BP/5RK1 b - - 3 26'
const club = 'rnb1kb1r/ppp2ppp/5n2/3pp1q1/8/1P2P1P1/PBPP1P1P/RN1QKBNR w KQkq - 1 5'
test('a synthetic +0.69 snapshot and −2.00 Black search use the same perspective', () => {
  const fen = study('1. e4 e5 2. Qh5 Nc6 3. Qxe5+').moves.at(-1)!.after
  const line = {
    ...parseLine('info depth 12 score cp 200 pv c6e5', fen),
    beforeTerms: [100, 0, 0, 0, 0, 0, -19],
  }
  const { snapshot, adjustment, tempo } = evaluationScores(line)!
  assert.equal(tempo, -12)
  assert.equal(pawnScore(snapshot), '+0.69')
  assert.equal(line.score, '−2.00')
  assert.equal(pawnScore(adjustment!), '−2.69')
  assert.match(planFor(line.pv, 0)!.detail, /queen/)
  assert.equal(evaluationScores({ ...line, depth: 0 })?.adjustment, undefined)
  assert.equal(evaluationScores({ ...line, beforeTerms: undefined }), undefined)
})
test('mate, zero and missing data avoid bogus pawn adjustments', () => {
  const fen = study('1.f3 e5 2.g4').moves.at(-1)!.after
  const mate = {
    ...parseLine('info depth 4 score mate 1 pv d8h4', fen),
    beforeTerms: [12, 0, 0, 0, 0, 0, 0],
  }
  assert.equal(evaluationScores(mate)?.adjustment, undefined)
  assert.match(planFor(mate.pv, 0)!.detail, /Qh4#/)
  const equal = {
    ...parseLine('info depth 4 score cp 0 pv d7d5', fen),
    beforeTerms: mate.beforeTerms,
  }
  assert.equal(evaluationScores(equal)?.adjustment, 0)
  assert.equal(equal.score, '0.00')
  assert.equal(evaluationScores({ ...equal, pv: [] }), undefined)
})
test('score gap follows the fork through the delayed capture', () => {
  const moves = study('1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d6 5.Nxf7 Bg4 6.f3 Qd7 7.Nxh8').moves
  const pv = moves.slice(8)
  const line = {
    pv,
    score: '+3.19',
    amount: 319,
    type: 'cp',
    depth: 15,
    beforeTerms: [0, 0, 0, 0, 0, 0, -11],
  }
  assert.equal(evaluationScores(line)?.adjustment, 318)
  assert.match(planFor(line.pv, 0)!.detail, /fork.*queen.*rook.*Nxh8/i)
  assert.equal(materialResult([pv[0], pv[3]]), undefined)
})
test('count the entire exchange, excluding unresolved recaptures and broken lines', () => {
  const path = study('1.e4 d5 2.exd5 Qxd5').moves.slice(2)
  assert.equal(materialResult(path.slice(0, 1)), undefined)
  assert.equal(materialResult(path), undefined)
  assert.equal(materialResult([path[1], path[0]]), undefined)
  const ep = study('1.e4 a6 2.e5 d5 3.exd6').moves.slice(-1)
  assert.equal(materialResult(ep), undefined)
  const promotion = variation('8/P7/1K6/8/8/8/5k2/8 w - - 0 1', 'a8=Q')
  assert.equal(materialResult(promotion)?.net, 8)
})
test('a queen maneuver backs a promotion and the recapture after the new queen falls', () => {
  const pv = variation(attack, 'Qa5 Ne2 b2 Bh3 Qa2 Bxc8 b1=Q Rxb1 Qxb1+')
  const plan = planFor(pv, 0)!
  assert.match(plan.detail, /d8 through a5 to a2.*b1=Q.*Rxb1.*Qxb1\+/)
  assert.doesNotMatch(planFor(pv.slice(0, 3), 0)!.detail, /Qa2|Qxb1/)
})
test('when the opposing side benefits, explain the response to the first move', () => {
  const pv = variation(variation(attack, 'b2')[0].after, 'Qh4 Qa5 Qf4 Be6 Qd2 Qa1')
  assert.match(planFor(pv, 1)!.detail, /Qa5.*Qa1.*b1=Q.*Qxb1/)
})
test('identify a helper and test a capture of the advancing passed pawn', () => {
  const pv = variation(
    '1r3n1k/r3q1p1/7p/p1p1Pp2/2Bp4/1P5Q/P5PP/2R2RK1 w - - 0 27',
    'Qxf5 a4 e6 Qg5',
  )
  assert.match(planFor(pv, 0)!.detail, /Qxf5.*covers e6.*passed pawn.*Nxe6.*Qxe6/)
})
test('a retreating defender can still recapture at too high a price', () => {
  const pv = variation(club, 'Nf3 Qf5 Nxe5 Be7')
  assert.match(costlyRecapture(pv[2])!.why, /Qxe5.*Bxe5.*queen/)
  const pressure = pressureIdea(pv)!
  assert.match(pressure.follow, /still guards e5.*Qxe5.*Bxe5/)
  assert.doesNotMatch(pressure.follow, /defender gone/)
  const [root, ...played] = variation(club, 'Bh3 Bxh3 Nxh3 Qf5')
  assert.match(
    turningPoint(root, played, pv)!,
    /trade.*even.*Nf3.*threatening Nxg5.*Nxe5.*Qxe5.*Bxe5/,
  )
})
test('a bishop can sweep up a pawn chain, but a different push saves a target', () => {
  const fen = '5k2/pp4p1/2p3K1/6p1/3PP3/2P4P/PP4P1/2b5 w - - 1 32'
  const [root, ...played] = variation(fen, 'e5 Bxb2 Kxg5 Bxc3 Kf5 Bxd4')
  const better = variation(fen, 'd5 Bxb2 c4 g4')
  assert.match(turningPoint(root, played, better)!, /Bxb2.*Bxc3.*b2–c3–d4.*c4.*leaves c3/)
  assert.equal(captureRoute(played.slice(0, 2)), undefined)
  assert.equal(captureRoute([played[0], ...better.slice(2)]), undefined)
})
test('the king attack takes precedence over a temporary material deficit', () => {
  const pv = variation(
    'r3r1k1/pp1q1pp1/2pbb1n1/3p3p/3P4/2N1BP1P/PPP3PN/R2QR1K1 b - - 0 16',
    'Bxh3 gxh3 Nh4 Ng4 hxg4 fxg4 Re6 Bf2 Rh6',
  )
  const report = describeMove({ root: pv[0], pv: pv.slice(1), offer: pv[1] })
  assert.match(report.why + ' ' + report.follow, /gxh3.*Nh4.*Qxh3.*Qg2#.*Ng4.*Rh6/)
})

import { positions } from './positions'
import { consequence } from '../src/opportunity'
test('a queen trade in the Ding game responds to the selected defense', () => {
  const g = positions[0]
  const plan = planFor([g.history.at(-1)!, ...g.paths[3].moves], 0)!
  assert.match(plan.detail, /Qg5.*queen trade.*Qxg5 hxg5.*Ng6\+/)
  assert.doesNotMatch(planFor([g.history.at(-1)!, ...g.paths[0].moves], 0)!.detail, /Qg5/)
})
test('distinguish conceding the bishop pair from giving a bishop for a pawn', () => {
  const even = 'r1b2rk1/1p3pp1/p1pq1n1p/4b3/4P3/P1N2B2/1PPBQPP1/2RR3K b - - 0 16'
  const [m, ...pv] = variation(even, 'Bxc3 Bxc3 Qe7')
  assert.match(
    turningPoint(m, pv, variation(even, 'Qe7 Kg1'))!,
    /bishop for a knight.*White.*both bishops.*knight on f6.*Qe7/,
  )
  const bad = 'r4rk1/ppp2ppp/2n2n2/3pp1q1/1b6/1PP1P1PB/PB1PKPQP/RN5R b - - 0 10'
  const [take, ...line] = variation(bad, 'Bxc3 Nxc3 d4')
  assert.match(turningPoint(take, line, variation(bad, 'Be7 c4'))!, /Nxc3.*bishop for a pawn.*Be7/)
})
test('trace a hanging bishop beyond the even trade on c8', () => {
  const fen = 'r1b1k2r/ppp2ppp/2n2n2/3pp1q1/1b6/1PP1PQPB/PB1P1P1P/RN2K1NR b KQkq - 0 7'
  const [root, ...line] = variation(fen, 'O-O Bxc8 Rfxc8 h4 Qg6 cxb4')
  assert.match(
    consequence(root, line, variation(fen, 'Bd6 Bxc8 Rxc8'))!,
    /even.*bishop on b4.*cxb4.*only recovers a pawn.*Bd6/,
  )
})
