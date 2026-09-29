import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { games } from './gm-games'
import { study, type Line } from '../src/game'
import { planFor } from '../src/position'
import { describeMove } from '../src/describeMove'
import { stopLift, offerPoint } from '../src/initiative'
import { continuation } from '../src/continuation'
import { assess } from '../src/verdict'

const [attack, race, center] = games.map((g) => study(g.pgn).moves)
const explain = (game: Move[], ply: number) => planFor(game.slice(ply - 1, ply + 11), 0)!.detail
const line = (pv: Move[], amount: number): Line => ({
  pv,
  amount,
  type: 'cp',
  score: String(amount / 100),
  depth: 14,
})
function branch(root: Move, sans: string) {
  const b = new Chess(root.after)
  return sans.split(' ').map((m) => b.move(m, { strict: true }))
}
test('replay all three scores through resignation and check every explanation', () => {
  const lens = [46, 56, 81]
  for (const [i, game] of [attack, race, center].entries()) {
    assert.equal(game.length, lens[i])
    for (const [idx, m] of game.entries()) {
      const story = describeMove({ root: m, pv: game.slice(idx + 1, idx + 13) })
      assert.ok(story.title && story.why)
      assert.doesNotMatch(
        [story.title, story.why, story.follow].join(' '),
        /undefined|NaN|\[object Object\]/,
      )
    }
  }
})
test('Aronian–Anand, the queen backs the bishop and a pawn later blocks the attack', () => {
  assert.match(explain(attack, 19), /behind the bishop on d3.*h7/)
  assert.match(explain(attack, 27), /bishop on d6 to h2/)
  assert.match(explain(attack, 38), /queen on c2 to h7.*knight on g4/)
})
test('two sacrifices clear the d-file by different routes', () => {
  const root = attack[29]
  const pv = branch(root, 'dxc5 Nxc5 Qe2 Qd4+')
  assert.match(offerPoint(root, pv[0], pv)!.why, /dxc5 Nxc5.*d6 and d7.*Qd4\+/)
  const next = attack[31]
  const [offer] = branch(next, 'fxe5 Qxd4+')
  const report = describeMove({ root: next, offer, pv: attack.slice(32) })
  assert.match(report.why, /d7.*d8 to d4.*fxe5.*Qxd4\+/)
  assert.match(report.follow!, /Bxg4.*Bxd4\+/)
  assert.equal(offerPoint(root, offer, pv), undefined)
})
test('a poisoned knight and the mating threat behind Be3', () => {
  assert.match(explain(attack, 43), /hxg4.*Qh[67]#/)
  const root = attack[45],
    pv = branch(root, 'Nd5 Bxd5 Qxd5 exd5')
  const previous = [line([new Chess(root.before).move('Rxc3')], -565), line([root], -439)]
  const after = line(pv, -486)
  const grade = assess(root, previous, after, new Chess(root.after))
  assert.equal(grade.label, 'Inaccuracy')
  const detail = describeMove({ root, review: { previous, after, grade }, pv })
  assert.match(detail.why, /Be3 blocks the queen on d3.*h3.*Qxh3#.*g2.*bishop on b7/)
  assert.match(detail.follow!, /Nd5.*gxh3/)
})
test('Anand–Carlsen, queenside counterplay and the race against mate', () => {
  assert.match(explain(race, 38), /axb4 axb4.*rooks face each other/)
  assert.match(explain(race, 51), /Qg7\+.*knight on e8.*Nxg7/)
  assert.match(explain(race, 53), /Rh4.*Qxh7#/)
  const [block, defense] = race.slice(-2)
  const [better, alternate] = branch(race[53], 'Bf1 Qe1')
  const response = stopLift(defense, better, block)!
  assert.match(response.why, /h4.*Rh4.*Qxh7#.*Qxh4/)
  assert.match(response.follow!, /Bf1.*knight on g3.*e1 to h4/)
  assert.equal(stopLift(alternate), undefined)
})
test('Fischer–Spassky, accepting the knight exposes the queen on e7', () => {
  const root = center[34],
    pv = branch(root, 'cxd4 Qxe7')
  assert.match(offerPoint(root, pv[0], pv)!.why, /cxd4.*c5.*a3 to e7.*Qxe7/)
  const b = new Chess(root.after)
  b.remove('a3')
  assert.equal(offerPoint({ ...root, after: b.fen() } as Move, b.move('cxd4'), []), undefined)
})
test('a pawn break, a king unpin and doubling on the f-file', () => {
  assert.match(explain(center, 39), /e4 attacks d5.*c5.*d4.*e5/)
  assert.match(explain(center, 41), /f4 supports e5.*e5 occupies/)
  assert.match(explain(center, 46), /bishop on c4.*e6.*no longer pinned/)
  assert.match(explain(center, 51), /exf5.*e5.*passed/)
  assert.match(explain(center, 55), /rook on f1 behind the one on f5/)
})
test('the rook sacrifice clears the mating diagonal, then a defense opens', () => {
  assert.match(explain(center, 73), /h7.*f5.*Rxf6.*Qh7#/)
  assert.match(explain(center, 75), /Qh7#.*gxf6.*Rxh7/)
})
test('played context stays out of alternate replies and unrelated games', () => {
  const root = race[44],
    game = race.slice(45),
    pv = branch(root, 'Nc7')
  assert.match(continuation(root, game, '') ?? '', /In the game.*Qh4/)
  assert.equal(continuation(root, attack, ''), undefined)
  assert.doesNotMatch(describeMove({ root, pv, index: 1, game }).follow ?? '', /In the game/)
})

test('quiet king moves change which captures give check', () => {
  assert.match(explain(center, 78), /Rxh6\+.*Kg8.*Rxh6 no longer/)
  assert.match(explain(center, 80), /Kh8.*Rxh6\+.*with check/)
})
