import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describeMove } from '../src/describeMove'
import { findOffer } from '../src/verdict'
import { protection } from '../src/purpose'
import { mateNet, lineOpened } from '../src/mateNet'
import { checkedGrade, type Decision } from '../src/decision'
import { combination } from '../src/combination'
import { quality } from '../verifier/quality.mjs'
const examples = readFileSync('engine/benchmarks/puzzles-1.4.csv', 'utf8').split(/\r?\n/)
function puzzle(id: string) {
  const [, , , fen, solution] = examples
    .find((row) => row.startsWith('development,' + id + ','))!
    .split(',')
  const b = new Chess(fen)
  const [, root, ...pv] = solution.split(' ').map((s) => b.move(s))
  const detail = describeMove({ root, pv, offer: findOffer(root, new Chess(root.after), pv) })
  return { root, pv, detail, text: [detail.title, detail.why, detail.follow].join(' ') }
}
test('a recapture creates the target for the queen fork', () => {
  assert.match(puzzle('0017R').text, /Nxc4.*Qa4\+.*forks.*king.*knight.*Qxc4/)
  assert.match(puzzle('005HG').text, /fork.*e5.*h1.*f3.*blocks.*Qxe5/)
})
test('the route to d7 is more important than an incidental blockade', () => {
  const { root, pv, text } = puzzle('006om')
  assert.match(text, /fork.*Nc5.*Nd7\+.*king.*rook.*Nxb8/)
  assert.equal(combination([root, ...pv.slice(0, 3)]), undefined)
  assert.equal(combination([root, ...puzzle('0017R').pv]), undefined)
})
test('a pinned knight cannot capture the checking queen, and the rook is identified', () => {
  assert.match(puzzle('001kG').text, /fork.*knight on f6.*pinned.*king on f7.*rook on f1/)
})
test('a deflection opens the c-file, without repeated sacrifice prose', () => {
  const { text } = puzzle('001h8')
  assert.match(text, /Deflect.*Rxh7.*c7.*c-file.*Rxc8\+/)
  assert.equal(text.split('offers the queen').length, 2)
  assert.match(puzzle('003wQ').text, /f6 and f4.*rook on f8.*Rxf1/)
  assert.match(puzzle('00DZe').text, /skewer.*king on e3.*bishop on f2.*Bxf2/)
})
test('a real defender can recapture on the target square', () => {
  const b = new Chess('4k3/8/2b5/8/4P3/8/3P4/4K3 w - - 0 1')
  const m = b.move('d3')
  assert.match(protection(m, new Chess(m.before), b)!.why, /Bxe4.*dxe4/)
})
test('checkmate distinguishes a closed back rank from a smothered king', () => {
  const g = new Chess('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')
  assert.match(mateNet(g.move('Ra8#'))!.title, /Back-rank/)
  const h = new Chess('6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1')
  assert.match(mateNet(h.move('Nf7#'))!.title, /Smothered/)
  const f = new Chess()
  const [, , weak, mate] = ['g4', 'e5', 'f3', 'Qh4#'].map((s) => f.move(s))
  assert.match(lineOpened(weak, mate)!, /f3.*f2.*h4/)
})
test('a verifier veto preserves moves, terms and scores and never intensifies an error', () => {
  const { root, pv } = puzzle('006om')
  const score = {
    amount: 100,
    depth: 12,
    type: 'cp',
    score: '+1.00',
    pv,
    beforeTerms: [1, 2, 3, 4, 5, 6, 7],
  }
  const local: Decision = {
    previous: [{ ...score, pv: [root, ...pv] }],
    after: score,
    grade: { label: 'Brilliant', tone: 'good' },
  }
  const checked = checkedGrade(local, 'blunder')
  assert.equal(checked.grade.label, 'Unclear')
  assert.equal(checked.after, score)
  assert.equal(checked.previous, local.previous)
  assert.equal(
    checkedGrade({ ...local, grade: { label: 'Inaccuracy', tone: 'warn' } }, 'blunder').grade.label,
    'Inaccuracy',
  )
  const candidate = { mate: false, move: 'a1b1', value: 200 }
  const answer = { mate: false, move: 'g8g7', value: -200 }
  assert.equal(quality([candidate], [answer], candidate.move), 'sound')
  assert.equal(quality([candidate], [{ ...answer, value: 300 }], 'b1d1'), 'blunder')
})
