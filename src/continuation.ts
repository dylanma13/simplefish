import { Chess, type Move } from 'chess.js'
import { notation } from './game'
import { names } from './ideas'
import {
  attacks,
  center,
  describe,
  distance,
  file,
  king,
  other,
  structure,
  castle,
  capturedSquare,
} from './facts'
import { clearance } from './depth'

// The score and best line belong to the selected engine. These observations
// use only the game record. End a thread if the original unit disappears.
export function continuation(root: Move, game: Move[], text: string) {
  if (!game.length || root.after !== game[0].before || root.promotion || castle(root)) return
  const a = new Chess(root.after),
    side = root.color,
    enemy = other(side)
  const notes: { score: number; detail: string }[] = []
  const add = (m: Move, score: number, tail: string) => {
    if (!text.includes(notation([m])) && !text.includes(m.san + ' ') && !text.includes(m.san + '.'))
      notes.push({ score, detail: `In the game, ${notation([m])} ${tail}.` })
  }
  let at = root.to,
    cleared = true
  let steps = 0
  for (const [index, m] of game.slice(0, 12).entries()) {
    if (index > 0 && m.before !== game[index - 1].after) return
    if (
      (m.captured && capturedSquare(m) === at) ||
      (castle(m) && (root.piece === 'r' || root.piece === 'k') && m.color === side)
    )
      break
    if (m.to === root.from && !(m.color === side && m.piece === 'b' && cleared)) cleared = false
    if (m.color !== side) continue
    const b = new Chess(m.after)
    if (m.from === at) {
      steps++
      const label = names[root.piece]
      if (m.promotion) {
        add(
          m,
          12,
          `completes the pawn’s run from ${root.to}${m.san.endsWith('+') ? ' with check' : ''}`,
        )
        break
      }
      if (m.captured && m.captured !== 'p' && steps <= 2 && !text.includes(m.san))
        add(m, 8, `uses that same ${label} to take the ${names[m.captured]} on ${m.to}`)
      if (
        !m.captured &&
        !/[+#]$/.test(m.san) &&
        root.piece !== 'k' &&
        m.to !== root.from &&
        index <= 5
      ) {
        const k = king(b, enemy)
        const target = b
          .board()
          .flat()
          .filter((p) => p && p.color === enemy && p.type !== 'k' && attacks(b, m, p.square))
          .find(
            (p) =>
              p &&
              (p.type === 'q' ||
                (p.type === 'r' && distance(m.to, k) > 2) ||
                (p.type === 'p' && distance(p.square, k) <= 1)),
          )
        if (target)
          add(
            m,
            7,
            `brings the same ${label} to ${m.to}, attacking the ${describe(b, target.square)}`,
          )
        else if (
          root.piece === 'p' &&
          structure(b, side).passed.includes(m.to) &&
          !structure(a, side).passed.includes(root.to)
        )
          add(m, 6, `leaves the ${m.to[0]}-pawn passed`)
      }
      at = m.to
      if (steps === 3) break
      continue
    }
    if (steps > 0) break
    if (
      cleared &&
      root.piece === 'p' &&
      m.piece === 'b' &&
      m.to === root.from &&
      'bg'.includes(m.to[0]) &&
      Math.abs(+m.from[1] - Number(m.to[1])) === 1 &&
      ['1', '8'].includes(m.from[1])
    ) {
      add(m, 5, 'uses the square the pawn vacated to develop the bishop on the long diagonal')
      cleared = false
    }
    if (
      m.piece === 'p' &&
      !m.captured &&
      !m.promotion &&
      attacks(a, root, m.to) &&
      attacks(b, root, m.to) &&
      !new Chess(root.before).attackers(m.to, side).includes(root.from)
    ) {
      if (center.includes(m.to) || Math.abs(file(m.to) - file(king(b, enemy))) <= 1)
        add(m, 6, `puts a pawn on ${m.to} with support from the ${describe(a, root.to)}`)
    }
    if (
      cleared &&
      clearance(root, m) &&
      a.get(m.from)?.type === m.piece &&
      a.get(m.from)?.color === side
    )
      add(
        m,
        8,
        `uses the line through ${root.from} that ${root.san} cleared for the ${names[m.piece]}`,
      )
    if (
      m.captured &&
      game[index - 1]?.to === m.to &&
      game[index - 1]?.captured &&
      m.from !== root.to &&
      m.to[0] === root.to[0] &&
      root.piece === 'r' &&
      b.attackers(m.to, side).includes(at)
    )
      add(m, 4, `leaves the ${names[m.piece]} on ${m.to} backed up by the rook on ${at}`)
  }
  return notes.sort((x, y) => y.score - x.score)[0]?.detail
}
