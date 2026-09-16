import { Chess, type Move } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import { capturedSquare, type Idea } from './facts'
import { acceptedIdea } from './sacrifice'

// Require the same enemy slider to be excluded from two successive
// checks. Restore the pawn to its original square and verify each
// proposed defensive capture, rather than relying on an attack map.
export function blockDefender(root: Move, game: Move[]): Idea | undefined {
  if (root.piece !== 'p' || root.captured || root.promotion || game.length < 4) return
  const hits: { m: Move; defense: Move }[] = []
  for (const [i, m] of game.slice(0, 8).entries()) {
    if (
      m.before !== (i ? game[i - 1].after : root.after) ||
      m.from === root.to ||
      capturedSquare(m) === root.to ||
      m.to === root.from
    )
      return
    if (m.color !== root.color || !/[+#]$/.test(m.san)) continue
    const b = new Chess(m.after)
    if (b.get(root.from)) return
    b.remove(root.to)
    b.put({ type: 'p', color: root.color }, root.from)
    const defense = b
      .moves({ verbose: true })
      .find(
        (t) =>
          t.to === m.to &&
          t.captured &&
          'qrb'.includes(t.piece) &&
          !new Chess(m.after).attackers(m.to, t.color).includes(t.from),
      )
    if (!defense) continue
    const earlier = hits.find(
      (t) =>
        t.defense.from === defense.from &&
        t.defense.piece === defense.piece &&
        !game
          .slice(game.indexOf(t.m) + 1, i + 1)
          .some((s) => s.from === defense.from || s.to === defense.from),
    )
    if (earlier)
      return {
        title: 'Cut off the ' + names[defense.piece],
        why: `${root.san} blocks the ${names[defense.piece]} on ${defense.from} in the game continuation. The pawn on ${root.to} keeps it from answering both ${notation([earlier.m])} and ${notation([m])}.`,
        follow: `With the pawn back on ${root.from}, ${color(defense.color)} could answer ${earlier.m.san} with ${earlier.defense.san} or ${m.san} with ${defense.san}.`,
      }
    hits.push({ m, defense })
  }
}

// Sometimes the defender in the game takes the bait while the engine
// moves away. Keep this as a separate conditional example.
export function playedCombination(root: Move, pv: Move[], game: Move[]): Idea | undefined {
  const [take, offer, accept] = game
  if (
    !root.san.endsWith('+') ||
    !accept ||
    !pv[0] ||
    take.lan === pv[0].lan ||
    take.to !== root.to ||
    take.captured !== root.piece ||
    offer.piece !== 'q' ||
    !offer.san.endsWith('+') ||
    accept.captured !== 'q' ||
    accept.to !== offer.to ||
    !game.at(-1)?.san.endsWith('#') ||
    game.at(-1)?.color !== root.color ||
    game.some((t, i) => t.before !== (i ? game[i - 1].after : root.after))
  )
    return
  const mate = acceptedIdea(offer, game.slice(2))
  if (!mate) return
  return {
    title: 'The danger of taking back',
    why: `${root.san} gives check. In the game, ${color(take.color)} chose ${take.san} and ran into the queen sacrifice ${offer.san}. ${mate.why}`,
    follow: `${mate.follow ?? ''} SimpleFish instead looks at ${notation(pv, 3)}.`,
  }
}
