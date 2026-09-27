import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { study } from '../src/analysis'
import { overview, planFor } from '../src/position'
import { story } from '../src/story'
import { mateIdea } from '../src/safety'

const see = ([m, ...pv]: Move[]) => {
  const report = story(m, pv)
  return [report.title, report.why, report.follow].filter(Boolean).join(' ')
}

test('a queen mate threat distinguishes blocking a diagonal from defending the target', () => {
  const line = (reply: string) => study('1.e4 e5 2.Qh5 Nc6 3.Bc4 ' + reply).moves.slice(4)
  const g6 = line('g6'),
    qe7 = line('Qe7')
  assert.match(see(g6), /threatens Qxf7#.*bishop on c4.*g6 blocks.*h5 to f7/)
  assert.match(planFor(g6, 1)!.detail, /Qxf7#.*g6 blocks/)
  assert.match(see(qe7), /Qe7.*Qxf7\+.*capture the queen/)
  assert.doesNotMatch(see(qe7), /g6/)
  assert.match(overview(new Chess(g6[0].after)), /White threatens Qxf7#.*bishop on c4/)
  assert.doesNotMatch(overview(new Chess(g6[1].after)), /Qxf7#/)
  assert.equal(mateIdea(line('Nf6').slice(1)), undefined)
})

test('a back rank defense creates an actual king escape', () => {
  const b = new Chess('k3r3/8/8/8/8/8/5PPP/6K1 w - - 0 1')
  assert.match(overview(b), /Black threatens Re1#/)
  const pv = ['h3', 'Re1+', 'Kh2'].map((m) => b.move(m))
  assert.match(see(pv), /Re1#.*h3.*Re1\+.*Kh2/)
  assert.doesNotMatch(overview(new Chess(pv[0].after)), /Re1#/)
})
test('castling distinguishes the available cover and the attacked pawn', () => {
  const pv = study('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.O-O Nf6').moves.slice(6)
  assert.match(see(pv), /e1 to g1.*rook to f1.*f2, g2, and h2.*Black.*attacks f2/)
  const b = new Chess('k7/8/8/8/8/8/8/4K2R w K - 0 1')
  assert.match(see([b.move('O-O')]), /no pawns immediately/)
})
test('Ruy Lopez attacks the defender, without claiming a pin or winning a pawn', () => {
  const pv = study('1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6').moves.slice(4)
  assert.match(see(pv), /knight on c6.*only defender.*e5.*knight on f3.*a6.*bishop/)
  assert.doesNotMatch(see(pv), /pin|wins/i)
})
test('the exchange variation names the new doubled pawns and the file each recapture leaves', () => {
  for (const [move, file] of [
    ['dxc6', 'd'],
    ['bxc6', 'b'],
  ]) {
    const pv = study('1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 ' + move + ' 5.O-O').moves.slice(6)
    assert.match(see(pv), /Bxc6.*doubled pawns on c7 and c6/)
    assert.ok(see(pv).includes(file + '-file is now half-open for Black'))
    assert.ok(planFor(pv, 1)!.detail.includes(file + '-file'))
  }
})
test('the French pressure on d4 is linked to the chain and an actual defender', () => {
  const pv = study('1.e4 e6 2.d4 d5 3.e5 c5 4.c3 Nc6 5.Nf3').moves.slice(7)
  assert.match(see(pv), /pressure on d4.*Nc6.*c5.*supports e5.*Nf3.*defense/)
  assert.match(planFor(pv, 0)!.detail, /Nc6.*c5.*e5/)
})
test('mirrored mating threats and checks respect side to move', () => {
  const b = new Chess('6k1/5ppp/8/8/8/8/8/K3R3 b - - 0 1')
  assert.match(overview(b), /White threatens Re8#/)
  assert.match(see([b.move('h6')]), /Re8#.*h6.*Kh7/)
  b.move('Re8+')
  assert.match(overview(b), /Black must answer the check from the rook on e8/)
})
