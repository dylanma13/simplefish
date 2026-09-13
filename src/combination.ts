import { Chess, type Move, type Square } from 'chess.js'
import {
  attacks,
  describe,
  file,
  gain,
  king,
  points,
  rank,
  recaptures,
  type Insight,
} from './facts'
import { names } from './ideas'
import { color, notation } from './game'
import { pinnedDefender } from './exchanges'

function aligned(from: Square, middle: Square, end: Square) {
  const x = file(middle) - file(from),
    y = rank(middle) - rank(from)
  const a = file(end) - file(middle),
    b = rank(end) - rank(middle)
  return x * b === y * a && x * a + y * b > 0
}

function clears(t: Move, from: Square, target: Square) {
  const b = new Chess(t.after)
  if (b.get(t.from) || !b.attackers(target, t.color).includes(from)) return false
  b.put({ type: t.piece, color: t.color }, t.from)
  return !b.attackers(target, t.color).includes(from)
}

// Only use a combination as the headline if it explains the first move.
// A later tactic on the other wing is not evidence about the current move.
function preparation(path: Move[], i: number, target: Square) {
  const [root, reply] = path
  const move = path[i]
  if (i === 2 && reply.to === target && reply.captured && reply.to === root.to)
    return `${root.san} invites the recapture ${notation([reply])}. That puts the ${names[reply.piece]} on ${target}, where it can be attacked.`
  if (i === 2 && move.from === root.to && root.piece === move.piece)
    return `${root.san} sets up a route to ${move.to}. After ${reply.san}, the ${names[root.piece]} can reach that square${move.san.endsWith('+') ? ' with check' : ''}.`
  if (i === 2 && reply.piece === 'k' && root.san.endsWith('+'))
    return `${root.san} checks the king. After ${reply.san}, the king is on ${reply.to}.`
  if (
    i === 2 &&
    reply.captured &&
    reply.to === root.to &&
    attacks(new Chess(move.after), move, reply.to)
  )
    return `After ${root.san} ${reply.san}, the ${names[reply.piece]} on ${reply.to} becomes a target.`
  if (i === 2 && 'qrb'.includes(move.piece) && clears(root, move.from, move.to))
    return `${root.san} clears ${root.from} for the ${names[move.piece]} on ${move.from}. ${color(reply.color)} replies ${reply.san} in this line.`
  if (
    i === 4 &&
    path[2].san.endsWith('+') &&
    (root.san.endsWith('+') || (reply.to === root.to && reply.captured && reply.to === target))
  )
    return `In the line ${notation(path.slice(0, i))}, ${path[2].san} keeps the initiative with check.`
}

// Look for a fork, skewer or discovered attack with an actual payoff.
// Key tests use the board before the victim or the king moves, not the
// final diagram after a piece happened to arrive on the target square.
function delayed(path: Move[], i: number): Insight | undefined {
  const [start, answer, take] = path.slice(i)
  if (
    !take?.captured ||
    take.captured === 'p' ||
    answer.from === take.to ||
    answer.to === take.to ||
    take.promotion ||
    start.promotion ||
    answer.promotion ||
    take.isEnPassant()
  )
    return
  const after = new Chess(start.after)
  const victim = after.get(take.to)
  if (!victim || victim.color !== answer.color || victim.type !== take.captured) return
  const lead = preparation(path, i, take.to)
  if (!lead) return
  const who = names[start.piece]
  const target = describe(after, take.to)
  const check = start.san.endsWith('+')
  const k = king(after, answer.color)
  const checkers = after.attackers(k, start.color)
  const retake = path[i + 3]
  const response =
    retake?.captured && retake.to === take.to
      ? ` ${retake.san} takes the ${names[take.piece]} back.`
      : ''
  const payoff = `After ${answer.san}, ${take.san} takes the ${target}.${response}`
  if (take.from !== start.to) {
    if (check && 'qrb'.includes(take.piece) && clears(start, take.from, take.to))
      return {
        theme: 'combination',
        title: 'Uncover the attack on ' + take.to,
        why: `${lead} ${start.san} gives check and clears ${start.from}, revealing a discovered attack by the ${names[take.piece]} on ${take.from} against the ${target}.`,
        follow: payoff,
      }
    return
  }
  if (
    checkers.includes(start.to) &&
    answer.piece === 'k' &&
    'rbq'.includes(start.piece) &&
    aligned(start.to, k, take.to)
  )
    return {
      theme: 'combination',
      title: 'Set up a skewer on ' + start.to,
      why: `${lead} ${start.san} skewers the king on ${k} and the ${target} behind it.`,
      follow: payoff,
    }
  if (!attacks(after, start, take.to)) return
  if (!check && 'qrb'.includes(start.piece) && !answer.captured) {
    const counter = new Chess(answer.after)
    const second = after
      .board()
      .flat()
      .find(
        (t) =>
          t &&
          t.color === answer.color &&
          t.square !== take.to &&
          'rq'.includes(t.type) &&
          t.square !== answer.from &&
          attacks(after, start, t.square) &&
          !after.isAttacked(t.square, t.color) &&
          !attacks(counter, start, t.square),
      )
    if (second) {
      counter.remove(answer.to)
      if (attacks(counter, start, second.square))
        return {
          theme: 'combination',
          title: 'Set up a fork on ' + start.to,
          why: `${lead} ${start.san} forks the ${target} and the ${describe(after, second.square)}.`,
          follow: `${answer.san} blocks the attack on ${second.square}, but ${take.san} takes the ${target}.${response}`,
        }
    }
  }
  if (checkers.includes(start.to)) {
    return {
      theme: 'combination',
      title: 'Set up a fork on ' + start.to,
      why: `${lead} ${start.san} forks the king on ${k} and the ${target}. The check has to be answered first.`,
      follow: payoff,
    }
  }
  if (checkers.length && !checkers.includes(start.to))
    return {
      theme: 'combination',
      title: 'Set up a discovered check',
      why: `${lead} ${start.san} uncovers check from the ${describe(after, checkers[0])}. At the same time, the ${who} attacks the ${target}.`,
      follow: payoff,
    }
  if (
    !check &&
    'qrbn'.includes(answer.piece) &&
    attacks(after, start, answer.from) &&
    !answer.captured &&
    (points[answer.piece] > points[start.piece] || !after.isAttacked(answer.from, answer.color))
  )
    return {
      theme: 'combination',
      title: 'Create a fork on ' + start.to,
      why: `${lead} ${start.san} forks the ${describe(after, answer.from)} and the ${target}.`,
      follow: payoff,
    }
}

function diverted([root, reply, take]: Move[]): Insight | undefined {
  if (
    !take?.captured ||
    take.captured === 'p' ||
    root.promotion ||
    reply.promotion ||
    take.promotion ||
    reply.to === take.to ||
    take.from === root.to ||
    reply.from === take.to ||
    take.isEnPassant() ||
    !(root.san.endsWith('+') || (reply.captured && reply.to === root.to))
  )
    return
  const original = new Chess(root.before)
  if (!original.attackers(take.to, reply.color).includes(reply.from)) return
  // Could this very defender actually take back before the diversion?
  const early = original
    .moves({ square: take.from, verbose: true })
    .find((t) => t.lan === take.lan && t.captured === take.captured)
  if (!early) return
  const replies = recaptures(early)
  if (replies.length !== 1 || replies[0].from !== reply.from || recaptures(take).length) return
  const target = names[take.captured]
  const job = `The ${names[reply.piece]} on ${reply.from} guards the ${target} on ${take.to}. Playing ${early.san} immediately would allow ${replies[0].san}.`
  return {
    theme: 'deflection',
    title: 'Deflect the defender of ' + take.to,
    why: job,
    follow: `${root.san} changes that. If ${color(reply.color)} answers with ${reply.san}, the ${names[reply.piece]} leaves ${reply.from} and ${take.san} takes the ${target} without a recapture.`,
  }
}

function pinPayoff([root, reply, take]: Move[]): Insight | undefined {
  if (
    !take?.captured ||
    take.to === reply.to ||
    take.captured === 'p' ||
    reply.captured ||
    !'brq'.includes(root.piece) ||
    take.from === root.to ||
    recaptures(take).length
  )
    return
  const why = pinnedDefender(take)
  if (!why || !why.endsWith(' on ' + root.to + '.')) return
  const before = new Chess(root.before)
  const immediate = before
    .moves({ square: take.from, verbose: true })
    .find((t) => t.lan === take.lan)
  if (!immediate) return
  const early = recaptures(immediate).find((m) =>
    why.startsWith('The ' + names[m.piece] + ' on ' + m.from + ' '),
  )
  if (!early) return
  return {
    theme: 'pin',
    title: 'Pin the defender on ' + early.from,
    why: `${immediate.san} would allow ${early.san}. ${root.san} pins the ${names[early.piece]} on ${early.from} to its king.`,
    follow: `After ${reply.san} ${take.san}, the pin matters. ${why}`,
  }
}

export function combination(path: Move[]): Insight | undefined {
  const [root, reply] = path
  if (
    path.length < 3 ||
    root.promotion ||
    path.at(-1)?.san.endsWith('#') ||
    path.slice(1, 7).some((m, i) => m.before !== path[i].after)
  )
    return
  if (![2, 4, 6].some((i) => path[i]?.captured && gain(path[i]) >= 3)) return
  if (reply.captured && reply.to === root.to && root.piece === 'p' && path[2].to === reply.to)
    return
  return (
    diverted(path) ?? delayed(path, 2) ?? delayed(path, 4) ?? pinPayoff(path) ?? clearedRay(path)
  )
}

// A capture can work because the capturer and the recapturer both
// vacate a file. Restore each blocker in turn, and require that it
// interrupts the actual payoff, not an unrelated attack nearby.
function clearedRay([root, reply, take]: Move[]): Insight | undefined {
  if (
    !take?.captured ||
    take.captured === 'p' ||
    take.from === root.to ||
    take.to === reply.to ||
    !'rbq'.includes(take.piece) ||
    !reply.captured ||
    reply.to !== root.to ||
    reply.piece === 'k' ||
    take.promotion ||
    root.promotion ||
    reply.promotion ||
    recaptures(take).length
  )
    return
  const b = new Chess(take.before)
  const blockers = [root, reply].filter((m) => {
    if (b.get(m.from) || m.from === take.to || m.from === take.from) return false
    const test = new Chess(take.before)
    test.put({ type: m.piece, color: m.color }, m.from)
    return !test.attackers(take.to, take.color).includes(take.from)
  })
  if (!blockers.length) return
  const target = names[take.captured]
  const line =
    take.from[0] === take.to[0]
      ? take.to[0] + '-file'
      : take.from[1] === take.to[1]
        ? 'rank from ' + take.from + ' to ' + take.to
        : 'diagonal from ' + take.from + ' to ' + take.to
  const away = blockers.includes(reply)
  const sacrifice = reply.captured && gain(reply) > gain(root)
  const lead = sacrifice
    ? `${root.san} offers the ${names[root.piece]} on ${root.to}.`
    : `${root.san} invites ${notation([reply])}.`
  const opening =
    blockers.length === 2
      ? `Both ${root.from} and ${reply.from} get in the way of the ${names[take.piece]} on ${take.from}. After ${notation([root, reply])}, both squares are clear.`
      : away
        ? `${reply.san} draws the ${names[reply.piece]} off ${reply.from}, opening the ${line}.`
        : `Moving the ${names[root.piece]} off ${root.from} uncovers an attack on the ${target} on ${take.to}.`
  return {
    theme: 'clearance',
    title:
      away && sacrifice
        ? 'Deflect the ' + names[reply.piece] + ' from ' + reply.from
        : 'Clear the ' + line,
    why: lead + ' ' + opening,
    follow: `After ${reply.san}, ${take.san} takes the ${target} on ${take.to}${take.san.endsWith('+') ? ' with check' : ''}. There is no immediate recapture.`,
  }
}
