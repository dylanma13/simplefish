import { Chess } from 'chess.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeMove } from '../src/describeMove'
import { shelterAttack } from '../src/kingAttack'
import { findOffer } from '../src/verdict'
const fen = 'r3r1k1/pp1q1pp1/2pbb1n1/3p3p/3P4/2N1BP1P/PPP3PN/R2QR1K1 b - - 0 16'
const path = (san: string, start = fen) => {
  const board = new Chess(start)
  return san.split(' ').map((s) => board.move(s))
}
test('the shield sacrifice is an attack on g2, not just a material recovery', () => {
  const [root, ...pv] = path('Bxh3 gxh3 Nh4 Ng4 hxg4 fxg4 Re6 Bf2 Rh6')
  const detail = describeMove({ root, pv, offer: findOffer(root, new Chess(root.after), pv) })
  assert.match(detail.title, /king.*g2/)
  assert.match(detail.why, /gxh3.*g2.*Nh4.*Qxh3.*Qg2#.*knight/)
  assert.match(detail.follow!, /Ng4.*blocking.*d7 to h3.*hxg4.*Re6.*Rh6/)
  assert.doesNotMatch(detail.why, /force|wins|inevitable/i)
})
test('the queen may arrive before or after the knight, and the queen can defend', () => {
  for (const san of ['Bxh3 gxh3 Qxh3 Qd2 Nh4', 'Bxh3 gxh3 Nh4 f4 Qxh3 Qd2']) {
    const [root, ...pv] = path(san)
    const detail = shelterAttack(root, pv)!
    assert.match(detail.why, /Qg2#/)
    assert.match(detail.follow!, /Qd2.*g2.*Qg2\+.*Qxg2/)
    assert.doesNotMatch(detail.follow!, /Ng4/)
  }
})
test('same mating mechanism with the colors reversed', () => {
  const [root, ...pv] = path(
    'Bxh6 gxh6 Nh5 Ng5 hxg5 fxg5',
    'r2qr1k1/ppp3pn/2n1bp1p/3p4/3P3P/2PBB1N1/PP1Q1PP1/R3R1K1 w - - 0 16',
  )
  const detail = shelterAttack(root, pv)!
  assert.match(detail.why, /g7.*Qxh6.*Qg7#/)
  assert.match(detail.follow!, /Ng5.*d2 to h6/)
})
test('an existing defender, a missing queen or an unrelated branch cannot support this claim', () => {
  for (const start of [
    fen.replace('pp1q1pp1', 'pp3pp1'),
    fen.replace('PPP3PN/R2QR1K1', 'PPP1R1PN/R2Q2K1'),
  ]) {
    const [root, ...pv] = path('Bxh3 gxh3 Nh4', start)
    assert.equal(shelterAttack(root, pv), undefined)
  }
  const [root, ...pv] = path('Bxh3 gxh3 Nh4 Ng4')
  const [, alt] = path('Bxh3 Re2')
  assert.equal(shelterAttack(root, [alt, ...pv.slice(1)]), undefined)
})
