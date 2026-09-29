import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { games } from './master-games'
import { study, type Line } from '../src/game'
import { planFor } from '../src/position'
import { describeMove } from '../src/describeMove'
import { bishopTrap, possibleTrap, trapLesson } from '../src/bishopTrap'
import { intermediateCheck } from '../src/betweenChecks'
import { queenNet, playedNet } from '../src/queenNet'
import { acceptedIdea } from '../src/sacrifice'
const [fischer, carlsen, anand, ding, evergreen, immortal] = games.map((g) => study(g.pgn).moves)
const branch = (fen: string, san: string) => {
  const b = new Chess(fen)
  return san.split(' ').map((s) => b.move(s))
}
const line = (pv: Move[]): Line => ({ type: 'cp', amount: 0, score: '0.00', pv, depth: 10 })
test('Spassky–Fischer 1972. Taking the pawn gives White a way to box in the bishop', () => {
  const move = fischer[57]
  const report = describeMove({ root: move, pv: fischer.slice(58, 64) })
  assert.match(report.why, /Bxh2.*g3.*h2.*Bxg3.*fxg3/)
  assert.match(report.follow!, /Bg1.*Ke2.*f2.*Bxf2.*Kxf2/)
  const before = new Chess(fischer[58].before)
  before.remove('f2')
  assert.equal(bishopTrap(before.move('g3')), undefined)
})
test('Carlsen’s c6 denies all four exits. Removing the rook on a4 frees a6', () => {
  const root = carlsen[52],
    end = carlsen[53]
  const alt = branch(root.before, 'f3 Nh6')
  const played = trapLesson(root, branch(root.after, 'Rd3 f3'), [end], alt)!
  assert.match(played.why, /c5.*c6.*b7.*Bxc6.*Bxc6/)
  assert.match(played.follow!, /a8.*c8.*a6.*f3.*knight on g4.*fxg4/)
  assert.equal(possibleTrap(root)?.push.lan, end.lan)
  assert.equal(planFor([end], 0)?.theme, 'trap')
  const before = new Chess(end.before)
  before.remove('a4')
  assert.equal(bishopTrap(before.move('c6')), undefined)
})
test('Carlsen–Anand 2014. A discovered attack lets Black insert a second capture with check', () => {
  const kd2 = anand[50],
    a4 = anand[51]
  const pv = branch(kd2.after, 'Nxe5 Rgh4 f5')
  const point = planFor(pv, 0)!
  assert.match(point.detail, /Nxe5.*rook on g8.*knight.*g4.*Rxg8.*Nxc4\+.*Kd3 Rxg8.*both pawns/)
  const review = {
    grade: { label: 'Mistake', tone: 'bad' },
    previous: [line(pv)],
    after: line(branch(a4.after, 'f3 a3')),
  }
  const text = describeMove({ root: a4, pv: review.after.pv, review })
  assert.match(text.why, /a4 misses.*Nxe5/)
  assert.match(text.follow!, /Nxc4\+/)
  assert.equal(intermediateCheck(branch(kd2.before, 'f3 Nxe5')[1]), undefined)
})
test('Ding’s pawn denies e6 in a conditional mating net even if the top line differs', () => {
  const root = ding[80],
    game = ding.slice(81)
  const pv = branch(root.after, 'Qd1 Ng6+ Bxg6')
  const report = describeMove({ root, pv, game })
  assert.match(report.why, /d5.*e6.*Qf7.*Qxg8\+ Kxg8.*Ra8\+ Kf7.*Rf8#/)
  assert.match(report.follow!, /e6.*Kh7.*Rh8#.*Qd1.*a2/)
  assert.doesNotMatch(describeMove({ root, pv, game, index: 1 }).why, /44\. Qf7/)
  assert.equal(playedNet(root, [game[0], game[2], game[5]]), undefined)
  assert.equal(playedNet(root, game.slice(0, -1)), undefined)
})
test('A promotion can answer Ra8+. Show the difference between an unanswered threat and forced mate', () => {
  const root = ding.at(-1)!
  for (const promotion of ['Q', 'R']) {
    const reply = new Chess(root.after).move('a1=' + promotion)
    assert.match(queenNet(root, reply)!.follow!, new RegExp(promotion + 'xa8'))
  }
  const copy = new Chess(root.before)
  copy.remove('d5')
  assert.equal(queenNet(copy.move('Qf7')), undefined)
})
test('The Evergreen Game draws the king into a double check', () => {
  const played = acceptedIdea(evergreen[40], evergreen.slice(41))!
  assert.match(played.follow!, /Bf5\+.*double check.*d3.*rook on d1/)
})
test('The Immortal Game draws the knight away from the mating square', () => {
  const played = acceptedIdea(immortal[42], immortal.slice(43))!
  assert.match(played.follow!, /Nxf6.*knight.*g8.*e7.*Nxe7/)
})
test('Ke2 takes the check out of Nxc4 and leaves time for Rxh8', () => {
  const plan = planFor([anand[52]], 0)!
  assert.match(plan.detail, /Ke2.*king on d2.*Nxc4\+.*king on e2.*without check.*Rxh8/)
})
test('In the Immortal Game, e5 blocks two real defensive captures', () => {
  const root = immortal[36],
    game = immortal.slice(37)
  const result = describeMove({ root, pv: game, game })
  assert.match(result.why, /e5.*queen on a1.*Nxg7.*Qf6/)
  assert.match(result.follow!, /Qxg7.*Qxf6/)
  assert.doesNotMatch(describeMove({ root, pv: game, game: game.slice(0, 5) }).why, /queen on a1/)
})
test('Distinguish the game recapture from a king retreat in the Evergreen Game', () => {
  const root = evergreen[38],
    game = evergreen.slice(39)
  const pv = branch(root.after, 'Kd8 Rxd7+ Kc8')
  const result = describeMove({ root, pv, game })
  assert.match(result.why, /Nxe7.*Qxd7/)
  assert.match(result.follow!, /double check.*Kd8/)
  assert.doesNotMatch(describeMove({ root, pv, game, index: 1 }).why, /In the game/)
})
