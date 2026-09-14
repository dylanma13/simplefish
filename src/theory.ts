import { Chess, type Move } from 'chess.js'
import { notes } from './theory-data'
import { diagram } from './openings'
import { notation } from './game'
import type { Insight } from './facts'

type Note = {
  title: string
  why: string
  example?: string
  reply?: string
  point?: string
}

export function openingIdea([move, reply]: Move[]): Insight | undefined {
  if (!move || Number(move.before.split(' ')[5]) > 16) return
  const entry = (notes as Record<string, Note>)[diagram(move.before) + ' ' + move.lan]
  if (!entry) return
  const { title, why, example, point } = entry
  // Tie an illustrative variation to the selected defense. Do not imply
  // that a teaching example is forced or the engine's exact continuation.
  if (example && reply && reply.before === move.after && reply.lan === entry.reply) {
    const board = new Chess(move.after)
    const path = example.split(' ').map((s) => board.move(s, { strict: true }))
    return {
      title,
      why,
      theme: 'opening',
      follow: `One example is ${notation(path, path.length)}. ${point}`,
    }
  }
  return { title, why, theme: 'opening' }
}
