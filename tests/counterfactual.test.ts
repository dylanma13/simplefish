import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { type Line, study, replay, inBook, repertoire, parseLine } from '../src/game'
import { comparison, evidence } from '../src/counterfactual'
import { reconcile } from '../engine/reference-tools'
import { critical, decision } from '../src/decision'
import { games } from './ten-games'
import { parseFishLine } from '../src/fish'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describeMove } from '../src/describeMove'

function line(b: Chess, path: string, amount = 0): Line {
  const game = new Chess(b.fen())
  const pv = path.split(' ').map((s) => game.move(s))
  return { pv, depth: 10, amount, type: 'cp', score: String(amount), engine: 'SimpleFish' }
}
test('every curated book prefix is legal, while a fork blunder is out of book', () => {
  for (const s of repertoire) {
    const b = new Chess()
    const history = []
    for (const m of s.split(' ')) {
      history.push(b.move(m))
      assert.ok(inBook(history), s)
    }
  }
  const m = study('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d6').moves
  assert.ok(!inBook(m))
  const history = m.slice(0, 5)
  const d = decision(
    history,
    replay(history),
    [line(replay(history.slice(0, 4)), 'Bc4')],
    line(replay(history), 'Bc5'),
  )
  assert.equal(d.grade.label, 'Book move')
  assert.ok(!critical(history, replay(history), d))
})
test('a move that stops mate is tested with the exact same queen move', () => {
  const b = replay(study('f3 e5').moves)
  const bad = line(b, 'g4 Qh4#', -900)
  const good = line(b, 'g3', 0)
  const d = comparison(bad.pv[0], [good, bad])!
  assert.match(d.explanation!, /Qh4.*g3.*gxh4/i)
  assert.equal(d.delta, -900)
  assert.equal(comparison(bad.pv[0], [good, bad], good), undefined)
  assert.equal(comparison(bad.pv[0], [{ ...good, engine: 'Stockfish' }, bad]), undefined)
})
test('black score orientation, unmatched depths and multiple choices', () => {
  const b = replay(study('e4').moves)
  const a = line(b, 'e5 Nf3', 12),
    other = line(b, 'c5 Nf3', 43),
    third = line(b, 'e6 d4', 53)
  assert.equal(comparison(a.pv[0], [a, other, third])!.delta, 31)
  assert.equal(comparison(a.pv[0], [a, other, third], undefined, 'e7e6')!.delta, 41)
  assert.equal(comparison(a.pv[0], [a, { ...other, depth: 7 }])!.delta, undefined)
})
test('only report a component when the board supports it, use the mover perspective', () => {
  const m = study('e4 e5 Nf3 Nc6').moves.at(-1)!
  const flat = [0, 0, 0, 0, 0, 0]
  const detail = evidence(m, flat, [0, -30, 0, 0, 0, 0], [0, -9, 0, 0, 0, 0])!
  assert.equal(detail.change, '+0.30')
  assert.equal(detail.later, '+0.09')
  assert.match(detail.fact, /develops the knight/)
  assert.equal(evidence(m, flat, [0, 0, 0, 0, 45, 0]), undefined)
  assert.equal(evidence(m, flat, [0, 0, 0, 0, 0, 0]), undefined)
})
test('reject incomplete snapshots', () => {
  assert.throws(() =>
    parseFishLine(
      'info depth 5 score cp 10 nodes 1 time 2 pv e2e4 | 0 0 0 0 0 0',
      new Chess().fen(),
    ),
  )
})
test('Ding 55.Rf2 triggers a verification of both positions even on a small Java score gap', () => {
  const moves = study(games[0].pgn).moves.slice(0, 109)
  const b = replay(moves),
    root = moves.at(-1)!
  const prev = new Chess(root.before)
  const local = decision(
    moves,
    b,
    [line(prev, 'Ra4 Rd2', -180), line(prev, 'Rf2 Rxf2 Kxf2', -181)],
    line(b, 'Rxf2 Kxf2', -185),
  )
  assert.ok(critical(moves, b, local))
  // A different depth may miss the rook trade entirely.
  const quiet = decision(moves, b, local.previous, line(b, 'Ra2 Bb7', -185))
  assert.ok(critical(moves, b, quiet))
  const reference = JSON.parse(
    gunzipSync(readFileSync('engine/benchmarks/reference.json.gz')).toString(),
  )[3]
  const sf = decision(
    moves,
    b,
    reference[108].map((x: string) => parseLine(x, root.before)),
    parseLine(reference[109][0], root.after),
  )
  const v = reconcile(local, sf)
  assert.equal(v.check, 'revised')
  assert.equal(v.grade.label, 'Blunder')
  assert.equal(v.previous[0].score, sf.previous[0].score)
  assert.match(
    describeMove({ root, pv: v.after!.pv, review: { ...v, after: v.after! } }).why,
    /Bd5.*bishop.*pawn/,
  )
})
test('an offered rook clears the attack on a queen elsewhere', () => {
  const root = study(games[7].pgn).moves[110],
    board = new Chess(root.after)
  const accepted = line(board, 'Bxa1 Rxe4').pv
  const report = describeMove({ root, pv: line(board, 'Qd5 Nf4').pv, offer: accepted[0], accepted })
  assert.match(report.why, /clears d4.*rook on a4.*queen on e4.*Bxa1.*Rxe4/)
  assert.match(report.follow!, /Qd5 moves the queen/)
})
test('accepting a bishop offer removes the last enemy pawn', () => {
  const root = study(games[6].pgn).moves[159],
    board = new Chess(root.after)
  const accepted = line(board, 'Kxh6 Kxf5').pv
  const report = describeMove({
    root,
    pv: line(board, 'Kxf6 Nd5+').pv,
    offer: accepted[0],
    accepted,
  })
  assert.match(report.why, /Kxh6.*Kxf5.*last white pawn/)
})
