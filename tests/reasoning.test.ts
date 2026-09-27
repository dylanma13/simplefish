import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { explain, study } from '../src/analysis'
import { overview, planFor } from '../src/position'
import { story } from '../src/story'
import { exchangeRun } from '../src/exchanges'
import { structure } from '../src/facts'
import { positions } from './positions'

function path(fen: string, san: string) {
  const game = new Chess(fen)
  return san.split(' ').map((m) => game.move(m, { strict: true }))
}
function match(pv: Move[]) {
  const plan = planFor(pv, 0)!
  const idea = story(pv[0], pv.slice(1))
  assert.equal(plan.title, idea.title)
  assert.equal(plan.detail, explain(pv))
  assert.equal(plan.detail, [idea.why, idea.follow].filter(Boolean).join(' '))
  return plan.detail
}
const italian = study('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 Nxe4 O-O').moves
test('opening explanations stay anchored to development, pressure and the actual king cover', () => {
  const line = italian.slice(4)
  assert.match(match(line), /Bc4 develops.*pawn on f7.*king on e8.*only defender/)
  assert.match(match(line.slice(1)), /Bc5 develops.*pawn on f2.*king on e1/)
  assert.doesNotMatch(match(line), /idea behind|5\. d4|5\.\.\. exd4/)
})
test('a pinned knight cannot recapture, including when the pin arises by blocking check', () => {
  for (const start of [11, 12, 13])
    assert.match(match(italian.slice(start)), /Nxe4.*knight on c3.*e4.*king on e1.*bishop on b4/)
  const unpinned = new Chess(italian[13].before)
  unpinned.remove('b4')
  assert.doesNotMatch(
    match([unpinned.move('Nxe4')]),
    /can’t take back|without an immediate recapture|no immediate recapture/,
  )
})
test('a recaptured pawn does not leave behind doubled pawns', () => {
  const pairs = [
    ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3', 5, 'c'],
    ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 5, 'd'],
    ['d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4 Bxc4 Nd5', 15, 'd'],
  ] as const
  for (const [pgn, i, file] of pairs) {
    const line = study(pgn).moves.slice(i)
    const text = match(line)
    assert.doesNotMatch(text, /doubled/)
    assert.ok(text.includes(line[1].san))
    assert.ok(text.includes(file + '-file') || text.includes('isolated'))
  }
})
test('a sustained structural change still explains the recapture and file', () => {
  const line = study('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O').moves.slice(6)
  assert.match(match(line), /dxc6.*doubled.*c7 and c6.*d-file.*half-open/)
})
test('a chain of recaptures stops when play moves to another square', () => {
  const pv = study('e4 e5 Nf3 Nc6 Bc4 Bc5 d4 Bxd4 Nxd4 Nxd4 O-O').moves.slice(7)
  assert.equal(exchangeRun(pv).length, 3)
  assert.doesNotMatch(match(pv), /ahead in this sequence/)
  assert.match(match(pv), /Qxd4/)
  const settled = path('6k1/8/2n5/2b5/3P4/5N2/8/6K1 b - - 0 1', 'Bxd4 Nxd4 Nxd4')
  assert.match(match(settled), /Bxd4.*Nxd4.*Nxd4.*Black.*1 material point/)
})
test('en passant locates the pawn on its original square and the recapture on the landing square', () => {
  const pv = study('e4 a6 e5 d5 exd6 cxd6').moves.slice(4)
  assert.match(match(pv), /exd6.*pawn on d5 en passant.*cxd6/)
  assert.match(match(pv.slice(0, 1)), /on d5 en passant/)
})
test('the queen clears a castling square, without an incidental pawn pin', () => {
  const line = study(
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O',
  ).moves
  assert.match(match(line.slice(16)), /Qd2.*d1.*O-O-O/)
  assert.doesNotMatch(match(line.slice(16, 18)), /O-O-O|pawn on d6.*pin/)
  assert.match(match(line.slice(12)), /pawn on e5.*knight on d4.*Nb3/)
})
test('planned pawn advances are branch-specific', () => {
  const pv = study(
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4',
  ).moves
  assert.match(match(pv.slice(20)), /g4.*g5.*knight on f6/)
  assert.match(match(pv.slice(21)), /b5.*b4.*knight on c3/)
  assert.doesNotMatch(match(pv.slice(21, 23)), /attacks the knight on c3/)
})
test('double check requires a king move, and the two checking squares are named', () => {
  const pv = path('4k3/8/8/8/8/8/4B3/4R1K1 w - - 0 1', 'Bb5+ Kf7')
  assert.match(match(pv), /double check.*b5.*e1.*king move/)
})
test('a known poisoned knight is not advertised as a free capture in the overview', () => {
  const b = new Chess()
  for (const move of positions[0].history.slice(0, 57)) b.move(move)
  assert.match(overview(b), /Qxd6.*Rxe8\+.*queen for a knight/)
  assert.doesNotMatch(overview(b), /no immediate recapture/)
})
test('opposition depends on who moves and whether pawn moves remain', () => {
  const alone = path('8/8/4k3/8/8/4K3/P7/8 w - - 0 1', 'Ke4')
  const spare = path('8/p7/4k3/8/8/4K3/P7/8 w - - 0 1', 'Ke4')
  assert.match(match(alone), /e4 and e6.*e5.*Black.*king must give way/)
  assert.doesNotMatch(match(spare), /must give way/)
})
test('the square rule accounts for blockers, distance and both colors', () => {
  assert.match(match(path('7k/8/8/P7/8/8/8/7K w - - 0 1', 'a6')), /passed pawn on a6.*a8.*outside/)
  assert.match(match(path('7k/8/8/8/p7/8/8/7K b - - 0 1', 'a3')), /passed pawn on a3.*a1.*outside/)
  assert.doesNotMatch(match(path('2k5/8/8/P7/8/8/8/7K w - - 0 1', 'a6')), /outside|cannot catch/)
  assert.match(match(path('7k/K7/8/P7/8/8/8/8 w - - 0 1', 'a6')), /king on a7.*path/)
})
test('only the front doubled pawn is passed and rooks distinguish attacking from escorting', () => {
  const board = new Chess('7k/8/8/P7/8/P7/8/3R3K w - - 0 1')
  assert.deepEqual(structure(board, 'w').passed, ['a5'])
  assert.match(match(path('7k/8/8/P7/8/8/8/3R3K w - - 0 1', 'Ra1')), /behind.*a5.*supports/)
  assert.match(match(path('4k3/8/7K/P7/8/8/8/3r4 b - - 0 1', 'Ra1')), /behind.*a5.*attacks/)
})
test('capture promotion distinguishes check, immediate recapture and stalemate', () => {
  assert.match(match(path('r6k/1P6/8/8/8/8/8/4K3 w - - 0 1', 'bxa8=Q+')), /queen.*rook.*check/)
  assert.match(match(path('r6k/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b8=Q+ Rxb8')), /queen.*Rxb8/)
  assert.match(match(path('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1', 'Qg6')), /stalemate/)
})

test('en passant can remove a checking pawn and prevent a pawn race', () => {
  const pv = path('7k/3p4/8/4P3/4K3/8/8/8 b - - 0 1', 'd5+ exd6')
  assert.match(match(pv.slice(1)), /checking pawn on d5 en passant/)
  const race = path('7k/3p4/8/4P3/8/8/8/7K b - - 0 1', 'd5')
  assert.doesNotMatch(match(race), /cannot catch|passed pawn/)
})

test('a quiet maneuver needs evidence that the same piece reaches a useful square', () => {
  const moves = study(
    'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7',
  ).moves
  assert.match(match(moves.slice(14)), /c3 supports d4.*d4 attacks the pawn on e5/)
  assert.match(match(moves.slice(17)), /Nb8.*Nbd7.*supports the pawn on e5/)
  assert.doesNotMatch(match(moves.slice(17, 19)), /Nbd7/)
})
