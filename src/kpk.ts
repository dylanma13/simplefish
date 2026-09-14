import { Chess, type Color, type Move, type Square } from 'chess.js'
import { color } from './game'
import { data } from './kpkData'
import { file, king, rank } from './facts'

let bits: string | undefined
const index = (s: Square) => 8 * (rank(s) - 1) + file(s)
type Outcome = Color | 'draw'
// Index the same solved positions as Kpk.java. A fresh FEN cannot tell
// us about repetition. Avoid the fifty-move boundary even at max distance.
export function pawnOutcome(fen: string): Outcome | undefined {
  const [placement, turn, castle, , half] = fen.split(' ')
  if (
    !/^(?:KPk|Kkp)$/.test(
      placement
        .replace(/[^a-z]/gi, '')
        .split('')
        .sort()
        .join(''),
    ) ||
    castle !== '-' ||
    Number(half) > 62
  )
    return
  const b = new Chess(fen)
  const side = placement.includes('P') ? 'w' : 'b'
  const pawn = index(b.findPiece({ color: side, type: 'p' })[0])
  const flip = (side === 'b' ? 56 : 0) ^ (pawn % 8 > 3 ? 7 : 0)
  const p = pawn ^ flip
  const us = index(king(b, side)) ^ flip
  const them = index(king(b, side === 'w' ? 'b' : 'w')) ^ flip
  const slot = ((p >> 3) - 1) * 4 + (p & 7)
  const key = ((slot * 64 + us) * 64 + them) * 2 + Number(side !== turn)
  bits ??= atob(data)
  return bits.charCodeAt(key >> 3) & (1 << (key & 7)) ? side : 'draw'
}

function result(m: Move): Outcome | undefined {
  if (m.captured) return 'draw'
  if (!m.promotion) return pawnOutcome(m.after)
  const b = new Chess(m.after)
  if (
    b.isStalemate() ||
    b.isInsufficientMaterial() ||
    b.moves({ verbose: true }).some((r) => r.captured)
  )
    return 'draw'
  return m.color
}
const verdict = (v: Outcome) => (v === 'draw' ? 'a draw' : 'a win for ' + color(v))
export function pawnDecision(m: Move) {
  const before = pawnOutcome(m.before)
  if (!before || Number(m.before.split(' ')[4]) > 60) return
  const after = result(m)
  if (!after) return
  const lost = before !== after
  const moves = new Chess(m.before).moves({ verbose: true })
  // Prefer a natural promotion or a king move over a gratuitous minor-piece promotion.
  const priority = (t: Move) =>
    !t.promotion ? 1 : t.promotion === 'q' ? 3 : t.promotion === 'r' ? 2 : 0
  moves.sort((a, b) => priority(b) - priority(a))
  const keep = moves.filter((t) => result(t) === before)
  const only = keep.length === 1 && moves.length > 1
  const alternative = lost
    ? keep[0]
    : (moves.find((t) => t.piece === 'p' && priority(t) > 0 && result(t) !== after) ??
      moves.find((t) => priority(t) > 0 && result(t) !== after))
  let why = lost
    ? m.san + ' turns ' + verdict(before) + ' into ' + verdict(after) + '.'
    : m.san + ' leaves ' + verdict(after) + ' with best play.'
  const a = new Chess(m.after)
  const replies = a.moves({ verbose: true })
  const takes = replies.find((t) => t.captured)
  if (a.isStalemate())
    why += ' The king has no legal square and is not in check. That is stalemate.'
  else if (m.captured) why += ' Only the two kings remain.'
  else if (takes) why += ' ' + takes.san + ' leaves just the two kings.'
  else if (m.promotion && after === 'draw') why += ' A lone minor piece cannot mate a bare king.'
  else if (!m.promotion) {
    if (lost) {
      const correct = replies.filter((t) => result(t) === after)
      if (correct.length === 1 && replies.length > 1)
        why += ' ' + color(a.turn()) + ' must find ' + correct[0].san + ' to get that result.'
    }
    const flipped = new Chess(m.after)
    if (!flipped.inCheck() && flipped.setTurn(m.color)) {
      const other = pawnOutcome(flipped.fen())
      if (other && other !== after)
        why +=
          ' The turn matters. With the same pieces and ' +
          color(m.color) +
          ' to move instead, it would be ' +
          verdict(other) +
          '.'
    }
  }
  let follow: string | undefined
  if (alternative) {
    const out = result(alternative)!
    follow = alternative.san + (lost ? ' keeps ' : ' would leave ') + verdict(out) + '.'
    const r = new Chess(alternative.after)
    if (r.isStalemate()) follow = alternative.san + ' would stalemate the king.'
    else if (!alternative.promotion && !alternative.captured) {
      const saves = r.moves({ verbose: true }).filter((t) => result(t) === out)
      if (saves.length === 1 && r.moves().length > 1)
        follow += ' After ' + alternative.san + ', only ' + saves[0].san + ' preserves that result.'
      else if (saves[0]?.captured)
        follow += ' The king can take the pawn with ' + saves[0].san + '.'
    }
  }
  const title = lost
    ? before === 'draw'
      ? 'The draw slips away'
      : 'A missed win'
    : only
      ? 'The only move that ' + (after === 'draw' ? 'draws' : 'wins')
      : after === 'draw'
        ? 'A drawn pawn ending'
        : color(after) + ' can force a win'
  const grade = lost
    ? { label: 'Blunder', tone: 'bad' }
    : after !== 'draw' && after !== m.color
      ? { label: 'Already lost', tone: 'warn' }
      : { label: only ? 'Great move' : 'Best move', tone: 'good' }
  return { title, why, follow, grade }
}
