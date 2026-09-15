import { Chess, SQUARES, type Move } from 'chess.js'
import { color } from './game'
import { names } from './ideas'
import { connected, piecesLeft } from './conversions'
import { center, other, joined, points, structure } from './facts'
import { intermezzo } from './intermezzo'
import { dangerReport } from './safety'
// Prefer a current, playable capture over a count of attacked squares.
// A protected target may still be vulnerable if its defender is pinned.
function immediatePressure(board: Chess, best?: Move) {
  const us = board.turn(),
    them = other(us)
  const candidates = board
    .moves({ verbose: true })
    .filter((m) => m.captured && m.captured !== 'p' && m.lan === best?.lan)
    .sort((a, b) => points[b.captured!] - points[a.captured!])
  for (const m of candidates) {
    const answer = new Chess(m.after)
    if (!answer.moves({ verbose: true }).some((r) => r.captured && r.to === m.to))
      return (
        color(us) +
        ' can take the ' +
        names[m.captured!] +
        ' on ' +
        m.to +
        ' with ' +
        m.san +
        '. ' +
        color(them) +
        ' has no immediate recapture on that square.'
      )
  }
  for (const side of [us, them]) {
    const square = SQUARES.find(
      (s) =>
        board.get(s)?.color === side &&
        board.get(s)?.type !== 'k' &&
        board.attackers(s, other(side)).length >= 2 &&
        board.attackers(s, side).length === 1,
    )
    if (!square) continue
    const attackers = board.attackers(square, other(side))
    const guard = board.attackers(square, side)[0]
    return (
      color(other(side)) +
      ' attacks the ' +
      names[board.get(square)!.type] +
      ' on ' +
      square +
      ' from ' +
      joined(attackers) +
      '. Its only defender is the ' +
      names[board.get(guard)!.type] +
      ' on ' +
      guard +
      '.'
    )
  }
  return ''
}

export function overview(b: Chess, best?: Move) {
  const last = b.history({ verbose: true }).at(-1)
  const trap = last && intermezzo(last, [])

  const balance = SQUARES.reduce((v, s) => {
    const p = b.get(s)
    return p ? v + (p.color === 'w' ? 1 : -1) * points[p.type] : v
  }, 0)
  const notes = [
    dangerReport(b) || trap?.why || immediatePressure(b, best),
    balance === 0
      ? 'Material is balanced.'
      : color(balance > 0 ? 'w' : 'b') +
        ' leads by about ' +
        Math.abs(balance) +
        ' material point' +
        (Math.abs(balance) === 1 ? '' : 's') +
        '.',
  ]
  const central = center.filter((s) => b.get(s)?.type === 'p')
  if (central.length) notes.push('Central pawns occupy ' + joined(central) + '.')
  else if (piecesLeft(b.fen()) > 5) notes.push('No pawn occupies the four central squares.')
  for (const c of ['w', 'b'] as const) {
    const { passed, isolated, doubled } = structure(b, c)
    if (passed.length)
      notes.push(
        color(c) +
          (passed.length === 1
            ? ' has a passed pawn on '
            : connected(b, c).length === passed.length && passed.length === 2
              ? ' has connected passed pawns on '
              : ' has passed pawns on ') +
          joined(passed) +
          '.',
      )
    else if (doubled.length) notes.push(color(c) + ' has doubled pawns on ' + joined(doubled) + '.')
    else if (isolated.length)
      notes.push(
        color(c) +
          (isolated.length === 1 ? ' has an isolated pawn on ' : ' has isolated pawns on ') +
          joined(isolated) +
          '.',
      )
  }
  return notes.filter(Boolean).join(' ')
}
