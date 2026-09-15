import { Chess, SQUARES, type Move } from 'chess.js'
import { names } from './ideas'
import { color, notation } from './game'
import {
  attacks,
  capturedSquare,
  castle,
  describe,
  distance,
  file,
  king,
  other,
  points,
  rank,
  recaptures,
  structure,
  turnFor,
  type Insight,
} from './facts'

// Explain why a defensive move matters by replaying the same threat
// on each side of the move. Geometric coverage alone is not a recapture.
export function protection(move: Move, before: Chess, after: Chess): Insight | undefined {
  if (move.captured || castle(move) || move.promotion || before.inCheck() || after.inCheck()) return
  const us = move.color,
    them = other(us)
  const targets = SQUARES.filter((s) => {
    const own = before.get(s)
    if (
      !own ||
      own.color !== us ||
      own.type === 'k' ||
      s === move.from ||
      !before.isAttacked(s, them)
    )
      return false
    return (!before.isAttacked(s, us) && attacks(after, move, s)) || !after.isAttacked(s, them)
  }).sort((x, y) => points[before.get(y)!.type] - points[before.get(x)!.type])
  if (!targets.length) return
  const free = turnFor(before, them)
  if (!free) return
  for (const target of targets) {
    const victim = describe(before, target)
    for (const from of before.attackers(target, them)) {
      const early = free
        .moves({ square: from, verbose: true })
        .find((t) => t.to === target && t.captured && !t.promotion)
      if (!early || recaptures(early).length) continue
      const attempt = after.moves({ square: from, verbose: true }).find((t) => t.lan === early.lan)
      if (!attempt && !after.isAttacked(target, them) && 'brq'.includes(early.piece)) {
        const test = new Chess(move.after)
        test.remove(move.to)
        if (!test.attackers(target, them).includes(from)) continue
        const cost = after
          .moves({ square: from, verbose: true })
          .find((t) => t.to === move.to && t.captured)
        const back = cost && recaptures(cost)[0]
        if (cost && !back) continue
        return {
          theme: 'interpose',
          title: 'Block the attack on ' + target,
          why: `The ${describe(before, from)} could take the ${victim} with ${early.san}. ${move.san} blocks that line on ${move.to}.`,
          follow:
            back && cost
              ? `If ${color(them)} tries ${cost.san} instead, ${color(us)} can answer ${back.san}.`
              : undefined,
        }
      }
      if (!attempt || (points[early.piece] < points[early.captured!] && early.piece !== 'k'))
        continue
      const back = recaptures(attempt).find((r) => r.from === move.to)
      if (back)
        return {
          theme: 'guard',
          title: 'Protect the ' + victim,
          why: `Before ${move.san}, ${color(them)} could take the ${victim} with ${early.san} without an immediate recapture. From ${move.to}, the ${names[move.piece]} can answer ${attempt.san} with ${back.san}.`,
        }
    }
    const k = king(before, them)
    if (
      distance(k, target) === 1 &&
      attacks(after, move, target) &&
      free.moves({ square: k, verbose: true }).some((t) => t.to === target) &&
      !after.moves({ square: k, verbose: true }).some((t) => t.to === target)
    )
      return {
        theme: 'guard',
        title: 'Keep the king away from ' + target,
        why: `${move.san} protects the ${victim}. The king on ${k} could have taken it, but ${target} is now covered by the ${names[move.piece]} on ${move.to}.`,
      }
  }
}

function room(m: Move, b: Chess, a: Chess): Insight | undefined {
  const side = m.color,
    k = king(b, side)
  if (
    m.piece !== 'p' ||
    distance(k, m.from) !== 1 ||
    rank(k) !== (side === 'w' ? 1 : 8) ||
    !'abcgh'.includes(k[0]) ||
    a.get(m.from) ||
    b.inCheck()
  )
    return
  const front = (board: Chess) =>
    board.moves({ square: k, verbose: true }).filter((t) => rank(t.to) !== rank(k))
  const free = turnFor(a, side)
  if (!free || front(b).length || !front(free).some((t) => t.to === m.from)) return
  if (!SQUARES.some((s) => a.get(s)?.color === other(side) && 'rq'.includes(a.get(s)!.type))) return
  return {
    theme: 'safety',
    title: 'An escape square on ' + m.from,
    why: `${m.san} gives the king on ${k} a way off the back rank. Before the pawn moved, the king had no legal move to the next rank. Now it can step to ${m.from}.`,
  }
}

function route(path: Move[], before: Chess, after: Chess): Insight | undefined {
  const [m] = path
  const us = m.color,
    them = other(us)
  const passed = structure(after, us).passed
  for (const [i, t] of path.slice(1, 8).entries()) {
    if (
      t.to === m.to ||
      t.from === m.to ||
      (t.isEnPassant() && capturedSquare(t) === m.to) ||
      castle(t)
    )
      break
    if (t.color !== us) continue
    const b = new Chess(t.after)
    if (t.to === m.from && !path.slice(1, i + 1).some((u) => u.to === m.from)) {
      const hit = SQUARES.find(
        (s) => b.get(s)?.color === them && 'kqr'.includes(b.get(s)!.type) && attacks(b, t, s),
      )
      if (
        hit ||
        t.piece === 'k' ||
        (t.piece === 'r' &&
          !b.findPiece({ type: 'p', color: us }).some((s) => file(s) === file(t.to)))
      ) {
        const ending = hit
          ? ` and ${b.get(hit)?.type === 'k' ? 'checks' : 'attacks'} the ${describe(b, hit)}`
          : t.piece === 'k'
            ? ' to bring the king into play'
            : ' on a file free of its own pawns'
        return {
          theme: 'clearance',
          title: 'Make room for the ' + names[t.piece],
          why: `${m.san} vacates ${m.from}. In this line ${notation([t])} uses that square${ending}.`,
        }
      }
    }
    if (
      !attacks(after, m, t.to) ||
      !attacks(b, m, t.to) ||
      before.attackers(t.to, us).includes(m.from)
    )
      continue
    const answer = path[i + 2],
      back = path[i + 3]
    if (
      answer?.captured &&
      answer.to === t.to &&
      back?.from === m.to &&
      back.to === t.to &&
      back.captured
    )
      return {
        theme: 'prepare',
        title: 'Back up ' + t.san,
        why: `${m.san} puts the ${names[m.piece]} where it can support ${t.to}. That matters after ${notation([t])}. If ${color(them)} takes with ${answer.san}, ${back.san} takes back.`,
      }
    if (t.piece === 'p' && passed.includes(t.from))
      return {
        theme: 'passer',
        title: 'Help the passed pawn advance',
        why: `${m.san} covers the next step for the passed pawn on ${t.from}. In the line with ${notation([t])}, the ${names[m.piece]} on ${m.to} protects it on ${t.to}.`,
      }
    if (
      t.piece === 'n' &&
      !t.captured &&
      !t.san.endsWith('+') &&
      rank(t.to) * (us === 'w' ? 1 : -1) >= (us === 'w' ? 5 : -4)
    ) {
      const pawnChallenge = b
        .findPiece({ type: 'p', color: them })
        .some(
          (s) =>
            Math.abs(file(s) - file(t.to)) === 1 &&
            (rank(s) - rank(t.to)) * (us === 'w' ? 1 : -1) > 0,
        )
      if (!pawnChallenge && !b.moves({ verbose: true }).some((r) => r.to === t.to && r.captured))
        return {
          theme: 'outpost',
          title: 'Prepare a knight outpost on ' + t.to,
          why: `${m.san} supports ${t.to}. In this line ${notation([t])} puts the knight there. No enemy pawn on a neighboring file can advance to chase it away.`,
        }
    }
  }
}

// Track a king over multiple moves only if the distance to a concrete
// objective shrinks and the objective survives the entire journey.
function kingWalk(path: Move[], b: Chess, a: Chess): Insight | undefined {
  const [m] = path
  if (m.piece !== 'k' || castle(m) || a.findPiece({ type: 'q', color: other(m.color) }).length)
    return
  const side = m.color,
    enemy = other(side)
  const targets = [
    ...structure(a, enemy).passed,
    ...structure(a, side).passed,
    ...a.findPiece({ type: 'p', color: enemy }),
  ]
  const walk = [m]
  for (const next of path.slice(1, 8))
    if (next.color === side && next.piece === 'k') walk.push(next)
  for (const target of targets) {
    if (distance(m.to, target) >= distance(m.from, target) || b.get(target)?.type !== 'p') continue
    for (const end of walk.slice(1)) {
      if (distance(end.to, target) > 1 || distance(end.to, target) >= distance(m.to, target))
        continue
      if (
        path
          .slice(1, path.indexOf(end) + 1)
          .some(
            (t) =>
              t.from === target || t.to === target || (t.captured && capturedSquare(t) === target),
          )
      )
        break
      const own = a.get(target)?.color === side
      return {
        theme: 'route',
        title: (own ? 'Escort the passer on ' : 'Approach the pawn on ') + target,
        why: `${m.san} brings the king closer to the pawn on ${target}. In this line the king reaches ${end.to} with ${notation([end])}, where it ${own ? 'protects' : 'attacks'} that pawn.`,
      }
    }
  }
}

export function purpose(path: Move[], before: Chess, after: Chess): Insight | undefined {
  const [m] = path
  if (m.promotion || castle(m) || after.inCheck()) return
  const walk = kingWalk(path, before, after)
  if (walk) return walk
  if (m.captured || before.inCheck()) return
  return room(m, before, after) ?? route(path, before, after)
}
