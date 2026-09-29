import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { positions } from './positions.ts'
import { connection, escapes, evidence, offer, judgement } from '../src/depth.ts'
import { iterations } from '../engine/reference-tools'
import { parseLine, replay } from '../src/analysis.ts'

const [ding, legal, opera, fried] = positions

test('all 11 study branches replay legally with exact SAN and no moves after game over', () => {
  let count = 0
  for (const lesson of positions) {
    for (const path of lesson.paths) {
      count++
      const g = replay(lesson.history)
      for (const move of path.moves) {
        assert.equal(g.isGameOver(), false)
        assert.equal(g.fen(), move.before)
        assert.equal(g.move(move).san, move.san)
      }
    }
  }
  assert.equal(count, 11)
})
test('Ding game 6 ends at 44.Qf7, the d5 pawn denies the only escape in the illustrative finish', () => {
  const root = ding.history.at(-1)!
  assert.equal(root.after, '5r1k/R3N1p1/5p1p/3P3P/8/p1P3Q1/5PPK/1bq5 b - - 0 41')
  const [net, h7, promote, trade, early] = ding.paths
  assert.equal(net.moves[5].san, 'Qf7')
  assert.equal(new Chess(net.moves[5].after).isGameOver(), false)
  const end = new Chess(net.moves.at(-1)!.after)
  assert.ok(end.isCheckmate())
  assert.equal(escapes(root, net.moves)?.square, 'e6')
  end.remove('d5')
  end.put({ color: 'w', type: 'p' }, 'd4')
  assert.deepEqual(end.moves(), ['Ke6'])
  assert.deepEqual(new Chess(net.moves[9].after).moves().sort(), ['Kf7', 'Kh7'])
  assert.ok(new Chess(h7.moves.at(-1)!.after).isCheckmate())
  assert.equal(escapes(root, h7.moves), undefined)
  assert.ok(new Chess(promote.moves.at(-1)!.before).moves().includes('Qxa8'))
  const board = new Chess(promote.moves[6].after)
  for (const m of ['Rxa1', 'Ba2', 'Rxc1']) assert.ok(board.move(m))
  assert.equal(trade.moves[3].san, 'Ng6+')
  assert.equal(early.moves.at(-1)!.san, 'Qxg7#')
})
test('the queen offer in Légal’s trap is a discovered attack and can be declined', () => {
  const root = legal.history.at(-1)!
  assert.equal(offer(root, new Chess(root.after).moves({ verbose: true }))?.san, 'Bxd1')
  assert.ok(new Chess(legal.paths[0].moves.at(-1)!.after).isCheckmate())
  assert.ok(!new Chess(legal.paths[1].moves.at(-1)!.after).isGameOver())
  assert.equal(legal.paths[1].moves.at(-1)!.san, 'Qxh5')
})
test('Opera Game has one reply, a cleared file and a defended mating rook', () => {
  const r = opera.history.at(-1)!
  assert.deepEqual(new Chess(r.after).moves(), ['Nxb8'])
  const proof = evidence(r, opera.paths[0].moves).join(' ')
  assert.match(proof, /clears d7/)
  assert.match(proof, /bishop on g5 protects d8/)
  assert.match(proof, /checkmate/)
})
test('Fried Liver has compensation and a fork, no claim of forced mate', () => {
  const root = fried.history.at(-1)!
  assert.equal(offer(root, new Chess(root.after).moves({ verbose: true }))?.san, 'Kxf7')
  const [main, retreat, decline] = fried.paths
  assert.deepEqual(new Chess(main.moves.at(-1)!.after).attackers('d5', 'w').sort(), [
    'c3',
    'c4',
    'f3',
  ])
  assert.match(evidence(root, main.moves).join(' '), /Black gains about 2/)
  assert.equal(retreat.moves.at(-1)!.san, 'Bxd5')
  assert.equal(decline.moves.at(-1)!.san, 'Nxh8')
})
test('a partial depth or score bound cannot overwrite a complete MultiPV comparison', () => {
  const batch = iterations(2)
  const info = (d: number, r: number) =>
    'info depth ' + d + ' seldepth 13 multipv ' + r + ' score cp 28 nodes 5 pv e2e4'
  batch.add(info(11, 1))
  batch.add(info(11, 2))
  batch.add(info(12, 1))
  batch.add(info(12, 2).replace('nodes', 'upperbound nodes'))
  assert.deepEqual(batch.result(), [info(11, 1), info(11, 2)])
})
test('deep lines extend beyond 8 half moves, and mate scores use White’s perspective', () => {
  const path = ding.paths[0].moves
  const raw = 'info depth 17 score cp -280 pv ' + path.map((m) => m.lan).join(' ')
  assert.equal(parseLine(raw, path[0].before, 48).pv.at(-1)!.san, 'Rf8#')
  const line = parseLine('info depth 15 score mate -1 pv d7b8 d1d8', opera.history.at(-1)!.after)
  assert.equal(line.score, '+M1')
  assert.match(judgement(line), /White can force mate in 1/)
})

test('the same knight move supports a check or frees a diagonal depending on the defense', () => {
  const move = legal.history.at(-1)!
  assert.match(connection(move, legal.paths[0].moves)!, /supports 7. Bxf7/)
  assert.match(connection(move, legal.paths[1].moves)!, /frees f3/)
  assert.match(escapes(move, legal.paths[0].moves)!.text, /Kxf7 becomes legal/)
})
