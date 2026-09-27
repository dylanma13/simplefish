import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { study, explain, type Line } from '../src/analysis'
import { story } from '../src/story'
import { lesson } from '../src/lesson'
import { tacticalIdea } from '../src/tactics'
import { planFor } from '../src/position'

const base = '1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 '
const attack = base + 'd6 5.Nxf7 '
const path = (san: string) => study(attack + san).moves.slice(8)
const position = (fen: string, san: string) => {
  const b = new Chess(fen)
  return san.split(' ').map((m) => b.move(m, { strict: true }))
}
const show = ([root, ...moves]: Move[]) => Object.values(story(root, moves)).join(' ')
const line = (pv: Move[], amount: number): Line => ({
  pv,
  depth: 14,
  type: 'cp',
  amount,
  score: (amount / 100).toFixed(2),
})

test('a counterattack delays the fork payoff, without changing the main point', () => {
  const pv = path('Bg4 6.f3 Qd7 7.Nxh8 Bh5 8.O-O O-O-O 9.d3')
  const report = show(pv)
  for (const text of [report, explain(pv), planFor(pv, 0)!.detail]) {
    assert.match(
      text,
      /forks the queen on d8 and the rook on h8.*bishop on c4.*king.*Bg4.*queen on d1.*f3 blocks.*Qd7.*Nxh8/,
    )
    assert.doesNotMatch(text, /Hold the center|e4-pawn|checkmate/)
  }
  assert.match(report, /Knight fork on f7/)
})
test('choosing defenses never borrows another branch’s line', () => {
  for (const defense of ['Qe7', 'Qd7']) {
    const report = show(path(defense + ' 6.Nxh8'))
    assert.ok(report.includes(defense))
    assert.match(report, /fork.*Nxh8/)
    assert.doesNotMatch(report, /Bg4|f3|d1/)
  }
  const short = show(path('Bg4 6.f3'))
  assert.match(short, /fork.*Bg4.*f3/)
  assert.doesNotMatch(short, /Nxh8|Qd7/)
})
test('the fork and the defense are explained one move before they happen', () => {
  const pv = study(base + 'd5 5.exd5 b5').moves.slice(6)
  assert.match(show(pv), /Threaten a fork.*Nxf7.*queen.*rook.*d5.*bishop.*Kxf7/)
  assert.match(show(pv.slice(1)), /Prevent the fork.*d5.*c4.*Kxf7/)
  const [bad, ...rest] = study(attack + 'Bg4 6.f3 Qd7 7.Nxh8').moves.slice(7)
  const review = lesson(bad, rest, '', {
    grade: { label: 'Blunder', tone: 'bad' },
    previous: [line(pv.slice(1), -20)],
    after: line(rest, 319),
  })
  assert.match(review, /Nxf7.*fork.*Nxh8.*d5 blocks.*c4.*Kxf7/)
})
test('the blocked bishop in a Fried Liver changes the story completely', () => {
  const pv = study(base + 'd5 5.exd5 Nxd5 6.Nxf7 Kxf7 7.Qf3+ Ke6 8.Nc3').moves.slice(10)
  assert.match(show(pv), /Kxf7.*Qf3\+.*knight on d5/)
  assert.doesNotMatch(show(pv), /king can’t|Nxh8|fork on f7/)
})
test('royal forks work for either color and name the actual capture', () => {
  const white = position('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'Nc7+ Kd7 Nxa8')
  const black = position('4k3/8/8/8/1n6/8/8/R3K3 b - - 0 1', 'Nc2+ Kd2 Nxa1')
  assert.match(show(white), /fork.*king on e8.*rook on a8.*Kd7.*Nxa8/)
  assert.match(show(black), /fork.*king on e1.*rook on a1.*Kd2.*Nxa1/)
})
test('a pawn can fork two minor pieces', () => {
  const moves = position('4k3/8/8/2n1b3/8/3P4/8/4K3 w - - 0 1', 'd4 Bd6 dxc5')
  assert.match(show(moves), /Pawn fork.*knight on c5.*bishop on e5.*dxc5/)
})
test('a pinned pawn cannot fork pieces off its file', () => {
  const moves = position('3r2k1/8/8/2n1b3/8/3P4/8/3K4 w - - 0 1', 'd4')
  assert.equal(tacticalIdea(moves), undefined)
  assert.doesNotMatch(show(moves), /fork/i)
})
test('a rook pin, a skewer and a discovered check identify the relevant line', () => {
  assert.match(
    show(position('4k3/8/4n3/8/8/8/8/R5K1 w - - 0 1', 'Re1')),
    /Pin.*knight on e6.*king on e8/,
  )
  assert.match(
    show(position('4q3/8/2k5/8/8/8/8/5BK1 w - - 0 1', 'Bb5+ Kd6 Bxe8')),
    /Skewer.*Kd6.*Bxe8/,
  )
  assert.match(
    show(position('4k3/8/8/8/8/8/4B3/4R1K1 w - - 0 1', 'Bc4+')),
    /Discovered attack.*rook on e1.*king on e8/,
  )
})
