import { Chess, SQUARES, type Move } from 'chess.js'
import { notation } from './game'
import { other, king, distance, attacks, describe, pawns, rank, file, type Insight } from './facts'
import { piecesLeft } from './conversions'

// Require a real route and stop tracking a pawn as soon as it leaves
// the square. A knight merely being able to jump there is insufficient.
export function foothold([m, ...line]: Move[], a: Chess): Insight | undefined {
  if (m.piece !== 'p' || m.captured || m.promotion || a.inCheck()) return
  let pawn = m,
    board = a
  for (const t of line.slice(0, 6)) {
    if (t.to === pawn.to || t.isEnPassant()) return
    if (t.from === pawn.to) {
      if (t.captured || t.promotion) return
      pawn = t
      board = new Chess(t.after)
    }
    if (t.color !== m.color || t.piece !== 'n' || !attacks(board, pawn, t.to)) continue
    const end = new Chess(t.after)
    const target = end
      .board()
      .flat()
      .find((p) => p && p.color !== m.color && 'rq'.includes(p.type) && attacks(end, t, p.square))
    if (!target) continue
    const prep = m === pawn ? m.san : `In the line after ${m.san}, ${notation([pawn])}`
    return {
      theme: 'route',
      title: 'Give the knight support on ' + t.to,
      why: `${prep} gives the knight a protected square on ${t.to}. With ${notation([t])} the knight attacks the ${describe(end, target.square)}, backed by the pawn on ${pawn.to}.`,
    }
  }
}

// Use a legal king move with and without this bishop as evidence that
// the diagonal actually bars entry. Never claim a fortress from this alone.
export function maneuver(path: Move[], a: Chess): Insight | undefined {
  const [m, r, n] = path
  if (m.captured || a.inCheck() || piecesLeft(m.after) > 5) return
  const enemy = other(m.color),
    k = king(a, enemy)
  if (m.piece === 'b') {
    const copy = new Chess(m.after)
    copy.remove(m.to)
    const gates = copy
      .moves({ verbose: true, square: k })
      .filter((t) => !a.get(t.to) && attacks(a, m, t.to))
    if (gates.length) {
      const gate = gates[0].to
      const ray = SQUARES.filter(
        (s) =>
          !a.get(s) &&
          s !== gate &&
          attacks(a, m, s) &&
          Math.abs(file(s) - file(gate)) === Math.abs(rank(s) - rank(gate)) &&
          distance(s, k) === 2,
      )
      return {
        theme: 'restriction',
        title: 'Keep the king out of ' + gate,
        why: `${m.san} controls ${gate}${ray.length ? ' and ' + ray[0] : ''} along the diagonal. Without the bishop on ${m.to}, the king on ${k} could step onto ${gate}.`,
      }
    }
  }
  if (m.piece === 'k' && !r?.san.endsWith('+')) {
    const targets = pawns(a, enemy).filter((s) => distance(m.to, s) <= 2)
    const fronts = targets.map((s) => ({
      s,
      front: SQUARES.find(
        (t) => file(t) === file(s) && rank(t) === rank(s) + (enemy === 'w' ? 1 : -1),
      ),
    }))
    const block = fronts.find(({ front }) => front && !a.get(front) && attacks(a, m, front))
    if (block)
      return {
        theme: 'blockade',
        title: 'Watch the advance to ' + block.front,
        why: `${m.san} brings the king within one step of ${block.front}, directly in front of the pawn on ${block.s}.`,
      }
  }
  if (!n || n.from !== m.to || n.to === m.from || n.color !== m.color) return
  const after = new Chess(n.after)
  if (n.san.endsWith('+') && 'qrn'.includes(m.piece)) {
    return {
      theme: 'route',
      title: 'Set up a check from ' + n.to,
      why: `${m.san} sets up a check from ${n.to}. In this line ${r.san} is met by ${n.san}.`,
    }
  }
  const victim = after
    .board()
    .flat()
    .find((p) => p && p.color === enemy && 'qrbn'.includes(p.type) && attacks(after, n, p.square))
  if (victim)
    return {
      theme: 'route',
      title: 'Approach the ' + describe(after, victim.square),
      why: `After ${m.san} ${r.san}, the same ${m.piece === 'k' ? 'king' : 'piece'} plays ${n.san} to attack the ${describe(after, victim.square)}.`,
    }
}
