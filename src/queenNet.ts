import { Chess, type Move } from 'chess.js'
import { attacks, distance, king, turnFor, type Insight } from './facts'
import { names } from './ideas'
import { color, notation } from './game'
import { escapes } from './depth'

// Test a threat only, with the opponent's intervening move omitted.
// Insist on the king taking the queen and verify a mate for *every*
// legal response to the next rook check. No claim about other defenses.
function sacrificeNet(setup: Move) {
  if (setup.piece !== 'q' || setup.captured || /[+#]$/.test(setup.san)) return
  const b = new Chess(setup.after)
  if (b.isGameOver()) return
  const k = king(b, b.turn())
  if (
    !b
      .findPiece({ type: 'r', color: b.turn() })
      .some((s) => distance(s, k) === 1 && attacks(b, setup, s))
  )
    return
  const free = turnFor(b, setup.color)
  if (!free) return
  for (const offer of free.moves({ square: setup.to, verbose: true })) {
    if (offer.captured !== 'r' || !offer.san.endsWith('+')) continue
    const answers = new Chess(offer.after).moves({ verbose: true })
    if (answers.length !== 1 || answers[0].piece !== 'k' || answers[0].captured !== 'q') continue
    const [take] = answers
    for (const check of new Chess(take.after).moves({ verbose: true })) {
      if (check.piece !== 'r' || !check.san.endsWith('+')) continue
      const replies = new Chess(check.after).moves({ verbose: true })
      if (!replies.length || replies.length > 3 || replies.some((t) => t.piece !== 'k')) continue
      const branches: Move[][] = []
      for (const reply of replies) {
        const mate = new Chess(reply.after)
          .moves({ verbose: true })
          .find((t) => t.from === check.to && t.san.endsWith('#'))
        if (!mate) break
        branches.push([offer, take, check, reply, mate])
      }
      if (branches.length === replies.length) return branches
    }
  }
}

// Replay the named defense and find a new legal answer to the same
// sequence. A promotion can change a distant square's protection.
function disrupts(line: Move[], defense: Move) {
  let b = new Chess(defense.after)
  for (let i = 0; i < line.length; i++) {
    const expected = line[i]
    const move = b
      .moves({ square: expected.from, verbose: true })
      .find((t) => t.lan === expected.lan && t.captured === expected.captured)
    if (!move) break
    b = new Chess(move.after)
    if (move.san.endsWith('+')) {
      const takes = b
        .moves({ square: defense.to, verbose: true })
        .find((t) => t.to === move.to && t.captured === move.piece)
      if (takes)
        return `After ${defense.san}, the ${names[defense.promotion ?? defense.piece]} on ${defense.to} can answer ${move.san} with ${takes.san}.`
    }
  }
}

export function queenNet(setup: Move, defense?: Move): Insight | undefined {
  const lines = sacrificeNet(setup)
  if (!lines) return
  const [main, ...others] = lines
  const [offer, take, check] = main
  const variations = lines.map((seq) => notation(seq.slice(3))).join(' or ')
  const why = `${setup.san} threatens a queen sacrifice. If ${color(setup.color)} gets time for ${offer.san}, ${take.san} is forced. The rook then gives check with ${check.san}.`
  const resource = defense && defense.before === setup.after && disrupts(main, defense)
  return {
    theme: 'net',
    title: 'A queen sacrifice to draw out the king',
    why,
    follow:
      (others.length
        ? 'The king has ' + lines.length + ' replies in that line. Each leads to mate'
        : 'The line ends in mate') +
      ' with ' +
      variations +
      '.' +
      (resource ? ' ' + resource : ''),
  }
}

// Link a historical pawn push to a later threat only if the pawn
// survives, the whole path agrees, and removing it creates a legal flight.
export function playedNet(root: Move, game: Move[]): Insight | undefined {
  if (
    root.piece !== 'p' ||
    root.promotion ||
    root.captured ||
    game.length < 2 ||
    /[+#]$/.test(root.san)
  )
    return
  const b = new Chess(root.after)
  for (let i = 0; i < Math.min(8, game.length); i++) {
    const m = game[i]
    if (
      m.before !== (i ? game[i - 1].after : root.after) ||
      m.to === root.to ||
      m.from === root.to ||
      m.isEnPassant()
    )
      return
    if (m.color !== root.color || m.piece !== 'q') continue
    const net = sacrificeNet(m)
    if (!net) continue
    for (const seq of net) {
      const effect = escapes(root, [...game.slice(0, i + 1), ...seq])
      if (!effect || !attacks(b, root, effect.square) || effect.move !== seq.at(-1)) continue
      const other = net.find((s) => s[3].lan !== seq[3].lan)
      return {
        theme: 'net',
        title: 'Take away ' + effect.square + ' from the king',
        why: `${root.san} puts the pawn on ${root.to} where it controls ${effect.square}. In the game, ${notation([m])} set up a queen sacrifice. If the threat goes unanswered, ${color(root.color)} can play ${notation(seq, 5)}.`,
        follow:
          `Without the pawn on ${root.to}, the king could escape to ${effect.square} after ${effect.move.san.replace('#', '+')}.` +
          (other
            ? ` If the king tries ${other[3].san} instead of ${seq[3].san}, ${other[4].san} is mate too.`
            : ''),
      }
    }
  }
}
