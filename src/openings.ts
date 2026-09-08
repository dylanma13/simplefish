import type { Move } from 'chess.js'
import { eco, verified } from './book-data'

export const diagram = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
function table(text: string) {
  return new Map(
    text.split('\n').map((line): [string, string] => {
      const [key, name] = line.split('\t')
      return [key, name]
    }),
  )
}
const names = table(eco)
const choices = table(verified)

export function openingName(fen: string) {
  const match = names.get(diagram(fen))
  return match ? { eco: match.slice(0, 3), name: match.slice(4) } : undefined
}
export function lastOpening(moves: Move[]) {
  for (let i = Math.min(moves.length, 48) - 1; i >= 0; i--) {
    const label = openingName(moves[i].after)
    if (label) return label
  }
}
export function bookChoices(fen: string) {
  return choices.get(diagram(fen))?.split(' ') ?? []
}
export function verifiedMove(m: Move) {
  return bookChoices(m.before).includes(m.lan)
}
