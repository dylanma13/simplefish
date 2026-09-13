import { Chess, type Move, type Color, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import {
  structure,
  attacks,
  describe,
  pawns,
  recaptures,
  rank,
  file,
  joined,
  supports,
  type Insight,
} from './facts'

export const piecesLeft = (fen: string) => fen.split(' ')[0].match(/[qrbn]/gi)?.length ?? 0

// Verify the corner trap on the actual position. Include *every* legal
// move of the attacked bishop, including capturing the other bishop.
function confinedBishop(m: Move) {
  if (m.piece !== 'b' || m.captured) return
  const a = new Chess(m.after)
  for (const s of a.findPiece({ type: 'b', color: a.turn() })) {
    if (!attacks(a, m, s)) continue
    const retreats = a.moves({ square: s, verbose: true })
    if (!retreats.length || !retreats.every((t) => recaptures(t).length)) continue
    return `${m.san} attacks the bishop on ${s}. Every square it can move to (${joined(retreats.map((t) => t.to))}) allows an immediate capture.`
  }
}

// Look through consecutive exchanges. Allow one interposed attack on
// the last minor piece, but never blame the root for an unrelated trade.
export function pawnEnding(path: Move[]): Insight | undefined {
  const [m, r] = path
  const pieces = piecesLeft(m.before)
  if (!pieces || pieces > 4 || m.promotion) return
  if (!m.captured && !(r?.captured && r.to === m.to)) return
  let trap: string | undefined
  for (const [i, t] of path.slice(0, 6).entries()) {
    if (t.promotion || t.captured === 'p') return
    if (i > 0 && !t.captured) {
      if (trap || !(trap = confinedBishop(t))) return
    }
    if (i > 0 && t.captured && t.to !== path[i - 1].to) return
    if (piecesLeft(t.after)) continue
    const end = new Chess(t.after)
    if (end.isGameOver()) return
    const w = pawns(end, 'w'),
      b = pawns(end, 'b')
    const side = w.length > b.length ? 'w' : 'b'
    const strong = side === 'w' ? w : b,
      weak = side === 'w' ? b : w
    if (w.length === b.length) return
    const outcome = `${color(side)} has ${strong.length} pawn${strong.length === 1 ? '' : 's'} (${joined(strong)}) against ${weak.length}${weak.length ? ' (' + joined(weak) + ')' : ''} in the pawn ending.`
    const first = !m.captured ? confinedBishop(m) : undefined
    const lead =
      first ??
      (!m.captured
        ? `${m.san} allows ${r.san}.`
        : `${m.san} takes the ${names[m.captured!]} on ${m.to}.`)
    const sequence = notation(path.slice(0, i + 1), 6)
    const why =
      i === 0
        ? `${lead} ${outcome}`
        : `${lead} ${trap ? trap + ' ' : ''}The line ${sequence} leaves only kings and pawns.`
    const passer = structure(end, side).passed[0]
    const next = path
      .slice(i + 1, i + 7)
      .find((u) => u.color === side && u.piece === 'p' && !u.captured && strong.includes(u.from))
    const extra = passer
      ? ` The pawn on ${passer} is already passed.`
      : next
        ? ` In this line ${color(side)} later pushes with ${notation([next])}.`
        : ''
    return {
      theme: 'liquidation',
      title: 'Trade down to a pawn ending',
      why,
      follow: ((i ? outcome : '') + extra).trim() || undefined,
    }
  }
}

// A rook given for a minor piece can displace the pawn controlling
// the landing square. Require a verified route by the same knight.
export function exchangePlan(path: Move[]): Insight | undefined {
  const [root, take, back] = path
  if (!take || !back) return
  if (
    root.piece === 'r' &&
    root.captured &&
    'bn'.includes(root.captured) &&
    take.to === root.to &&
    take.captured === 'r' &&
    take.piece === 'p'
  ) {
    if (back.piece !== 'n' || back.captured || !attacks(new Chess(back.after), back, root.to))
      return
    const next = path.slice(3, 9).find((t) => t.from === back.to || t.to === back.to)
    const route = next?.from === back.to && next.to === root.to ? next : undefined
    if (!route) return
    const end = new Chess(route.after)
    const push = structure(end, root.color)
      .passed.filter((s) => structure(new Chess(root.before), root.color).passed.includes(s))
      .find(
        (s) => Math.abs(file(s) - file(route.to)) <= 1 && Math.abs(rank(s) - rank(route.to)) <= 2,
      )
    const protection = push && attacks(end, route, push)
    const blocker =
      push &&
      end
        .findPiece({ type: 'r', color: take.color })
        .find(
          (s) => file(s) === file(push) && rank(s) - rank(push) === (root.color === 'w' ? 1 : -1),
        )
    const bind =
      protection && push
        ? ` From there it protects the passed pawn on ${push}${blocker ? ', blockaded by the rook on ' + blocker : ''}.`
        : ''
    const targets = end
      .findPiece({ type: 'p', color: take.color })
      .filter((s) => attacks(end, route, s))
    return {
      theme: 'compensation',
      title: 'Give up the exchange for a knight post',
      why: `${root.san} gives up a rook for the ${names[root.captured]}. After ${take.san}, the pawn from ${take.from} sits on ${root.to} instead of guarding it. ${back.san} starts the knight’s route to that square.`,
      follow: `In this line ${notation([route])} puts the knight on ${root.to}${targets.length ? ', attacking ' + joined(targets) : ''}.${bind || (push ? ' ' + color(root.color) + ' also has a passed pawn on ' + push + '.' : '')}`,
    }
  }
  if (
    root.piece === 'r' &&
    !root.captured &&
    take.captured === 'r' &&
    take.to === root.to &&
    'bn'.includes(take.piece) &&
    back.captured === take.piece &&
    back.to === root.to &&
    back.piece === 'p'
  ) {
    const end = new Chess(back.after),
      def = supports(end, back.to, root.color)[0]
    if (def && structure(end, root.color).passed.includes(back.to))
      return {
        theme: 'compensation',
        title: 'Give up the exchange for a protected passer',
        why: `${root.san} offers a rook for the ${names[take.piece]}. After ${notation([take, back])}, the pawn on ${back.to} is passed and the pawn on ${def} protects it.`,
        follow: `${color(take.color)} must use a piece or the king to stop that pawn.`,
      }
  }
  const trade = root.captured ? path : path.slice(1)
  const [first, second, third] = trade
  if (
    first?.piece === 'q' &&
    first.captured === 'r' &&
    second?.piece === 'r' &&
    second.captured === 'q' &&
    third?.captured === 'r' &&
    first.to === second.to &&
    second.to === third.to &&
    (root === first || root.to === first.to)
  ) {
    return {
      theme: 'imbalance',
      title: 'Two rooks for a queen',
      why: `${notation(path.slice(0, root === first ? 3 : 4))} trades ${color(first.color)}’s queen for both rooks on ${first.to}.`,
      follow: `${color(first.color)} can coordinate the rooks on open files. The queen can switch sides more quickly and look for checks.`,
    }
  }
}

// A pawn deflection matters when it removes the guard of the very
// square used by the next advance. Verify that advance in the line.
export function lever([m, r, n, reply, next]: Move[], a: Chess): Insight | undefined {
  if (
    m.piece !== 'p' ||
    m.captured ||
    r?.piece !== 'p' ||
    r.captured !== 'p' ||
    r.to !== m.to ||
    !n
  )
    return
  if (n.piece === 'p' && !n.captured && a.attackers(n.to, r.color).includes(r.from)) {
    const end = new Chess(n.after)
    const queen = end.findPiece({ type: 'q', color: r.color }).find((t) => attacks(end, n, t))
    const duo =
      next?.piece === 'p' &&
      !next.captured &&
      rank(next.to) === rank(n.to) &&
      Math.abs(file(next.to) - file(n.to)) === 1 &&
      reply.to !== n.to
    if (queen || duo)
      return {
        theme: 'deflection',
        title: 'Draw the pawn away from ' + n.to,
        why: `${m.san} offers a pawn. After ${r.san}, the pawn from ${r.from} no longer guards ${n.to}, so ${n.san} gains space${queen ? ' while attacking the queen on ' + queen : ''}.`,
        follow: duo
          ? `After ${reply.san}, ${next.san} gives ${color(m.color)} side-by-side pawns on ${n.to} and ${next.to}.`
          : undefined,
      }
  }
  if (n.captured !== 'p' || n.to !== m.to || n.piece === 'p') return
  const end = new Chess(n.after)
  const guard = end
    .findPiece({ type: 'r', color: r.color })
    .find(
      (t) =>
        attacks(end, n, t) &&
        structure(end, m.color).passed.some(
          (s) =>
            s[0] === t[0] &&
            Math.abs(rank(s) - rank(t)) === 1 &&
            rank(t) - rank(s) === (m.color === 'w' ? 1 : -1),
        ),
    )
  if (guard)
    return {
      theme: 'break',
      title: 'Attack the blockading rook',
      why: `${m.san} tempts the pawn on ${r.from} away. After ${r.san}, ${n.san} attacks the rook on ${guard}, directly in front of the passed pawn.`,
    }
  const victim = end
    .findPiece({ type: 'r', color: r.color })
    .concat(pawns(end, r.color))
    .find((t) => attacks(end, n, t) && file(t) === file(n.to))
  const newlyPassed = structure(end, m.color).passed.find(
    (s) => !structure(a, m.color).passed.includes(s),
  )
  const outpost = end
    .findPiece({ type: 'n', color: m.color })
    .find((s) => attacks(end, n, s) && !a.attackers(s, m.color).includes(n.from))
  if (!victim && !newlyPassed && !outpost) return
  if (n.piece === 'r' && next?.from === n.to && next.piece === 'r' && reply.to !== n.to) {
    const b = new Chess(next.after)
    const target = pawns(b, r.color).find(
      (s) =>
        attacks(b, next, s) &&
        !attacks(end, n, s) &&
        b.attackers(s, m.color).some((t) => b.get(t)?.type === 'n'),
    )
    if (target) {
      const knight = b.attackers(target, m.color).find((t) => b.get(t)?.type === 'n')
      return {
        theme: 'break',
        title: 'Open a route for the rook',
        why: `${m.san} invites ${r.san}. After ${n.san}, the rook has a route up the ${n.to[0]}-file.`,
        follow: `After ${reply.san}, ${next.san} joins the knight on ${knight} in attacking the pawn on ${target}.`,
      }
    }
  }
  const consequence = newlyPassed
    ? `The pawn on ${newlyPassed} is now passed.`
    : victim
      ? `From ${n.to} the ${names[n.piece]} attacks the ${describe(end, victim)}.`
      : `The ${names[n.piece]} now supports the knight on ${outpost}.`
  return {
    theme: 'break',
    title: 'Open the position on ' + m.to,
    why: `${m.san} invites ${r.san}. After ${n.san}, the ${names[n.piece]} replaces the pawn on ${m.to}.`,
    follow: consequence,
  }
}

// Check the destination of the passer before claiming a rook sacrifice
// opens a path. The removed piece must have controlled that exact square.
export function conversion(path: Move[]): Insight | undefined {
  const [m, reply, next, answer, last] = path
  if (!m) return
  if (!reply) return pawnEnding(path)
  // Two running pawns can stretch a king, even when the first promotion
  // is immediately taken. Require both original pawns and the intervening capture.
  if (m.piece === 'p' && !m.promotion && Math.abs(rank(m.to) - (m.color === 'w' ? 8 : 1)) === 1) {
    const passed = structure(new Chess(m.after), m.color).passed
    const i = path.findIndex((t) => t.promotion && t.color === m.color)
    const first = path[i],
      kingTake = path[i + 1],
      second = path[i + 2]
    if (
      i > 0 &&
      passed.includes(m.to) &&
      passed.includes(first.from) &&
      Math.abs(file(first.from) - file(m.to)) >= 3 &&
      kingTake?.piece === 'k' &&
      kingTake.captured === first.promotion &&
      kingTake.to === first.to &&
      second?.promotion &&
      second.from === m.to
    ) {
      const clear = path.slice(1, i).find((t) => t.piece === 'k' && t.from === second.to)
      return {
        theme: 'race',
        title: 'Two pawns one step from promotion',
        why: `${m.san} leaves passed pawns on ${first.from} and ${m.to}.${clear ? ' In this line ' + notation([clear]) + ' clears ' + second.to + ' for the pawn.' : ''}`,
        follow: `After ${notation([first, kingTake])}, the king is too far away to stop ${second.san} on the other wing.`,
      }
    }
  }
  if (m.piece === 'p' && m.captured && m.captured !== 'p' && !m.promotion && reply.to !== m.to) {
    const a = new Chess(m.after),
      guard = supports(a, m.to, m.color)[0]
    if (guard && structure(a, m.color).passed.includes(m.to))
      return {
        theme: 'passer',
        title: 'Create a protected passed pawn',
        why: `${m.san} takes the ${names[m.captured]} and creates a passed pawn on ${m.to}. The pawn on ${guard} protects it, so a piece taking on ${m.to} must reckon with a recapture.`,
      }
  }
  if (m.piece === 'b' && !m.captured && next?.piece === 'r' && next.color === m.color) {
    const a = new Chess(m.after)
    const rook = a.get(next.from)
    if (
      rook?.color === m.color &&
      rook.type === 'r' &&
      attacks(a, m, next.from) &&
      reply.to !== next.from
    ) {
      a.remove(next.from)
      const target = a
        .findPiece({ type: 'r', color: reply.color })
        .find((s) => attacks(a, m, s) && !attacks(new Chess(m.after), m, s) && reply.from !== s)
      const pawn =
        target &&
        structure(a, m.color).passed.find(
          (s) =>
            rank(target) === (m.color === 'w' ? 8 : 1) &&
            Math.abs(rank(s) - rank(target)) === 1 &&
            a.attackers((s[0] + target[1]) as Square, reply.color).includes(target),
        )
      if (pawn && target && rank(pawn) === (m.color === 'w' ? 7 : 2))
        return {
          theme: 'clearance',
          title: 'Line up against the rook on ' + target,
          why: `${m.san} lines up the bishop with the rook on ${target}, which guards the promotion square for the pawn on ${pawn}. The rook on ${next.from} is in the way.`,
          follow: `In this line ${reply.san} is followed by ${next.san}, opening the diagonal.`,
        }
    }
  }
  const trading = pawnEnding(path) ?? exchangePlan(path)
  if (trading) return trading
  if (!next) return
  if (
    m.piece === 'r' &&
    m.captured &&
    reply.to === m.to &&
    reply.captured === 'r' &&
    next.san.endsWith('+') &&
    last?.promotion &&
    next.captured &&
    !recaptures(last).length
  ) {
    const before = new Chess(m.before)
    if (
      before.attackers(last.to, reply.color).includes(next.to) &&
      answer?.to === next.to &&
      answer.captured === next.piece &&
      before.get(last.from)?.type === 'p' &&
      before.get(last.from)?.color === m.color
    )
      return {
        theme: 'promotion',
        title: 'Remove the guard of ' + last.to,
        why: `${m.san} offers the rook. After ${reply.san}, ${next.san} takes the ${names[next.captured]} guarding ${last.to} and gives check.`,
        follow: `If ${answer.san}, ${last.san} promotes${last.san.endsWith('+') ? ' with check' : ''}. The new ${names[last.promotion]} cannot be captured immediately.`,
      }
  }
  if (
    m.piece === 'r' &&
    m.captured === 'p' &&
    reply.captured === 'r' &&
    reply.piece === 'k' &&
    reply.to === m.to &&
    next.piece === 'r' &&
    next.san.endsWith('+') &&
    answer?.piece === 'k' &&
    last?.from === next.to &&
    last.captured &&
    'bn'.includes(last.captured) &&
    !recaptures(last).length
  ) {
    const end = new Chess(last.after)
    const passed = structure(end, m.color).passed
    const paired = passed.find((s) => passed.some((t) => Math.abs(file(s) - file(t)) === 1))
    return {
      theme: 'compensation',
      title: 'Draw the king into a second check',
      why: `${m.san} takes the pawn. If ${reply.san}, the other rook checks with ${next.san}. After ${answer.san}, ${last.san} picks up the ${names[last.captured]}.`,
      follow: `That trades one rook for a ${names[last.captured]} and a pawn.${paired ? ' ' + color(m.color) + ' still has passed pawns on ' + joined(passed) + '.' : ''}`,
    }
  }
  if (m.piece === 'p' && !m.captured && reply.captured === 'p' && reply.to === m.to) {
    const point = lever(path, new Chess(m.after))
    if (point) return point
    if (
      next.piece === 'p' &&
      !next.captured &&
      answer?.captured === 'p' &&
      answer.to === next.to &&
      last?.piece === 'r' &&
      last.captured === 'p' &&
      last.to === next.to &&
      file(last.from) === file(last.to) &&
      file(reply.from) === file(last.to)
    ) {
      return {
        theme: 'break',
        title: 'Open the ' + next.to[0] + '-file for the rook',
        why: `${m.san} draws the pawn away from ${reply.from} if ${color(reply.color)} accepts with ${reply.san}. Now ${next.san} offers another pawn on the rook’s file.`,
        follow: `After ${answer.san}, ${last.san} brings the rook from ${last.from} to ${last.to}.`,
      }
    }
  }
}

export function connected(board: Chess, side: Color) {
  const passers = structure(board, side).passed
  return passers.filter((s) => passers.some((t) => Math.abs(file(t) - file(s)) === 1))
}
