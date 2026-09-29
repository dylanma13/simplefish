import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { blockedCapture, compareExchanges, missedTactic } from '../src/opportunity'
import { lesson } from '../src/lesson'
function moves(fen: string, line: string) {
  const board = new Chess(fen)
  return line.split(' ').map((token) => board.move(token, { strict: true }))
}
test('two checks have different payoffs, so explain the missed fork', () => {
  const fen = 'r3k2r/p4p2/2p2p1p/4pb2/4N3/2PPbP2/PP4PP/R3K1NR w KQkq - 0 15'
  const [root, ...pv] = moves(fen, 'Nxf6+ Ke7 Ne4')
  const better = moves(fen, 'Nd6+ Kd7 Nxf5')
  assert.match(
    missedTactic(root, pv, better)!,
    /Nd6\+.*forks the king on e8 and the bishop on f5.*Nxf5/,
  )
  assert.equal(missedTactic(root, pv, better.slice(0, 2)), undefined)
  const common = { depth: 12, amount: 0, score: '0.00', type: 'cp' }
  assert.match(
    lesson(root, pv, '', {
      previous: [{ ...common, pv: better }],
      after: { ...common, pv },
      grade: { tone: 'bad', label: 'Blunder' },
    }),
    /forks/,
  )
})
test('blocking a bishop diagonal is verified by removing just the knight', () => {
  const fen = 'rnbkq1nr/pppp2bp/4p3/5p2/8/BP1B1Q2/P1PP1PPP/RN2K1NR w - - 2 9'
  const [root, reply] = moves(fen, 'Qh3 Bxa1')
  assert.match(blockedCapture(root, reply, moves(fen, 'Nc3')[0])!, /knight on c3.*g7 to a1/)
  assert.equal(blockedCapture(root, reply, moves(fen, 'Ne2')[0]), undefined)
})
test('a three-square capture sequence is compared from the right perspective', () => {
  const fen = 'r1b2rk1/ppp2ppp/2n2n2/3pp1q1/1b6/1PP1PQPB/PB1PNP1P/RN2K2R b KQ - 2 8'
  const [root, ...pv] = moves(fen, 'Bg4 Bxg4 Nxg4 cxb4 Nxb4 h4')
  const better = moves(fen, 'Bxh3 cxb4 Nxb4 Kd1')
  assert.match(compareExchanges(root, pv, better)!, /costs Black.*2 points.*Bxh3/)
  assert.equal(compareExchanges(root, pv.slice(0, 3), better), undefined)
  assert.equal(compareExchanges(root, pv, [better[0], ...pv]), undefined)
})

import { verifyChoice } from '../engine/reference-tools'
import { missedWindow } from '../src/opportunity'
import type { Line } from '../src/game'
test('a capture disappears when the target moves away, not after an unrelated move', () => {
  const fen = '6k1/7p/8/8/3n4/8/7P/3R2K1 w - - 0 1'
  const [root, reply] = moves(fen, 'h3 Nc6')
  const better = moves(fen, 'Rxd4')[0]
  assert.match(missedWindow(root, reply, better)!, /Rxd4.*h3.*Nc6/)
  assert.equal(missedWindow(root, moves(fen, 'h3 h6')[1], better), undefined)
})
test('a verifier can explain an alternative without assigning it the Java score', () => {
  const fen = 'r3k2r/p4p2/2p2p1p/4pb2/4N3/2PPbP2/PP4PP/R3K1NR w KQkq - 0 15'
  const best: Line = {
    pv: moves(fen, 'Nd6+ Kd7 Nxf5'),
    depth: 14,
    type: 'cp',
    score: '+2.10',
    amount: 210,
  }
  const other: Line = { ...best, pv: moves(fen, 'Nxf6+ Ke7 Ne4'), score: '0', amount: 0 }
  const local: Line = { ...other, engine: 'SimpleFish', pv: moves(fen, 'Nxf6+ Kd8'), amount: 700 }
  const result = verifyChoice(local, [best, other])!
  assert.match(result.difference!, /forks/)
  assert.match(result.divergence!, /Stockfish looks at Ke7 and SimpleFish at Kd8/)
  assert.equal(verifyChoice(local, [best])?.replyLine, undefined)
  assert.equal(verifyChoice(local, [best, { ...other, depth: 11 }])?.difference, undefined)
  assert.equal(verifyChoice(local, [best, local]), undefined)
  assert.equal(verifyChoice(local, [{ ...best, pv: moves(fen, 'Nd6+ Kd7').slice(1) }]), undefined)
})
test('agreeing on a first move can still hide a different defense', () => {
  const fen = new Chess().fen()
  const reference: Line = {
    pv: moves(fen, 'e4 c5 Nf3'),
    depth: 13,
    type: 'cp',
    amount: 30,
    score: '+0.30',
  }
  const local: Line = { ...reference, engine: 'SimpleFish', pv: moves(fen, 'e4 e5 Nf3') }
  const review = verifyChoice(local, [reference])!
  assert.equal(review.agreed, true)
  assert.match(review.divergence!, /Stockfish looks at c5 and SimpleFish at e5/)
  assert.equal(review.replyLine, undefined)
  assert.equal(review.difference, undefined)
  assert.equal(verifyChoice({ ...local, pv: reference.pv }, [reference]), undefined)
  assert.equal(verifyChoice({ ...local, pv: local.pv.slice(0, 1) }, [reference]), undefined)
})
