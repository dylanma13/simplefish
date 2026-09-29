import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess, type Move } from 'chess.js'
import { study, type Line } from '../src/analysis'
import { lesson } from '../src/lesson'
import { story } from '../src/story'
import { assess } from '../src/verdict'
import { positions } from './positions'
const line = (pv: Move[], amount: number, type = 'cp'): Line => ({
  pv,
  amount,
  score: (amount / 100).toFixed(2),
  depth: 14,
  type,
})
function explain(root: Move, previous: Line[], after: Line, branch?: Move[]) {
  const grade = assess(root, previous, after, new Chess(root.after))
  const pv = branch ?? after.pv
  const text = lesson(
    root,
    pv,
    story(root, pv, previous[0].pv[0]).why,
    { grade, previous, after },
    !!branch,
  )
  return { text, label: grade.label }
}
test('a blunder explains the checking queen lost to the knight and how to avoid it', () => {
  const [root, reply] = study('1.e4 e5 2.Qh5 Nc6 3.Qxe5+ Nxe5').moves.slice(4)
  const best = new Chess(root.before).move('Bc4')
  const { text, label } = explain(root, [line([best], 0)], line([reply], -800))
  assert.equal(label, 'Blunder')
  assert.match(text, /Black takes the queen with Nxe5.*Bc4.*e5.*no immediate recapture/)
})
test('a mistake by Black gives White the reply and keeps the evaluation sign', () => {
  const [root, ...pv] = study('1.e4 e5 2.Nf3 f6 3.Nxe5 fxe5 4.Qh5+').moves.slice(3)
  const best = new Chess(root.before).move('Nc6')
  const { text, label } = explain(root, [line([best], 10)], line(pv, 172))
  assert.equal(label, 'Mistake')
  assert.match(text, /White takes the pawn with Nxe5.*Nc6.*fxe5.*Qh5\+.*f7/)
})
test('Great compares the concrete runner-up and both evaluations for White', () => {
  const [root, reply] = study('1.e4 e5 2.Nf3').moves.slice(1)
  const alt = study('1.e4 d5 2.exd5').moves.slice(1)
  const { text, label } = explain(root, [line([root], 10), line(alt, 230)], line([reply], 10))
  assert.equal(label, 'Great move')
  assert.match(text, /d5.*0.10.*2.30.*White takes the pawn with exd5/)
})
test('a brilliant deflection identifies the offered piece, route and protector', () => {
  const game = positions[2],
    root = game.history.at(-1)!,
    pv = game.paths[0].moves
  const other = new Chess(root.before).moves({ verbose: true }).find((m) => m.lan !== root.lan)!
  const { text, label } = explain(
    root,
    [line([root, ...pv], 2, 'mate'), line([other], 0)],
    line(pv, 1, 'mate'),
  )
  assert.equal(label, 'Brilliant')
  assert.match(text, /queen on b8.*Nxb8.*d7.*Rd8#.*bishop on g5/)
})
test('a declined sacrifice and the line accepting it stay separate', () => {
  const g = positions[1],
    root = g.history.at(-1)!,
    other = new Chess(root.before).move('Be2')
  const previous = [line([root], 150), line([other], 98)],
    after = line(g.paths[1].moves, 150)
  const main = explain(root, previous, after)
  assert.equal(main.label, 'Brilliant')
  assert.match(main.text, /Nxe5.*Bxd1/)
  assert.doesNotMatch(main.text, /Nd5#/)
  const side = explain(root, previous, after, g.paths[0].moves)
  assert.match(side.text, /Bxd1/)
  assert.doesNotMatch(side.text, /prefers Nxe5/)
})
test('the d5 explanation ties the late check to a tested escape square', () => {
  const g = positions[0],
    root = g.history.at(-1)!,
    pv = g.paths[0].moves
  const text = lesson(root, pv, story(root, pv).why)
  assert.match(text, /Rf8#.*pawn on d5.*e6/)
})
test('the apparent pawn defender opens a checking line even when the PV declines the recapture', () => {
  const [root, ...pv] = study('1.e4 e5 2.Nf3 f6 3.Nxe5 Qe7 4.Nf3').moves.slice(3)
  const best = new Chess(root.before).move('Nc6')
  const { text } = explain(root, [line([best], 10)], line(pv, 172))
  assert.match(text, /fxe5.*Qh5\+.*f7/)
})
test('the Fried Liver shows why moving the knight to d5 can backfire', () => {
  const [root, ...pv] = study(
    '1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5 6.Nxf7 Kxf7 7.Qf3+',
  ).moves.slice(9)
  const best = new Chess(root.before).move('Na5')
  const { text, label } = explain(root, [line([best], 0)], line(pv, 151))
  assert.equal(label, 'Mistake')
  assert.match(text, /Nxf7.*Na5.*Kxf7.*Qf3\+.*knight on d5/)
})
test('a Great capture explains how the alternative lets the queen escape', () => {
  const [root, reply] = study('1.e4 e5 2.Qh5 Nc6 3.Qxe5+ Nxe5 4.Nf3').moves.slice(5)
  const alt = study('1.e4 e5 2.Qh5 Nc6 3.Qxe5+ Nge7 4.Qf4').moves.slice(5)
  const { text, label } = explain(root, [line([root], -630), line(alt, -21)], line([reply], -614))
  assert.equal(label, 'Great move')
  assert.match(text, /Nxe5 answers the check.*queen.*Nge7.*Qf4/)
  assert.equal(text.split('Nxe5').length, 3)
})
