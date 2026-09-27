import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { positions } from './positions'
import { intermezzo } from '../src/intermezzo'
import { planFor } from '../src/position'
import { story } from '../src/story'

const { history } = positions[0]
const root = history[56]
function branch(moves: string) {
  const b = new Chess(root.after)
  return moves.split(' ').map((m) => b.move(m, { strict: true }))
}
test('Ding 29.Nd6 explains the in-between check and both recaptures on e5', () => {
  assert.equal(root.san, 'Nd6')
  const pv = branch('Rxe5 dxe5 Qxb2')
  const idea = intermezzo(root, pv, history[58])!
  assert.match(
    idea.why,
    /Nd6 attacks the rook on e8.*rook on e5.*queen on g3.*Qxd6.*Rxe8\+.*e5.*diagonal.*g3 to d6.*Rxe8.*Qxd6.*queen for a knight/,
  )
  assert.match(
    idea.follow!,
    /Rxe5 removes the rook.*dxe5.*protects the knight on d6.*In the game.*Qxe5/,
  )
  assert.doesNotMatch(intermezzo(root, pv)!.follow!, /In the game/)
  assert.match(planFor([root, ...pv], 0)!.detail, /Qxd6.*Rxe8\+.*diagonal/)
  const actual = story(root, history.slice(57, 62))
  assert.match(actual.follow!, /Qxe5.*protects the knight/)
  assert.doesNotMatch(actual.follow!, /dxe5/)
})
test('each legal answer to the discovered attack loses the queen in a different way', () => {
  const b = new Chess(branch('Qxd6 Rxe8+')[1].after)
  const results = { Rxe8: 'Qxd6', Kh7: 'Qxd6', Qf8: 'Rxf8+' }
  assert.deepEqual(b.moves().sort(), Object.keys(results).sort())
  for (const [reply, win] of Object.entries(results)) {
    const pv = branch('Qxd6 Rxe8+ ' + reply + ' ' + win)
    const idea = story(root, pv)
    assert.ok(idea.follow!.includes(reply + ', 31. ' + win + ' takes the queen'))
    assert.doesNotMatch(idea.follow!, /dxe5/)
  }
})
test('rook retreats allow a knight capture with tempo, without endorsing the poisoned knight', () => {
  for (const m of ['Reb8', 'Red8']) {
    const idea = story(root, branch(m + ' Nxc4'))
    assert.match(idea.follow!, /saves the rook.*Nxc4.*pawn on c4.*queen on b6/)
    assert.doesNotMatch(idea.why, /break the fork/)
  }
})
test('removing the supporting queen or moving the king off the checking line breaks the tactic', () => {
  for (const s of ['g3', 'g8'] as const) {
    const b = new Chess(root.before)
    b.remove(s)
    if (s === 'g8') b.put({ type: 'k', color: 'b' }, 'h7')
    const move = b.move('Nd6')
    assert.equal(intermezzo(move, []), undefined)
  }
})
test('the check still works without a rook to capture, but the material account changes', () => {
  const b = new Chess(root.before)
  b.remove('e8')
  const idea = intermezzo(b.move('Nd6'), [])!
  assert.match(idea.why, /Re8\+.*Qxd6/)
  assert.doesNotMatch(idea.why, /rooks exchanged|Rxe8\+/)
})
test('an intervening check works on the reflected board for Black too', () => {
  const start = new Chess(root.before),
    b = new Chess()
  b.clear()
  for (const row of start.board())
    for (const p of row)
      if (p)
        b.put(
          { type: p.type, color: p.color === 'w' ? 'b' : 'w' },
          (p.square[0] + (9 - Number(p.square[1]))) as typeof p.square,
        )
  b.setTurn('b')
  const m = b.move('Nd3')
  assert.match(
    intermezzo(m, [b.move('Rxe4'), b.move('dxe4')])!.why,
    /Qxd3.*Rxe1\+.*diagonal.*g6 to d3.*Black wins a queen for a knight/,
  )
})
