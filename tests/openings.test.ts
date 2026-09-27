import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { inBook, opening, study } from '../src/game'
import { openingIdea } from '../src/theory'
import { bookChoices, lastOpening, verifiedMove } from '../src/openings'
import { eco, verified } from '../src/book-data'
import { notes } from '../src/theory-data'

test('the opening index contains unique legal positions and legal choices', () => {
  const names = eco.split('\n')
  assert.ok(names.length > 3800)
  assert.equal(new Set(names.map((s) => s.split('\t')[0])).size, names.length)
  for (const row of names) {
    const [fen, name] = row.split('\t')
    assert.match(name, /^[A-E][0-9]{2} .+/)
    new Chess(fen + ' 0 1')
  }
  for (const row of verified.split('\n')) {
    const [fen, choices] = row.split('\t')
    const b = new Chess(fen + ' 0 1')
    for (const lan of choices.split(' ')) {
      assert(verifiedMove(b.move(lan)))
      b.undo()
    }
  }
  assert.ok(bookChoices(new Chess().fen()).length >= 4)
})
test('recognition and book grades work across a move-order transposition', () => {
  const a = study('d4 Nf6 c4 e6 Nc3 Bb4').moves
  const b = study('c4 Nf6 Nc3 e6 d4 Bb4').moves
  assert.equal(opening(a), opening(b))
  assert.equal(lastOpening(b)?.eco, 'E20')
  assert.ok(inBook(a))
  assert.ok(inBook(b))
  assert.match(openingIdea([b.at(-1)!])!.why, /cannot legally recapture on e4/)
  assert.equal(inBook(study('Nf3 Nf6 Ng1 Ng8 Nf3').moves), false)
})
test('opening notes switch illustrations when the opponent changes defense', () => {
  const a = study('e4 c5 Nf3 d6 d4 cxd4 Nxd4').moves
  const b = study('e4 c5 c3').moves
  assert.match(openingIdea(a.slice(1))!.follow!, /half-open c-file/)
  assert.equal(openingIdea(b.slice(1))!.follow, undefined)
  assert.match(openingIdea(b.slice(2))!.why, /d4/)
  assert.equal(inBook(study('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d6').moves), false)
})
test('all illustrative lines and their first responses replay from the exact diagram', () => {
  for (const [key, note] of Object.entries(notes)) {
    const [fen, lan] = [key.slice(0, key.lastIndexOf(' ')), key.slice(key.lastIndexOf(' ') + 1)]
    const b = new Chess(fen + ' 0 1')
    const m = b.move(lan)
    assert.equal(openingIdea([m])?.title, note.title)
    if ('example' in note) {
      const path = note.example.split(' ').map((s) => b.move(s, { strict: true }))
      assert.equal(note.reply, path[0].lan)
      assert.ok(openingIdea([m, ...path])!.follow?.includes(note.point))
    }
  }
})
