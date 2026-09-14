import { Chess, type Move, type Square, type Color } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import { piecesLeft } from './conversions'
import {
  file,
  rank,
  other,
  king,
  attacks,
  describe,
  distance,
  joined,
  pawns,
  recaptures,
  structure,
  supports,
  turnFor,
  type Insight,
} from './facts'

export const goal = (s: Square, side: Color) => (s[0] + (side === 'w' ? 8 : 1)) as Square
const advance = (s: Square, side: Color) => (s[0] + (rank(s) + (side === 'w' ? 1 : -1))) as Square

// The pawn must still be on the same square when its helper moves.
// Do not infer that two neighboring passers necessarily win.
export function supportPassers(m: Move, a: Chess, path: Move[]): Insight | undefined {
  if (m.captured || m.piece === 'p' || m.promotion || m.san.endsWith('+')) return
  const us = m.color,
    them = other(us),
    passed = structure(a, us).passed
  const guarded = passed.filter((s) => attacks(a, m, s))
  if (guarded.length >= 2) {
    const pair = guarded.some((s) => guarded.some((t) => Math.abs(file(s) - file(t)) === 1))
    return {
      theme: 'escort',
      title: 'Protect both passed pawns',
      why: `${m.san} guards the ${pair ? 'connected ' : ''}passed pawns on ${joined(guarded)} at once. ${color(them)} has to stop them with pieces.`,
    }
  }
  for (const s of passed) {
    const g = goal(s, us),
      near = distance(s, g)
    if (near > 2) continue
    const front = advance(s, us)
    if (attacks(a, m, g) && near === 1 && !a.get(g)) {
      const promotion = turnFor(a, us)
        ?.moves({ square: s, verbose: true })
        .find((t) => t.to === g && t.promotion === 'q')
      if (!promotion) continue
      const takes = recaptures(promotion)[0]
      const back = takes && recaptures(takes).find((t) => t.from === m.to)
      const index = path.findIndex((t) => t.lan === promotion.lan)
      const recapture = path[index + 1],
        finish = path[index + 2]
      if (
        index > 0 &&
        recapture?.to === g &&
        recapture.captured === 'q' &&
        finish?.to === g &&
        finish.captured === recapture.piece &&
        finish.from === m.to &&
        !path
          .slice(1, index)
          .some((t) => t.from === m.to || t.to === m.to || t.from === s || t.to === s)
      ) {
        return {
          theme: 'promotion',
          title: 'Support promotion on ' + g,
          why: `${m.san} guards ${g}, where the pawn on ${s} wants to promote. In this line ${notation(path.slice(index, index + 3))} trades the new queen for the ${names[recapture.piece]}.`,
          follow: `The ${names[m.piece]} on ${m.to} makes the final recapture possible.`,
        }
      }
      if (!takes || back)
        return {
          theme: 'promotion',
          title: 'Support promotion on ' + g,
          why: `${m.san} guards the promotion square on ${g}. The pawn on ${s} can now try ${promotion.san}.`,
          follow: back
            ? `If ${takes.san} takes the new queen, ${back.san} takes the ${names[takes.piece]} back.`
            : undefined,
        }
    }
    if (m.piece === 'r' && rank(m.to) === rank(s) && near === 1 && guarded.includes(s)) {
      const rear = a.attackers(s, them).find((t) => t[0] === s[0] && a.get(t)?.type === 'r')
      if (rear)
        return {
          theme: 'escort',
          title: 'Hold the pawn on ' + s,
          why: `${m.san} protects the pawn on ${s} against the rook on ${rear}. The pawn is one move from ${g}, so the defending rook cannot leave the file without allowing a promotion attempt.`,
        }
    }
    if (
      m.piece === 'r' &&
      attacks(a, m, front) &&
      rank(m.to) === rank(front) &&
      !a.get(front) &&
      king(a, them)[1] === g[1]
    ) {
      const target = (king(a, them)[0] + front[1]) as Square
      const cut = attacks(a, m, target) && distance(m.to, target) > 1
      return {
        theme: 'escort',
        title: 'Support the push to ' + front,
        why: `${m.san} controls ${front}, the next square for the passed pawn on ${s}.${cut ? ' The rook also cuts off the king on ' + king(a, them) + ' from stepping straight forward to ' + target + '.' : ''}`,
      }
    }
  }
}

// Look past the capturing pawn to the pawn which can now run.
export function pawnTactics([m, r, n, ...later]: Move[], a: Chess): Insight | undefined {
  if (m.piece !== 'p' || m.promotion || m.captured || !r?.captured || r.to !== m.to || !n) return
  const side = m.color,
    enemy = other(side),
    end = new Chess(r.after)
  if (r.piece === 'p' && !n.captured) {
    const original = structure(a, side).passed
    const newly = structure(end, side).passed.find(
      (s) => !original.includes(s) && Math.abs(file(s) - file(r.from)) <= 1,
    )
    if (newly) {
      const push = [n, ...later].find((t) => t.from === newly || t.to === newly)
      return {
        theme: 'deflection',
        title: 'Create a passed pawn on ' + newly,
        why: `${m.san} offers a pawn to draw the pawn on ${r.from} away. After ${r.san}, ${color(side)}’s pawn on ${newly} is passed.`,
        follow:
          push?.from === newly
            ? `In this line it advances with ${notation([push])} toward ${goal(newly, side)}.`
            : undefined,
      }
    }
    const split = structure(end, enemy).doubled.filter((s) => file(s) === file(r.to))
    if (split.length === 2 && structure(end, enemy).isolated.includes(r.to)) {
      const target = pawns(end, enemy).find(
        (t) =>
          Math.abs(file(t) - file(r.from)) === 1 &&
          structure(end, enemy).isolated.includes(t) &&
          !structure(a, enemy).isolated.includes(t),
      )
      return {
        theme: 'structure',
        title: 'Break up the opposing pawns',
        why: `${m.san} offers a pawn. After ${r.san}, the pawns on ${joined(split)} are doubled and isolated.${target ? ' The pawn on ' + target + ' is isolated too.' : ''}`,
        follow: attacks(new Chess(n.after), n, r.to)
          ? `${n.san} attacks the pawn on ${r.to} before it can advance.`
          : undefined,
      }
    }
  }
  if (
    r.piece === 'b' &&
    n.piece === 'k' &&
    n.captured === 'p' &&
    a.attackers(n.to, r.color).includes(r.from) &&
    !end.attackers(n.to, r.color).includes(r.to)
  ) {
    return {
      theme: 'deflection',
      title: 'Draw the bishop away from ' + n.to,
      why: `${m.san} offers the pawn. If the bishop takes with ${r.san}, it leaves ${r.from} and stops guarding ${n.to}. The king can then play ${n.san}.`,
    }
  }
}

export function passerDetail(m: Move, a: Chess, path: Move[]): string | undefined {
  const side = m.color,
    them = other(side),
    s = m.to,
    g = goal(s, side)
  const adjacent = structure(a, side).passed.find((t) => Math.abs(file(t) - file(s)) === 1)
  const guard = supports(a, s, side)[0]
  const tied = a.attackers(s, them).find((t) => t[0] === s[0] && a.get(t)?.type === 'r')
  const held = a.attackers(s, side).find((t) => a.get(t)?.type === 'r' && rank(t) === rank(s))
  const obstacle = a.get(g)
  if (distance(s, g) === 1) {
    if (obstacle && obstacle.color === them)
      return `The ${describe(a, g)} is blockading the pawn on its promotion square. Moving it would clear ${g}.`
    if (tied && held && !obstacle)
      return `The rook on ${held} protects ${s} from the rook on ${tied}. If the pawn advances, the defending rook can follow it up the file.`
    if (obstacle?.color === side && obstacle.type === 'k') {
      const depart = path.slice(1).find((t) => t.from === g || t.from === s || t.to === s)
      return `The king on ${g} protects the pawn but must move before it can promote.${depart?.from === g ? ' In this line ' + notation([depart]) + ' clears the square.' : ''}`
    }
  }
  const attack = a.findPiece({ type: 'q', color: them }).find((t) => attacks(a, m, t))
  const protectedBy = guard ? `The pawn on ${guard} protects ${s}.` : ''
  const link = adjacent ? `The passed pawns on ${s} and ${adjacent} are connected.` : ''
  const front = advance(s, side)
  const blocker =
    a.get(front)?.color === them
      ? `The ${describe(a, front)} blocks the next step.`
      : obstacle?.color === them
        ? `The ${describe(a, g)} occupies the promotion square.`
        : ''
  if (attack || guard || adjacent)
    return [
      attack ? `The push also attacks the queen on ${attack}.` : '',
      protectedBy,
      link,
      blocker,
    ]
      .filter(Boolean)
      .slice(0, 2)
      .join(' ')
  const far = structure(a, side).passed.find(
    (t) => Math.abs(file(t) - file(s)) >= 4 && distance(t, goal(t, side)) <= 2,
  )
  if (far && piecesLeft(m.after) <= 3)
    return `The other passed pawn on ${far} is already close to promotion. The defending king on ${king(a, them)} has to reckon with threats on opposite wings.`
}

export function kingRoute(path: Move[], b: Chess, a: Chess): Insight | undefined {
  const [m] = path
  if (m.piece !== 'k' || m.captured || piecesLeft(m.after) > 5 || m.san.endsWith('+')) return
  const enemy = other(m.color)
  const incoming = structure(a, enemy).passed
  const targets = incoming.filter(
    (s) => distance(s, m.to) < distance(s, m.from) && distance(m.to, s) <= 2,
  )
  const adjacent = targets.find((s) => distance(s, m.to) === 1)
  const inCheck = b.inCheck()
  const lead = inCheck ? 'gets out of check and ' : ''
  if (adjacent) {
    const chase = path.slice(1, 8).find((t) => t.to === adjacent || t.from === adjacent)
    const next =
      chase?.piece === 'k' && chase.to === adjacent && chase.captured === 'p'
        ? `In this line ${notation([chase])} removes it.`
        : undefined
    const nearby = incoming.find((t) => t !== adjacent && distance(t, m.to) <= 2)
    const push = nearby && path.slice(1).find((t) => t.from === nearby || t.to === nearby)
    const second =
      nearby &&
      path.find(
        (t) =>
          t.piece === 'k' &&
          t.to === (push?.from === nearby ? push.to : nearby) &&
          t.captured === 'p' &&
          t.color === m.color,
      )
    return {
      theme: 'king',
      title: 'Stop the passed pawn on ' + adjacent,
      why: `${m.san} ${lead}attacks the passed pawn on ${adjacent}.${nearby ? ' The king is also within reach of the pawn on ' + nearby + '.' : ''}`,
      follow:
        second && next && chase && path.indexOf(second) > path.indexOf(chase)
          ? `${next} The king takes the other pawn with ${notation([second])}.`
          : next,
    }
  }
  const threat = a
    .board()
    .flat()
    .find(
      (p) =>
        p &&
        p.color === enemy &&
        'qrbn'.includes(p.type) &&
        attacks(a, m, p.square) &&
        !a.isAttacked(p.square, enemy),
    )
  if (threat) {
    const newlyGuarded = pawns(a, m.color).find(
      (s) =>
        attacks(a, m, s) &&
        !b.isAttacked(s, m.color) &&
        !a.attackers(s, m.color).some((t) => t !== m.to),
    )
    return {
      theme: 'king',
      title: 'Attack the ' + describe(a, threat.square),
      why: `${m.san} ${lead}attacks the undefended ${describe(a, threat.square)}.${newlyGuarded ? ' The king also protects the previously undefended pawn on ' + newlyGuarded + '.' : ''}`,
    }
  }
  const protects = pawns(a, m.color).find(
    (s) => attacks(a, m, s) && distance(m.from, s) > 1 && a.isAttacked(s, enemy),
  )
  if (protects)
    return {
      theme: 'king',
      title: 'Protect the pawn on ' + protects,
      why: `${m.san} ${lead}defends the pawn on ${protects} against the ${describe(a, a.attackers(protects, enemy)[0])}.`,
    }
  const follow = path
    .slice(1, 10)
    .find((t) => t.piece === 'k' && t.color === m.color && t.captured === 'p')
  if (
    follow &&
    b.get(follow.to)?.type === 'p' &&
    b.get(follow.to)?.color === enemy &&
    distance(m.to, follow.to) < distance(m.from, follow.to) &&
    !path.slice(1, path.indexOf(follow)).some((t) => t.to === follow.to || t.from === follow.to)
  ) {
    return {
      theme: 'king',
      title: 'Bring the king toward ' + follow.to,
      why: `${m.san} ${lead}brings the king closer to the pawn on ${follow.to}. In this line the king reaches it with ${notation([follow])}.`,
    }
  }
}
// A distant maneuver matters when the same piece actually gets to
// the promotion square's defense. Verify the promotion and recapture
// on the destination board, even if the search stops before the push.
export function preparePasser(path: Move[], before: Chess, after: Chess): Insight | undefined {
  const [m, r, push] = path
  if (
    !push ||
    !'qrbn'.includes(m.piece) ||
    path.some((t, i) => i && path[i - 1].after !== t.before)
  )
    return
  const side = m.color
  for (const index of [2, 4, 6]) {
    const helper = path[index]
    if (
      !helper ||
      m.captured ||
      helper.from !== m.to ||
      helper.piece !== m.piece ||
      path.slice(1, index).some((t) => t.from === m.to || t.to === m.to)
    )
      continue
    const b = new Chess(helper.after)
    const plan = supportPassers(helper, b, path.slice(index))
    if (plan?.theme !== 'promotion') continue
    const target = structure(b, side).passed.find(
      (s) =>
        distance(s, goal(s, side)) === 1 &&
        attacks(b, helper, goal(s, side)) &&
        !after.attackers(goal(s, side), side).includes(m.to),
    )
    if (!target || !plan.title.endsWith(goal(target, side))) continue
    return {
      theme: 'promotion',
      title: plan.title,
      why: `${m.san} starts a route for the ${names[m.piece]} from ${m.from} through ${m.to} to ${helper.to}. In this line, the aim is to support the passed pawn on ${target}.`,
      follow: [plan.why, plan.follow].filter(Boolean).join(' '),
    }
  }
  if (
    push.piece !== 'p' ||
    push.captured ||
    push.promotion ||
    push.from === m.to ||
    r.to === m.to ||
    distance(push.to, goal(push.to, side)) > 2 ||
    !attacks(after, m, push.to) ||
    before.attackers(push.to, side).includes(m.from) ||
    !structure(after, side).passed.includes(push.from)
  )
    return
  const b = new Chess(push.after)
  if (!attacks(b, m, push.to) || !structure(b, side).passed.includes(push.to)) return
  const take = b
    .moves({ verbose: true })
    .find((t) => t.captured && t.to === push.to && recaptures(t).some((back) => back.from === m.to))
  const back = take && recaptures(take).find((t) => t.from === m.to)
  const block = b.get(goal(push.to, side))
  const detail =
    take && back
      ? `If ${color(r.color)} tries ${take.san}, the ${names[m.piece]} can answer with ${back.san}.`
      : block && block.color !== side
        ? `The ${describe(b, goal(push.to, side))} still blocks promotion.`
        : undefined
  const action = m.captured ? `takes the ${names[m.captured]} on ${m.to} and ` : ''
  return {
    theme: 'escort',
    title: 'Support the passed pawn on ' + push.from,
    why: `${m.san} ${action}covers ${push.to}. After ${r.san}, the passed pawn advances there with ${push.san}, ${distance(push.to, goal(push.to, side)) === 1 ? 'one step' : 'two steps'} from promotion.`,
    follow: detail,
  }
}
