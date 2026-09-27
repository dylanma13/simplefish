import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { positions } from './positions'
import { study, type Line } from '../src/analysis'
import { planFor } from '../src/position'
import { assess, band, chance } from '../src/verdict'

function line(pv: Move[], amount = 0, type = 'cp'): Line {
  return { pv, amount, type, depth: 14, score: (amount / 100).toFixed(2) }
}
test('grades use point loss at each boundary and work from either side', () => {
  assert.deepEqual([0, 0.02, 0.05, 0.1, 0.2, 0.201].map(band), [
    'Best move',
    'Excellent',
    'Good move',
    'Inaccuracy',
    'Mistake',
    'Blunder',
  ])
  assert.equal(chance(line([], 145), -1), chance(line([], -145), 1))
  assert.equal(chance(line([], -3, 'mate'), -1), 1)
})
test('a critical defense earns Great only with a significantly worse alternative', () => {
  const b = new Chess()
  b.move('e4')
  const alt = new Chess(b.fen()).move('d5')
  const move = b.move('e5')
  const reply = line([new Chess(b.fen()).move('Nf3')], 10)
  assert.equal(assess(move, [line([move], 10), line([alt], 230)], reply, b).label, 'Great move')
  assert.equal(assess(move, [line([move], 10), line([alt], 21)], reply, b).label, 'Best move')
  assert.equal(assess(move, [line([move], 10)], reply, b).label, 'Best move')
})
test('a pawn trade and an even bishop trade do not qualify as sacrifices', () => {
  for (const game of [
    '1.e4 d5 2.exd5 Qxd5 3.Nc3',
    '1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 dxc6 5.O-O',
  ]) {
    const [m, ...continuation] = study(game).moves.slice(-3)
    const alt = new Chess(m.before).moves({ verbose: true }).find((t) => t.lan !== m.lan)!
    assert.equal(
      assess(m, [line([m]), line([alt], -5)], line(continuation), new Chess(m.after)).label,
      'Best move',
    )
  }
})
test('a sound near-best knight sacrifice qualifies unless alternatives already win', () => {
  const game = positions[3],
    m = game.history.at(-1)!,
    b = new Chess(m.after)
  const alt = new Chess(m.before).move('d4')
  const defense = line(game.paths[0].moves, 100)
  assert.equal(assess(m, [line([alt], 105), line([m], 100)], defense, b).label, 'Brilliant')
  assert.notEqual(
    assess(m, [line([m], 600), line([alt], 590)], line(game.paths[0].moves, 600), b).label,
    'Brilliant',
  )
  assert.notEqual(
    assess(m, [line([m], 0), line([alt], -12)], line(game.paths[0].moves, -300), b).label,
    'Brilliant',
  )
})
test('an offered queen can be declined, and each defense changes the plan', () => {
  const game = positions[1],
    m = game.history.at(-1)!,
    b = new Chess(m.after)
  const alt = new Chess(m.before).move('g4')
  const reply = game.paths[1].moves
  const grade = assess(m, [line([m], 150), line([alt], 98)], line(reply, 150), b)
  assert.equal(grade.label, 'Brilliant')
  assert.match(grade.reason!, /queen on d1.*Nxe5.*Bxd1/)
  assert.match(planFor([m, ...game.paths[0].moves], 0)!.detail, /Nd5#/)
  assert.match(planFor([m, ...reply], 0)!.detail, /Qxh5/)
  assert.doesNotMatch(planFor([m, ...reply], 0)!.detail, /mate/)
})
test('Ding’s pawn, a deflection and a king hunt are described using their own lines', () => {
  const [ding, , opera, fried] = positions
  const plans = [ding, opera, fried].map((g) => [g.history.at(-1)!, ...g.paths[0].moves])
  assert.match(planFor(plans[0], 0)!.detail, /e6.*Rf8#/)
  assert.match(planFor(plans[1], 0)!.detail, /Nxb8.*d7.*Rd8#.*g5/)
  assert.match(planFor(plans[1], 1)!.detail, /forced/)
  assert.match(planFor(plans[2], 1)!.detail, /knight.*f7.*Qf3\+.*e6/)
})
test('plans distinguish blockading a passed pawn from advancing it', () => {
  const b = new Chess('4k3/8/8/3P4/8/8/4K3/8 w - - 0 1')
  const pv = [b.move('d6'), b.move('Kd7')]
  assert.match(planFor(pv, 0)!.detail, /d8/)
  assert.equal(planFor(pv, 1)!.theme, 'blockade')
})
test('a French pawn chain gives each side a distinct reason to care about d4', () => {
  const pv = study(
    '1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Qb6 5. Nf3 Nc6 6. Be2 cxd4 7. cxd4',
  ).moves.slice(5)
  assert.match(planFor(pv, 0)!.detail, /c5.*d4.*e5/)
  assert.match(planFor(pv, 1)!.detail, /c3.*d4.*e5.*cxd4/)
})
