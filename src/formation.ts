import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { notation } from './game'
import {
  attacks,
  center,
  describe,
  distance,
  file,
  isPawn,
  joined,
  king,
  other,
  pawns,
  rank,
  structure,
  supports,
  turnFor,
  type Insight,
} from './facts'
import { names } from './ideas'

// Explain a file or diagonal only when the pieces actually see each other.
export function battery(m: Move, a: Chess): Insight | undefined {
  if (m.captured) return
  const side = m.color,
    them = other(side),
    k = king(a, them)
  if (m.piece === 'r') {
    const partner = a
      .findPiece({ type: 'r', color: side })
      .find((t) => file(t) === file(m.to) && attacks(a, m, t))
    if (!partner) return
    const forward = (rank(m.to) - rank(partner)) * (side === 'w' ? 1 : -1) > 0
    const [front, back] = forward ? [m.to, partner] : [partner, m.to]
    const enemy = pawns(a, them).find(
      (t) => file(t) === file(front) && a.attackers(t, side).includes(front),
    )
    const behind = m.from[0] === m.to[0]
    const open =
      !pawns(a, side).some((t) => file(t) === file(front)) &&
      !pawns(a, them).some((t) => file(t) === file(front))
    const extra = enemy
      ? ` The front rook attacks the pawn on ${enemy}.`
      : open
        ? ` Neither side has a pawn on the file.`
        : ''
    return {
      theme: 'battery',
      title: `${behind ? 'Keep the rooks doubled' : 'Double the rooks'} on the ${front[0]}-file`,
      why: `${m.san} ${behind ? 'keeps' : 'puts'} the rook on ${back} behind the one on ${front}. The rear rook can take over the file if the front rook moves away.${extra}`,
    }
  }
  if (m.piece !== 'q') return
  for (const bishop of a.findPiece({ type: 'b', color: side })) {
    if (!attacks(a, m, bishop) || file(bishop) === file(m.to) || rank(bishop) === rank(m.to))
      continue
    const target = pawns(a, them).find(
      (s) =>
        distance(s, k) <= 1 &&
        a.attackers(s, side).includes(bishop) &&
        distance(m.to, s) === distance(m.to, bishop) + distance(bishop, s) &&
        Math.abs(file(m.to) - file(s)) === Math.abs(rank(m.to) - rank(s)),
    )
    if (!target) continue
    return {
      theme: 'battery',
      title: `Line up against ${target}`,
      why: `${m.san} puts the queen behind the bishop on ${bishop}. The bishop attacks ${target} beside the king on ${k}. If the bishop captures there, the queen will protect it along the diagonal.`,
    }
  }
}

// Distinguish a passed pawn, a supported space gain and an actual pawn break.
export function pawnLever([m, r, n]: Move[], a: Chess): Insight | undefined {
  if (m.piece !== 'p' || m.captured || m.promotion) return
  const side = m.color,
    them = other(side),
    k = king(a, them)
  const step = side === 'w' ? 1 : -1
  const row = rank(m.to)
  const next = (m.to[0] + (row + step)) as Square
  const hits = pawns(a, them).filter((t) => attacks(a, m, t))
  const targets = hits.filter((t) => !center.includes(t))
  const our = pawns(a, side)
  const ourKing = king(a, side)
  if (distance(m.from, ourKing) === 1 && distance(m.to, ourKing) === 2 && !hits.length) {
    const invader = pawns(a, them).find(
      (s) =>
        Math.abs(file(s) - file(m.from)) === 1 &&
        rank(s) === rank(m.to) &&
        a.attackers(m.from, them).includes(s),
    )
    if (invader)
      return {
        theme: 'kingSafety',
        title: 'Move the pawn out of danger',
        why: `${m.san} gets the pawn off ${m.from}, where the enemy pawn on ${invader} could take it. That pawn still controls ${m.from} beside the king.`,
      }
  }
  const pieces = a
    .findPiece({ color: them, type: 'n' })
    .concat(a.findPiece({ color: them, type: 'b' }))
  if (pieces.some((s) => attacks(a, m, s))) return
  const support = supports(a, m.to, side)
  if (targets.length && !center.includes(m.to) && !hits.some((t) => center.includes(t))) {
    const target = targets[0]
    const ally = our.find((s) => rank(s) === row && Math.abs(file(s) - file(m.to)) === 1)
    const passed =
      ally &&
      file(target) === file(ally) &&
      !pawns(a, them).some(
        (t) => t !== target && Math.abs(file(ally) - file(t)) <= 1 && (rank(t) - row) * step > 0,
      )
    if (distance(k, target) === 1 && distance(k, m.to) <= 2) {
      const evasion = a
        .moves({ verbose: true, square: target })
        .find((t) => !t.captured && !t.promotion)
      return {
        theme: 'attack',
        title: 'Disrupt the king’s cover',
        why: `${m.san} attacks the pawn on ${target} in front of the king on ${k}.${support.length ? ' The pawn on ' + support[0] + ' supports the advance.' : ''}`,
        follow: evasion
          ? `After ${evasion.san}, the pawn on ${m.to} still controls ${target}.`
          : undefined,
      }
    }
    const pressure = a.attackers(target, side).filter((s) => s !== m.to)
    const otherAttack = pressure.length ? ` The ${describe(a, pressure[0])} also attacks it.` : ''
    let follow = ''
    if (r?.captured === 'p' && r.to === m.to && n?.piece === 'p' && n.to === m.to && n.captured) {
      const end = new Chess(n.after)
      const fileRooks = end
        .findPiece({ type: 'r', color: side })
        .filter((t) => file(t) === file(n.from))
      const facing = fileRooks.some((s) =>
        end.attackers(s, them).some((t) => file(t) === file(s) && end.get(t)?.type === 'r'),
      )
      if (facing)
        return {
          theme: 'break',
          title: 'Open the ' + n.from[0] + '-file',
          why: `${m.san} attacks the pawn on ${target}. After ${notation([r, n])}, the rooks face each other on the ${n.from[0]}-file.`,
        }
      if (structure(end, side).passed.includes(m.to))
        return {
          theme: 'break',
          title: 'Create a passed pawn',
          why: `${m.san} attacks the pawn on ${target}. After ${notation([r, n])}, the pawn on ${m.to} is passed. No enemy pawn on this file or either neighboring file can stop its advance.`,
        }
    }
    if (r?.captured && r.to === m.to && n?.captured && n.to === m.to)
      follow = `After ${r.san}, ${n.san} brings the ${names[n.piece]} to ${n.to}.`
    const take =
      passed &&
      ally &&
      a.moves({ verbose: true, square: target }).find((t) => t.to === m.to && t.captured)
    if (take && ally && structure(new Chess(take.after), side).passed.includes(ally)) {
      follow = `If ${take.san}, the pawn on ${ally} becomes a passed pawn.`
    }
    return {
      theme: 'break',
      title: `Challenge the pawn on ${target}`,
      why: `${m.san} attacks the pawn on ${target}.${otherAttack}${support.length ? ' The pawn on ' + support[0] + ' backs up the advance.' : ''}`,
      follow: follow || undefined,
    }
  }
  if (center.includes(m.to) || hits.length || structure(a, side).passed.includes(m.to)) return
  const front = our.find((t) => attacks(a, m, t) && !center.includes(t))
  if (
    front &&
    !center.some((t) => attacks(a, m, t) && isPawn(a, t, side)) &&
    (rank(front) - (side === 'w' ? 2 : 7)) * step >= 2
  )
    return {
      theme: 'chain',
      title: 'Support the advance on ' + front,
      why: `${m.san} builds a pawn chain from ${m.to} to ${front}. The pawn on ${m.to} protects the more advanced pawn on ${front}.`,
    }
  if (!a.get(next) && distance(next, k) <= 2 && distance(m.to, k) > distance(next, k)) {
    const shelter = pawns(a, them).filter(
      (t) =>
        distance(t, k) <= 1 &&
        Math.abs(file(t) - file(next)) === 1 &&
        rank(t) === rank(next) + step,
    )
    if (
      shelter.length &&
      turnFor(a, side)
        ?.moves({ verbose: true, square: m.to })
        .some((t) => t.to === next)
    )
      return {
        theme: 'attack',
        title: `Prepare a break at ${next}`,
        why: `${m.san} puts the pawn one step from ${next}. Advancing there would attack ${joined(shelter)}, part of the cover around the king on ${k}.`,
      }
  }
  if (distance(m.to, k) <= 2 && file(m.to) !== file(k)) {
    const near = SQUARES.filter((t) => distance(k, t) === 1 && attacks(a, m, t))
    if (near.length)
      return {
        theme: 'attack',
        title: 'Restrict the king on ' + k,
        why: `${m.san} takes ${joined(near)} away from the king on ${k}.${support.length ? ' The pawn on ' + support[0] + ' supports it.' : ''}`,
      }
  }
  if (
    r?.piece === 'p' &&
    r.captured === 'p' &&
    r.to === m.to &&
    n?.piece === 'p' &&
    n.to === m.to &&
    n.captured
  ) {
    const end = new Chess(n.after)
    const passed = structure(end, side).passed.includes(m.to)
    const open = ![...pawns(end, side), ...pawns(end, them)].some((t) => file(t) === file(n.from))
    const both = [side, them].every((c) =>
      end.findPiece({ type: 'r', color: c }).some((t) => file(t) === file(n.from)),
    )
    if (passed || (open && both))
      return {
        theme: 'break',
        title: 'Break through on ' + m.to,
        why: `${m.san} invites a pawn exchange. After ${notation([r, n])}, ${passed ? 'the pawn on ' + m.to + ' is passed' : 'the ' + n.from[0] + '-file opens between the rooks'}.${open && both && passed ? ' Both sides have a rook on the ' + n.from[0] + '-file.' : ''}`,
      }
  }
}

// Look for a move that unpins a piece by stepping off a line.
export function leavePin(m: Move, b: Chess): Insight | undefined {
  if (m.piece !== 'k' || m.captured || b.inCheck()) return
  for (const s of SQUARES) {
    const p = b.get(s)
    if (!p || p.color !== m.color || p.type === 'k' || !b.isAttacked(s, other(m.color))) continue
    const test = new Chess(m.before)
    test.remove(s)
    const attacker = test
      .attackers(m.from, other(m.color))
      .find(
        (t) =>
          'bqr'.includes(test.get(t)!.type) && !test.attackers(m.to, other(m.color)).includes(t),
      )
    if (attacker)
      return {
        theme: 'unpin',
        title: 'Break the pin on ' + s,
        why: `${m.san} steps off the line of the ${describe(b, attacker)}. The ${describe(b, s)} is no longer pinned to the king.`,
      }
  }
}
