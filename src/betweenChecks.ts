import { Chess, type Move } from 'chess.js'
import { attacks, king, recaptures, other, turnFor, type Insight } from './facts'
import { color, notation } from './game'
import { materialResult } from './materialResult'

// A knight can expose two opposing rooks to each other. Verify the
// apparently natural trade, the inserted capture with check, and the
// delayed recapture after every legal reply to that check.
export function intermediateCheck(m: Move): (Insight & { proof: Move[] }) | undefined {
  if (m.piece !== 'n' || m.captured !== 'p' || m.san.endsWith('+')) return
  const b = new Chess(m.after)
  for (const sq of b.findPiece({ type: 'r', color: b.turn() })) {
    if (!attacks(b, m, sq)) continue
    const capture = b
      .moves({ square: sq, verbose: true })
      .find((t) => t.captured === 'r' && b.attackers(sq, m.color).includes(t.to))
    if (!capture || !recaptures(capture).length) continue
    const test = new Chess(m.after)
    test.put({ color: m.color, type: m.piece }, m.from)
    if (test.attackers(sq, m.color).includes(capture.to)) continue
    const check = new Chess(capture.after)
      .moves({ square: m.to, verbose: true })
      .find((t) => t.captured === 'p' && t.san.endsWith('+'))
    if (!check) continue
    const checked = new Chess(check.after)
    if (!attacks(checked, check, king(checked, capture.color))) continue
    const evasions = checked.moves({ verbose: true })
    if (!evasions.length || evasions.some((t) => t.piece !== 'k' || t.captured)) continue
    const backs = evasions.map((t) =>
      new Chess(t.after)
        .moves({ verbose: true })
        .find((r) => r.to === capture.to && r.captured === 'r' && !recaptures(r).length),
    )
    if (!backs.every((t) => t)) continue
    const result = materialResult([m, capture, check, evasions[0], backs[0]!])
    if (!result || Math.abs(result.net) !== 2) continue
    return {
      proof: [m, capture, check],
      theme: 'tactic',
      title: 'An in-between check wins a second pawn',
      why: `${m.san} takes the pawn on ${m.to} and uncovers the rook on ${capture.to}. Both the rook and the knight now attack the rook on ${sq}.`,
      follow: `If ${color(capture.color)} tries ${capture.san}, ${color(m.color)} can insert ${check.san} before taking back. Every legal king move still allows a recapture on ${capture.to}, for example ${evasions[0].san} ${backs[0]!.san}. The rooks come off and ${color(m.color)} has picked up both pawns.`,
    }
  }
}

// Replay all three captures in the alternative position. If the last
// one no longer checks, show exactly what the extra tempo buys.
export function checkAvoided(first: Move, proof: Move[]) {
  let b = new Chess(first.after)
  const played: Move[] = []
  for (const step of proof) {
    const t = b
      .moves({ square: step.from, verbose: true })
      .find((m) => m.lan === step.lan && m.captured === step.captured)
    if (!t || b.isGameOver()) return
    played.push(t)
    b = new Chess(t.after)
  }
  if (b.inCheck() || b.isGameOver()) return
  const rook = played[1]
  const escape = b.moves({ square: rook.to, verbose: true }).find((t) => t.captured === 'r')
  if (!escape) return
  return `With the king on ${king(b, first.color)}, the same idea fails. After ${notation(played)}, the knight’s capture comes without check, so ${color(first.color)} has time for ${escape.san}.`
}

export function kingSidestep(m: Move): Insight | undefined {
  if (
    m.piece !== 'k' ||
    m.captured ||
    m.san.endsWith('+') ||
    m.isKingsideCastle() ||
    m.isQueensideCastle()
  )
    return
  const b = new Chess(m.before)
  if (b.inCheck()) return
  const enemy = other(m.color)
  const knights = b.findPiece({ type: 'n', color: enemy })
  if (
    !knights.length ||
    !b.findPiece({ type: 'r', color: enemy }).length ||
    !b.findPiece({ type: 'r', color: m.color }).length
  )
    return
  const test = turnFor(b, enemy)
  if (!test) return
  for (const sq of knights) {
    for (const t of test.moves({ square: sq, verbose: true })) {
      const idea = intermediateCheck(t)
      if (!idea) continue
      const after = checkAvoided(m, idea.proof)
      if (after)
        return {
          theme: 'defense',
          title: 'Step out of the knight check',
          why: `${m.san} removes a tactical problem. With the king on ${m.from}, ${notation(idea.proof)} would let the knight take a second pawn with check before the rook is recaptured.`,
          follow: after,
        }
    }
  }
}
