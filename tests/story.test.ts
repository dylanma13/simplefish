import assert from 'node:assert/strict'
import { test } from 'node:test'
import { story } from '../src/story'
import { study } from '../src/analysis'
import { positions } from './positions'
const view = (game: number, i: number) => {
  const p = positions[game]
  return Object.values(story(p.history.at(-1)!, p.paths[i].moves)).join(' ')
}
test('the main explanation shows the geometry behind mate and the actual reply', () => {
  assert.match(view(0, 0), /e6.*Rf8#/)
  assert.match(view(2, 0), /Nxb8.*d7.*Rd8#.*g5/)
  assert.match(view(2, 0), /only legal/)
  assert.match(view(3, 0), /Kxf7.*Qf3\+.*knight on d5.*Nc3/)
  assert.match(view(1, 0), /Nd5#/)
  assert.match(view(1, 1), /Qxh5/)
  assert.doesNotMatch(view(1, 1), /mate/)
})
test('a quiet pawn move explains the central break, including the pieces it hits', () => {
  const [root, ...rest] = study('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.c3 Nf6 5.d4').moves.slice(6)
  assert.match(story(root, rest).why, /c3.*d4.*Nf6.*bishop on c5.*pawn on e5/)
})
test('an exposed queen is treated as a loss even when the move gives check', () => {
  const [root, ...rest] = study('1.e4 e5 2.Qh5 Nc6 3.Qxe5+ Nxe5 4.Nf3').moves.slice(4)
  assert.match(story(root, rest).title, /Nxe5 takes the queen/)
  assert.match(story(root, rest).why, /e5.*without an immediate recapture/)
})
test('the normal explanation shows the legal defense that the blunder lost', () => {
  const [m, reply] = study('1.f3 e5 2.g4 Qh4#').moves.slice(2)
  const better = study('1.f3 e5 2.e4').moves.at(-1)!
  assert.match(story(m, [reply], better).why, /Qh4#.*e4.*Qh4\+.*g3/)
})
