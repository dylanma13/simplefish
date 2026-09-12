import { Chess, SQUARES, type Move } from 'chess.js'
import { color } from './game'
import { describe, distance, joined, king, rank } from './facts'

// Only inspect the final, legal mating position. Removing the king is
// important for rook/bishop rays that run through its starting square.
export function mateNet(m: Move) {
  const b = new Chess(m.after)
  if (!m.san.endsWith('#') || !b.isCheckmate()) return
  const k = king(b, b.turn())
  const checking = b.attackers(k, m.color)
  const checker = checking[0]
  const piece = describe(b, checker)
  const ring = SQUARES.filter((s) => distance(s, k) === 1)
  const open = ring.filter((s) => b.get(s)?.color !== b.turn())
  const trapped = ring.filter((s) => b.get(s)?.color === b.turn())
  const checkType = b.get(checker)!.type
  if (checkType === 'n' && checking.length === 1 && !open.length)
    return {
      title: 'Smothered mate',
      why: `The knight on ${checker} checks the king on ${k}. Its own pieces occupy ${joined(trapped)}, and a knight check cannot be blocked.`,
    }
  const back = rank(k) === (b.turn() === 'w' ? 1 : 8)
  const guards = b.attackers(checker, m.color)
  const contact = distance(k, checker) === 1 && guards[0]
  const probe = new Chess(m.after)
  probe.remove(k)
  const flights = open.filter(
    (s) => s !== checker && !probe.attackers(s, m.color).includes(checker),
  )
  const extra = flights.length && probe.attackers(flights[0], m.color)[0]
  const squares = extra && flights.filter((s) => probe.attackers(s, m.color).includes(extra))
  const cover =
    extra && squares && squares.length
      ? ` The ${describe(b, extra)} covers ${joined(squares)}.`
      : ''
  const captured = contact
    ? ` The ${describe(b, contact)} protects ${checker}, so the king cannot take the ${checkType === 'q' ? 'queen' : piece}.`
    : ''
  if (checking.length > 1)
    return {
      title: 'Double check and mate',
      why: `The ${joined(checking.map((s) => describe(b, s)))} both give check. Only a king move could answer both checks, and the king on ${k} has no safe square.${cover}`,
    }
  if (
    back &&
    rank(checker) === rank(k) &&
    'rq'.includes(checkType) &&
    trapped.some((s) => rank(s) !== rank(k))
  ) {
    const blocks = trapped.filter((s) => rank(s) !== rank(k))
    return {
      title: 'Back-rank mate',
      why: `The ${piece} checks along the back rank. ${color(b.turn())}’s own ${blocks.length === 1 ? 'piece blocks' : 'pieces block'} ${joined(blocks)}.${cover}${captured}`,
    }
  }
  if (contact)
    return {
      title: 'Checkmate',
      why: `The ${piece} checks from right next to the king on ${k}, so nothing can interpose.${captured}${cover}`,
    }
  if (trapped.length)
    return {
      title: 'Checkmate',
      why: `The ${piece} checks the king on ${k}. ${color(b.turn())}’s own pieces occupy ${joined(trapped)}.${cover} No legal move stops the check.`,
    }
}

export function lineOpened(blunder: Move, mate: Move) {
  if (blunder.piece === 'k' || !mate.san.endsWith('#')) return
  const b = new Chess(mate.after)
  if (b.get(blunder.from)) return
  const k = king(b, blunder.color)
  const source = b.attackers(k, mate.color).find((s) => 'brq'.includes(b.get(s)!.type))
  if (!source) return
  b.put({ type: blunder.piece, color: blunder.color }, blunder.from)
  if (!b.attackers(k, mate.color).includes(source))
    return `${blunder.san} clears ${blunder.from}, opening the ${describe(b, source)}’s line to the king on ${k}.`
}
