import { Chess, type Move } from 'chess.js'
import { color } from './game'
import { gain, joined, recaptures } from './facts'
import { names } from './ideas'

// Count both sides through the *same* leaf. Don't describe an unfinished
// trade as a profit, or use a long unrelated series to explain the first move.
export function materialResult(path: Move[]) {
  if (!path.length || path.some((m, i) => i && path[i - 1].after !== m.before)) return
  const end = path.at(-1)!
  const changes = path.filter((m) => gain(m))
  const last = changes.at(-1)
  if (
    !last ||
    path.indexOf(last) >= 10 ||
    /[+#]$/.test(end.san) ||
    new Chess(end.after).isGameOver() ||
    (last === end && recaptures(last).length)
  )
    return
  const net = changes.reduce((n, m) => n + (m.color === 'w' ? 1 : -1) * gain(m), 0)
  if (!net) return
  const side = net > 0 ? 'w' : 'b'
  const who = color(side)
  const promotes = changes.filter((t) => t.promotion)
  if (promotes.length) {
    if (
      promotes.length !== 1 ||
      promotes[0] !== last ||
      last.color !== side ||
      path.slice(path.indexOf(last) + 1).some((m) => m.from === last.to)
    )
      return
    return { net, text: `${last.san} turns ${who}’s pawn into a ${names[last.promotion!]}.` }
  }
  // Cancel like-for-like captures so a pawn trade does not bury a lost piece.
  const counts = new Map<string, number>()
  for (const m of changes) {
    const name = names[m.captured!]
    counts.set(name, (counts.get(name) ?? 0) + (m.color === side ? 1 : -1))
  }
  const inventory = (direction: number) =>
    joined(
      [...counts]
        .filter(([, n]) => n * direction > 0)
        .map(([name, count]) => {
          const n = Math.abs(count)
          return n === 1 ? 'a ' + name : (n === 2 ? 'two' : n) + ' ' + name + 's'
        }),
    )
  const takes = inventory(1),
    gives = inventory(-1)
  const text = gives
    ? who + ' trades ' + gives + ' for ' + takes
    : who + ' gains ' + takes + ' on balance'
  return { net, text: `In the line shown, ${text}.` }
}
