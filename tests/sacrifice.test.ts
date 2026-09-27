import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { study } from '../src/analysis'
import { story } from '../src/story'
import { planFor } from '../src/position'
import { acceptedIdea, sacrificeStory, gambit } from '../src/sacrifice'
import { positions } from './positions'
const text = (idea: ReturnType<typeof acceptedIdea>) =>
  [idea?.title, idea?.why, idea?.follow].join(' ')
function line(fen: string, moves: string): Move[] {
  const board = new Chess(fen)
  return moves.split(' ').map((m) => board.move(m, { strict: true }))
}
test('Légal: show the queen trap separately from the best defense, even when acceptance is unranked', () => {
  const game = positions[1],
    root = game.history.at(-1)!
  const [accept, decline] = game.paths.map((path) => path.moves)
  const main = sacrificeStory(root, accept[0], decline, accept)!
  assert.match(
    main.why,
    /queen on d1.*If Black takes with Bxd1.*Bxf7\+ forces Ke7.*Nd5#.*bishop on f7.*knight on e5/,
  )
  assert.match(main.follow!, /Nxe5.*bishop.*h5.*f3.*Qxh5/)
  assert.doesNotMatch(main.follow!, /mate|Bxd1/)
  assert.doesNotMatch(text(sacrificeStory(root, accept[0], accept)), /Qxh5/)
  assert.doesNotMatch(
    text(sacrificeStory(root, accept[0], decline, positions[2].paths[0].moves)),
    /Rd8#|Nd5#/,
  )
})
test('Damiano: the earlier f-pawn advance exposed f7, the knight capture did not vacate f7', () => {
  const [root, ...accept] = study('1.e4 e5 2.Nf3 f6 3.Nxe5 fxe5 4.Qh5+ Ke7 5.Qxe5+').moves.slice(4)
  const decline = study('1.e4 e5 2.Nf3 f6 3.Nxe5 Ne7 4.Nf3').moves.slice(5)
  const main = sacrificeStory(root, accept[0], decline, accept)!
  assert.match(main.why, /fxe5.*f7.*Qh5\+.*Ke7.*Qxe5\+.*castle/)
  assert.doesNotMatch(main.why, /fxe5 clears f7/)
  assert.match(main.follow!, /Ne7.*Nf3.*pawn on e5/)
  assert.match(planFor([root, ...accept], 0)!.detail, /f7.*Qh5\+/)
})
test('Fried Liver distinguishes defending the knight with the king from abandoning it', () => {
  const game = positions[3],
    root = game.history.at(-1)!
  const [main, retreat] = game.paths.map((p) => text(acceptedIdea(root, p.moves)))
  assert.match(
    main,
    /Kxf7.*right to castle.*Qf3\+.*knight on d5.*Ke6.*defend d5.*Nc3.*bishop on c4.*knight on c3.*queen on f3/,
  )
  assert.match(retreat, /Ke8.*Bxd5 takes the knight on d5/)
  assert.doesNotMatch(retreat, /Ke6|Nc3/)
})
test('a rook trade can remove the only defender of the other rook', () => {
  const [root, ...pv] = line('1r1q3k/3r4/8/8/8/8/8/1R1R2K1 w - - 0 1', 'Rxd7 Qxd7 Rxb8+')
  assert.match(text(story(root, pv)), /Qxd7.*Rxb8\+/)
})
test('the check and castling rights are read for Black as well as White', () => {
  const [root, ...pv] = study(
    '1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 Bc5 5.Nxf7 Bxf2+ 6.Kxf2 Nxe4+',
  ).moves.slice(9)
  assert.match(text(acceptedIdea(root, pv)), /Kxf2.*costs White.*Nxe4\+/)
})
test('Evans Gambit explains why the pawn buys time and never invents the central push', () => {
  const pv = study('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.b4 Bxb4 5.c3 Ba5 6.d4').moves.slice(6)
  assert.match(
    text(story(pv[0], pv.slice(1))),
    /c3 attacks the bishop on b4.*supports d4.*Ba5.*time for d4/,
  )
  assert.equal(gambit(pv.slice(0, -1)), undefined)
})
test('an equal immediate trade is not a sacrifice or a deflection', () => {
  const [root, ...pv] = study('1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 dxc6 5.O-O').moves.slice(6)
  assert.equal(acceptedIdea(root, pv), undefined)
  const [first, ...rest] = line('7k/8/6b1/8/8/8/2B5/6K1 w - - 0 1', 'Bf5 Bxf5')
  assert.equal(acceptedIdea(first, rest), undefined)
})
