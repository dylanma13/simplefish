import { Chess, SQUARES, type Color, type Move, type Square } from 'chess.js'
import { names } from './ideas'
export type Idea = { title: string; why: string; follow?: string }
export type Insight = Idea & { theme: string }
export const describe = (b: Chess, s: Square) => names[b.get(s)!.type] + ' on ' + s
export const capturedSquare = (m: Move): Square =>
  m.isEnPassant() ? ((m.to[0] + m.from[1]) as Square) : m.to
export const gain = (m: Move) =>
  (m.captured ? points[m.captured] : 0) + (m.promotion ? points[m.promotion] - 1 : 0)
export const recaptures = (m: Move) =>
  new Chess(m.after)
    .moves({ verbose: true })
    .filter((r) => r.captured && capturedSquare(r) === m.to)
export const turnFor = (board: Chess, side: Color) => {
  const copy = new Chess(board.fen())
  if (copy.turn() !== side && (copy.inCheck() || !copy.setTurn(side))) return
  return copy
}
export const center: Square[] = ['d4', 'e4', 'd5', 'e5']
export const files = 'abcdefgh'
export const file = (s: Square) => files.indexOf(s[0])
export const rank = (s: Square) => Number(s[1])
export const pawns = (b: Chess, c: Color) =>
  SQUARES.filter((s) => b.get(s)?.type === 'p' && b.get(s)?.color === c)
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
export const joined = (list: string[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(list)
export const points = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function structure(b: Chess, c: Color) {
  const own = pawns(b, c),
    enemy = pawns(b, other(c))
  const passed = own.filter(
    (s) =>
      !own.some((t) => file(t) === file(s) && (rank(t) - rank(s)) * (c === 'w' ? 1 : -1) > 0) &&
      !enemy.some(
        (t) => Math.abs(file(s) - file(t)) <= 1 && (rank(t) - rank(s)) * (c === 'w' ? 1 : -1) > 0,
      ),
  )
  const isolated = own.filter((s) => !own.some((t) => Math.abs(file(t) - file(s)) === 1))
  const doubled = own.filter((s) => own.some((t) => t !== s && file(t) === file(s)))
  return { passed, isolated, doubled }
}

export const castle = (m: Move) => m.isKingsideCastle() || m.isQueensideCastle()
export const attacks = (b: Chess, m: Move, s: Square) => b.attackers(s, m.color).includes(m.to)
export const distance = (s: Square, t: Square) =>
  Math.max(Math.abs(file(s) - file(t)), Math.abs(rank(s) - rank(t)))
export const isPawn = (b: Chess, s: Square, c: Color) =>
  b.get(s)?.color === c && b.get(s)?.type === 'p'
export const supports = (b: Chess, s: Square, c: Color) =>
  b.attackers(s, c).filter((t) => isPawn(b, t, c))
export const king = (b: Chess, c: Color) =>
  SQUARES.find((s) => b.get(s)?.type === 'k' && b.get(s)?.color === c)!
