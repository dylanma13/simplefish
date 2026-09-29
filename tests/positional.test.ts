import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { games } from './ten-games'
import { study } from '../src/game'
import { describeMove } from '../src/describeMove'
import { conversion } from '../src/conversions'
import { eligible, tablebaseText } from '../src/tablebase'
import { planFor } from '../src/position'

const scores = games.map((g) => study(g.pgn).moves)
const path = (game: number, ply: number) => scores[game].slice(ply - 1, ply + 12)
const idea = (game: number, ply: number) => planFor(path(game, ply), 0)!.detail
function branch(m: Move, line: string) {
  const b = new Chess(m.after)
  return line.split(' ').map((s) => b.move(s, { strict: true }))
}
test('every move of ten complete championship scores has a readable explanation', () => {
  let count = 0
  for (const moves of scores) {
    for (const [j, root] of moves.entries()) {
      const pv = moves.slice(j + 1, j + 13)
      const d = describeMove({ root, pv })
      assert.ok(d.title && d.why)
      assert.doesNotMatch(
        [d.title, d.why, d.follow].join(' '),
        /undefined|NaN|\[object Object\]|\bnull\b/,
      )
      count++
    }
  }
  assert.equal(count, 1352)
})
test('Ding–Gukesh 2024, the rook trade exposes the corner bishop', () => {
  assert.match(idea(0, 109), /Bd5.*bishop on a8.*b7, c6, and d5.*f5 and g4.*g3/)
  const [root, ...game] = path(0, 110)
  const pv = branch(root, 'Bc6')
  assert.match(describeMove({ root, pv, game }).why, /In the game, .*Bd5/)
  assert.doesNotMatch(describeMove({ root, pv, game, index: 1 }).why, /In the game/)
  assert.doesNotMatch(describeMove({ root, pv, game: game.slice(1) }).why, /In the game/)
})
test('a bishop that can step off the diagonal is not trapped', () => {
  const b = new Chess('8/1B6/4b3/4kp2/6p1/6P1/5K2/8 b - - 0 56')
  const line = ['Bd5', 'Bxd5', 'Kxd5'].map((s) => b.move(s))
  assert.doesNotMatch(conversion(line)?.why ?? '', /Every square/)
})
test('Carlsen–Anand 2013, the king counterattacks and two wings matter', () => {
  assert.match(idea(1, 91), /check.*rook on c1/)
  assert.match(idea(1, 113), /rook on h7.*rook on a2/)
  assert.match(idea(1, 115), /a7.*opposite wings/)
})
test('Anand–Carlsen 2013, different pawn offers have different purposes', () => {
  assert.match(idea(2, 87), /doubled and isolated.*f6.*h5/)
  assert.match(idea(2, 120), /g2.*f4 is passed/)
  const [m] = path(2, 134)
  const line = branch(m, 'Rf8+ Ke3 Re8+ Kd3 Rf8 f1=Q Rxf1 Rxf1')
  assert.match(planFor([m, ...line], 0)!.detail, /f1=Q.*Rxf1 Rxf1.*recapture/)
})
test('Carlsen–Anand 2014, the protected passer depends on which pawn recaptures', () => {
  const [lever] = path(3, 46)
  assert.match(planFor([lever, ...branch(lever, 'axb5 a4 bxa4 Rxa4')], 0)!.detail, /a4.*rook.*a8/)
  assert.doesNotMatch(idea(3, 46), /Rxa4/)
  assert.match(idea(3, 54), /b4.*a5 protects/)
  const [m] = path(3, 54)
  assert.match(planFor([m, ...branch(m, 'Bxb4 axb4')], 0)!.detail, /c5 protects/)
  assert.match(idea(3, 56), /passed pawn on b4.*a5/)
  assert.match(idea(3, 89), /b3.*a3/)
})
test('Carlsen–Karjakin 2016, identify the target of the b-file break', () => {
  assert.match(idea(4, 113), /cxb5.*Rxb5.*Rb6.*e6/)
})
test('Spassky–Fischer 1972, only show the two promotions when both are in the line', () => {
  const [m] = path(5, 148)
  const reply = branch(m, 'Rf4 Rxd4 Rxd4 Kg2 Rg4+ Kf3 Rb4 a1=Q+ Kxa1 f1=Q+')
  assert.match(planFor([m, ...reply], 0)!.detail, /a2 and f2.*Kg2.*a1=Q.*Kxa1.*f1=Q/)
  assert.doesNotMatch(planFor([m, ...reply.slice(0, 6)], 0)!.detail, /Kxa1/)
})
test('Carlsen–Caruana 2018, restrict king entry and deflect the bishop', () => {
  assert.match(idea(6, 135), /diagonal.*king on f8/)
  const [m, take] = path(6, 159)
  assert.match(planFor([m, take, ...branch(take, 'Kxf6')], 0)!.detail, /Bxh6.*guarding f6.*Kxf6/)
})
test('Carlsen–Nepomniachtchi 2021, explain both imbalances and connected pawns', () => {
  assert.match(idea(7, 50), /queen for both rooks/)
  assert.match(idea(7, 159), /Rb7\+.*Rxa7.*f4 and e3/)
  assert.match(idea(7, 267), /e7.*e6/)
  assert.match(idea(7, 269), /queen on g6.*connected/)
  assert.match(idea(7, 271), /connected passed pawns/)
})
test('Ding–Nepomniachtchi 2023, pawn deflection and the knight route', () => {
  assert.match(idea(8, 29), /d6.*e5.*queen on f6/)
  assert.match(idea(8, 57), /rook.*cxd4.*Nb3.*Nxd4.*protects.*e6/)
  assert.equal(conversion(path(8, 57).slice(0, 3)), undefined)
  assert.match(idea(8, 73), /Nxd6.*rook on e8/)
})
test('Ding–Gukesh 2024 game 12, support Nc7 and remove the promotion guard', () => {
  assert.match(idea(9, 51), /d6.*c7.*rook on e8/)
  const [m] = path(9, 77)
  assert.match(
    planFor([m, ...branch(m, 'Kxg7 Bxf8+ Kxf8 d8=Q+')], 0)!.detail,
    /Bxf8.*guarding d8.*d8=Q/,
  )
})
test('tablebase child scores are from the next side, missing data cannot prove uniqueness', () => {
  const [m] = path(7, 260)
  assert.ok(eligible(m.before))
  assert.ok(!eligible(scores[0][0].before))
  assert.ok(!eligible('4k3/8/8/8/8/8/8/4K2R w K - 0 1'))
  const moves = new Chess(m.before).moves({ verbose: true }).map((t) => ({
    uci: t.lan,
    category: ['Qb1', 'Qc2'].includes(t.san) ? ('draw' as const) : ('win' as const),
    dtz: 5,
  }))
  const probe = { category: 'draw' as const, moves, dtz: 0 }
  assert.match(
    tablebaseText(m, probe)!,
    /Qe6 changes a draw into a win for White.*Q(b1|c2).*Q(b1|c2)/,
  )
  assert.equal(tablebaseText(m, { ...probe, moves: moves.slice(1) }), undefined)
  assert.equal(
    tablebaseText(m, { ...probe, moves: moves.map((t) => ({ ...t, dtz: 101 })) }),
    undefined,
  )
})
