import { Chess, type Move, type Color, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import {
  attacks,
  describe,
  distance,
  file,
  king,
  other,
  rank,
  recaptures,
  turnFor,
  type Insight,
} from './facts'
import { mates } from './safety'
import { clearance } from './depth'

// Verify the rook swing, the mating capture and the rook's contribution.
// This is a threat if the opponent does nothing, never a forced mate.
function swings(board: Chess, side: Color) {
  const k = king(board, other(side))
  const queens = board.findPiece({ type: 'q', color: side }).filter((q) => distance(q, k) <= 2)
  if (!queens.length) return []
  const b = turnFor(board, side)
  if (!b) return []
  return b.findPiece({ type: 'r', color: side }).flatMap((s) => {
    if (!queens.some((q) => file(q) !== file(s))) return []
    return b.moves({ square: s, verbose: true }).flatMap((lift) => {
      if (
        lift.captured ||
        lift.san.endsWith('+') ||
        rank(lift.to) !== rank(s) ||
        !queens.some((q) => file(q) === file(lift.to))
      )
        return []
      const mate = mates(lift.after, side).find(
        (t) =>
          queens.includes(t.from) &&
          t.to[0] === lift.to[0] &&
          distance(t.to, k) === 1 &&
          attacks(new Chess(t.after), lift, t.to),
      )
      if (!mate || mates(b.fen(), side).some((t) => t.lan === mate.lan)) return []
      const without = new Chess(lift.after)
      without.remove(lift.to)
      if (mates(without.fen(), side).some((t) => t.lan === mate.lan)) return []
      return [{ lift, mate }]
    })
  })
}
export function stopLift(m: Move, alternative?: Move, played?: Move): Insight | undefined {
  if (!'qbr'.includes(m.piece) || m.captured || /[+#]$/.test(m.san)) return
  const b = new Chess(m.before),
    a = new Chess(m.after)
  for (const { lift, mate } of swings(a, a.turn())) {
    if (!attacks(a, m, lift.to) || b.attackers(lift.to, m.color).includes(m.from)) continue
    const capture = recaptures(lift).find((t) => t.from === m.to)
    if (!capture) continue
    const recapture = recaptures(capture).find((t) => t.from === mate.from)
    const lead =
      recapture && m.piece === 'q'
        ? `${color(recapture.color)} can take the queen back with ${notation([recapture])}, but the attacking rook is gone.`
        : ''
    let comparison = ''
    if (
      played &&
      alternative &&
      played.before === alternative.before &&
      played.after === m.before &&
      alternative.from !== lift.from &&
      alternative.color === lift.color &&
      alternative.after !== m.before
    ) {
      const alt = new Chess(alternative.after)
      const same = alt.moves({ verbose: true }).find((t) => t.lan === m.lan)
      if (same) {
        const after = new Chess(same.after)
        const defense = after.get(played.from)
        if (
          defense &&
          defense.color === alternative.color &&
          after.moves({ verbose: true }).some((t) => t.lan === lift.lan) &&
          !attacks(after, same, lift.to)
        ) {
          after.remove(played.from)
          if (attacks(after, same, lift.to))
            comparison = ` ${alternative.san} leaves the ${names[defense.type]} on ${played.from}, blocking the line from ${m.to} to ${lift.to}.`
        }
      }
    }
    return {
      theme: 'defense',
      title: `Stop the rook swing to ${lift.to}`,
      why: `${m.san} covers ${lift.to}. The idea behind ${lift.san} is to support ${mate.san}, but ${capture.san} takes the rook first.`,
      follow: (lead + comparison).trim() || undefined,
    }
  }
}
export function liftPlan(m: Move): Insight | undefined {
  if (!'rq'.includes(m.piece) || m.captured || m.san.endsWith('+')) return
  const b = new Chess(m.before),
    a = new Chess(m.after)
  for (const { lift, mate } of swings(a, m.color)) {
    if (m.piece === 'r' ? lift.from !== m.to || rank(m.from) === rank(m.to) : mate.from !== m.to)
      continue
    if (recaptures(lift).length) continue
    if (
      m.piece === 'q' &&
      swings(b, m.color).some((s) => s.lift.lan === lift.lan && s.mate.to === mate.to)
    )
      continue
    return {
      theme: 'attack',
      title: 'Bring the rook to the ' + lift.to[0] + '-file',
      why: `${m.san} sets up ${lift.san}. From ${lift.to} the rook would protect the queen on ${mate.to}, so ${mate.san} is the threat if ${color(a.turn())} does nothing.`,
    }
  }
}

// A pawn blocking a diagonal can appear to offer a knight or bishop.
// Check for a newly exposed queen capture, and for a queen check made
// possible by the clearance. Require a legal, non-recapturable target.
export function offerPoint(m: Move, take: Move, pv: Move[]): Insight | undefined {
  if (
    m.captured ||
    take.before !== m.after ||
    take.to !== m.to ||
    take.piece !== 'p' ||
    !take.captured ||
    !['b', 'n', 'r'].includes(m.piece)
  )
    return
  const b = new Chess(take.after)
  const moves = b.moves({ verbose: true })
  const queen = moves.find((t) => t.captured === 'q' && clearance(take, t) && !recaptures(t).length)
  const intro = `${m.san} offers the ${names[m.piece]} on ${m.to}.`
  if (queen)
    return {
      theme: 'tactic',
      title: 'The pawn is tied to the queen',
      why: `${intro} If ${color(take.color)} takes with ${take.san}, the pawn leaves ${take.from} and opens the line from ${queen.from} to ${queen.to}. ${queen.san} wins the queen for the ${names[m.piece]}.`,
    }
  const directly = moves.find(
    (t) => t.piece === 'q' && /[+#]$/.test(t.san) && clearance(m, t) && !recaptures(t).length,
  )
  // A second piece can clear the rest of the file by recapturing.
  const recapture = moves.find(
    (t) =>
      t.to === take.to &&
      t.captured &&
      t.piece !== 'q' &&
      b
        .findPiece({ type: 'q', color: m.color })
        .some(
          (q) =>
            file(q) === file(t.from) && file(q) === file(m.from) && file(q) === file(take.from),
        ),
  )
  const next = recapture && turnFor(new Chess(recapture.after), m.color)
  const delayed = next
    ?.moves({ verbose: true })
    .find(
      (t) =>
        t.piece === 'q' &&
        t.to === take.from &&
        /[+#]$/.test(t.san) &&
        clearance(m, t) &&
        clearance(recapture!, t) &&
        !recaptures(t).length,
    )
  const check = directly ?? delayed
  if (!check) return
  const why = directly
    ? `${intro} Moving it off ${m.from} clears the queen’s path from ${check.from} to ${check.to}. After ${take.san}, ${check.san} gives check.`
    : `${intro} After ${take.san} ${recapture!.san}, the pawn has left ${take.from} and both ${m.from} and ${recapture!.from} are clear. The queen can now come down the ${check.from[0]}-file with ${check.san} if left unchecked.`
  const chosen = pv[0]?.lan === take.lan
  const actual = pv.findIndex(
    (t) => t.lan === check.lan && t.color === m.color && t.san === check.san,
  )
  const follow =
    chosen && actual > 1 && actual <= 5
      ? `In this line the check comes after ${notation(pv.slice(0, actual))}.`
      : undefined
  return { theme: 'sacrifice', title: `Clear a path for ${check.san}`, why, follow }
}

// Look for the attack lost when a pawn interrupts an enemy bishop or
// queen. Restrict this to a direct line to the king or its shelter.
export function interruptRay(m: Move, b: Chess, a: Chess): Insight | undefined {
  if (m.piece !== 'p' || m.captured) return
  const k = king(a, m.color),
    enemy = other(m.color)
  for (const from of b.attackers(m.to, enemy)) {
    if (!'bqr'.includes(b.get(from)!.type) || file(from) === file(m.from)) continue
    const dx = Math.sign(file(m.to) - file(from)),
      dy = Math.sign(rank(m.to) - rank(from))
    let f = file(m.to) + dx,
      r = rank(m.to) + dy
    while (f >= 0 && f < 8 && r > 0 && r <= 8) {
      const s = ('abcdefgh'[f] + r) as Square
      if (
        distance(k, s) <= 1 &&
        b.attackers(s, enemy).includes(from) &&
        !a.attackers(s, enemy).includes(from)
      ) {
        const defender = a.attackers(m.to, m.color).find((t) => a.get(t)?.type === 'p')
        const supported = a
          .findPiece({ type: 'n', color: m.color })
          .find((t) => attacks(a, m, t) && distance(t, king(a, enemy)) <= 3)
        const note = supported
          ? ` The pawn also supports the knight on ${supported}.`
          : defender
            ? ` The pawn on ${defender} backs up ${m.to}.`
            : ''
        return {
          theme: 'interference',
          title: 'Cut off the ' + names[b.get(from)!.type] + ' on ' + from,
          why: `${m.san} blocks the line from the ${describe(b, from)} to ${s}, next to the king on ${k}.${note}`,
        }
      }
      if (b.get(s)) break
      f += dx
      r += dy
    }
  }
}

// A queen can appear to have a protected mating square, yet a single
// defender can take it. Test the check, then test the legal recapture.
export function contactCheck(m: Move, a: Chess): Insight | undefined {
  if (m.piece !== 'q' || m.captured || a.inCheck()) return
  const k = king(a, a.turn())
  if (distance(m.to, k) > 2) return
  const turn = turnFor(a, m.color)
  const checks =
    turn
      ?.moves({ square: m.to, verbose: true })
      .filter((t) => t.san.endsWith('+') && distance(t.to, k) === 1 && !t.captured) ?? []
  for (const check of checks) {
    const pawn = a.attackers(check.to, m.color).find((t) => a.get(t)?.type === 'p')
    if (!pawn) continue
    const replies = new Chess(check.after).moves({ verbose: true })
    const capture = replies.find((t) => t.to === check.to && t.captured === 'q')
    if (!capture || replies.length !== 1) continue
    return {
      theme: 'attack',
      title: 'The fight for ' + check.to,
      why: `${m.san} lines up ${check.san}. The pawn on ${pawn} protects ${check.to}, so the king can’t take the queen. But the ${describe(a, capture.from)} can still answer with ${capture.san}.`,
    }
  }
}

// Only attribute a discovered mating threat to a queen move if the line
// shows the blocker leaving and the queen itself delivering the threat.
export function delayedBattery([m, r, n]: Move[], a: Chess): Insight | undefined {
  if (
    m.piece !== 'q' ||
    m.captured ||
    !n ||
    n.from === m.to ||
    n.san.endsWith('+') ||
    r.to === m.to
  )
    return
  const mate = mates(n.after, m.color).find((t) => t.from === m.to && clearance(n, t))
  if (!mate || mates(m.after, m.color).length || a.get(n.from)?.color !== m.color) return
  return {
    theme: 'battery',
    title: 'Prepare mate on ' + mate.to,
    why: `${m.san} lines the queen up with ${mate.to}. The ${describe(a, n.from)} is in the way for now.`,
    follow: `After ${r.san}, ${n.san} clears ${n.from} and threatens ${mate.san}.`,
  }
}

export function unsafeCapture(m: Move, b: Chess, a: Chess): Insight | undefined {
  if (m.captured || m.piece === 'k' || b.inCheck() || a.inCheck()) return
  const k = king(b, m.color)
  const shield = b
    .findPiece({ type: 'p', color: m.color })
    .filter((s) => distance(s, k) <= 2 && Math.abs(file(s) - file(k)) <= 1)
  for (const take of shield.flatMap((s) => b.moves({ verbose: true, square: s }))) {
    if (take.piece !== 'p' || !take.captured || take.captured === 'p' || take.san.endsWith('+'))
      continue
    const mate = mates(take.after, other(m.color))[0]
    if (!mate || mates(a.fen(), other(m.color)).length) continue
    if (!attacks(a, m, take.to) && !attacks(a, m, mate.to)) continue
    return {
      theme: 'defense',
      title: 'Keep the king covered',
      why: `${m.san} leaves the pawn on ${take.from} in place. Taking the ${names[take.captured]} with ${take.san} instead would allow ${mate.san}.`,
    }
  }
}

// A quiet king move can change which checks work even when neither side
// has a mating threat. Compare the same legal move in both positions.
export function changeOfChecks(m: Move, b: Chess, a: Chess): Insight | undefined {
  if (m.piece !== 'k' || m.captured || b.inCheck() || a.inCheck()) return
  const attack = turnFor(b, a.turn())
  if (!attack) return
  const now = a.moves({ verbose: true })
  const before = attack.moves({ verbose: true })
  const changed = before.filter(
    (t) => t.san.endsWith('+') && now.some((u) => u.lan === t.lan && !/[+#]$/.test(u.san)),
  )
  const cleared = changed.find((t) => t.captured) ?? changed[0]
  if (!cleared) return
  const more = now.find(
    (t) =>
      t.captured &&
      t.san.endsWith('+') &&
      before.some((u) => u.lan === t.lan && !/[+#]$/.test(u.san)),
  )
  const same = now.find((t) => t.lan === cleared.lan)!
  return {
    theme: 'kingSafety',
    title: 'Change the available checks',
    why: `With the king on ${m.from}, ${cleared.san} would give check. After ${m.san}, ${same.san} no longer comes with check.`,
    follow: more
      ? `There is a trade-off. ${more.san} now takes the ${names[more.captured!]} with check.`
      : undefined,
  }
}
