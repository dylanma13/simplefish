import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import {
  distance,
  file,
  rank,
  other,
  structure,
  king,
  describe,
  attacks,
  recaptures,
  type Insight,
} from './facts'

import { passerDetail } from './passers'
export function promotion(m: Move): Insight {
  const replies = recaptures(m)
  const what = names[m.promotion!]
  return {
    theme: 'promotion',
    title: 'Promote to a ' + what,
    why: `${m.san} turns the pawn into a ${what}${m.captured ? ' while taking the ' + names[m.captured] : ''}${m.san.endsWith('+') ? ' with check' : ''}.`,
    follow: replies.length
      ? `${color(other(m.color))} can take the new ${what} with ${replies[0].san}.`
      : `The new ${what} cannot be taken immediately.`,
  }
}

// Only use the rule of the square for a clear file in a pure pawn ending.
// Being inside the square alone does not guarantee a capture.
export function endgame(path: Move[], b: Chess, a: Chess): Insight | undefined {
  const [m, r] = path
  const side = m.color,
    them = other(side),
    step = side === 'w' ? 1 : -1
  if (m.isBigPawn()) {
    const ep = recaptures(m).find((t) => t.isEnPassant())
    if (ep)
      return {
        theme: 'enPassant',
        title: 'An en passant capture is possible',
        why: `${m.san} advances two squares. ${color(them)} can take the pawn on ${m.to} with ${ep.san} en passant, but only on this turn.`,
      }
  }
  const own = structure(a, side).passed,
    enemy = structure(a, them).passed
  const block = enemy.find((s) => file(s) === file(m.to) && rank(s) - rank(m.to) === step)
  if (block && m.piece !== 'p')
    return {
      theme: 'blockade',
      title: 'Block the passed pawn on ' + block,
      why: `${m.san} puts the ${names[m.piece]} directly in front of the passed pawn on ${block}. It cannot advance while ${m.to} is occupied.`,
    }
  if (m.piece === 'p' && own.includes(m.to) && !m.promotion && r?.to !== m.to) {
    const goal = (m.to[0] + (step === 1 ? 8 : 1)) as Square
    const steps = Math.abs(rank(m.to) - rank(goal))
    const obstacle = SQUARES.filter(
      (s) => file(s) === file(m.to) && (rank(s) - rank(m.to)) * step > 0 && a.get(s),
    ).sort((x, y) => distance(x, m.to) - distance(y, m.to))[0]
    const k = king(a, them)
    const bare = SQUARES.every((s) => !a.get(s) || 'pk'.includes(a.get(s)!.type))
    const line = path.slice(1).find((t) => t.from === m.to || t.to === m.to)
    const why = `${m.san} puts a passed pawn on ${m.to}, ${steps} square${steps === 1 ? '' : 's'} from promotion on ${goal}.`
    let follow = obstacle
      ? `The ${describe(a, obstacle)} stands in its path.`
      : `No opposing pawn is ahead of it on this file or either neighboring file.`
    if (!obstacle && bare && distance(k, goal) > steps)
      follow = `The king on ${k} is outside the pawn’s square. It needs at least ${distance(k, goal)} moves to reach ${goal}, so it cannot catch the pawn if it keeps advancing.`
    else if (r?.to && file(r.to) === file(m.to) && rank(r.to) === rank(m.to) + step)
      follow = `${r.san} blocks its advance on ${r.to}.`
    else if (line?.promotion && line.from === m.to)
      follow = `In this line ${color(side)} promotes with ${notation([line])}.`
    else if (!obstacle && !bare) {
      const front = (m.to[0] + (rank(m.to) + step)) as Square
      const guards = a.attackers(front, them)
      if (guards.length && !a.isAttacked(front, side))
        follow = `The ${describe(a, guards[0])} controls ${front}, and ${color(side)} has no piece guarding that square. The pawn needs support to advance safely.`
    }
    if (!bare && !line?.promotion) follow = passerDetail(m, a, path) ?? follow
    return { theme: 'passer', title: 'Advance the passed ' + m.to[0] + '-pawn', why, follow }
  }
  if (m.piece === 'r') {
    const behind = [...own, ...enemy].find(
      (s) =>
        file(s) === file(m.to) &&
        attacks(a, m, s) &&
        (rank(s) - rank(m.to)) * (own.includes(s) ? step : -step) > 0,
    )
    if (behind)
      return {
        theme: 'rook',
        title: `Get behind the passed pawn on ${behind}`,
        why: `${m.san} places the rook behind the passed pawn on ${behind}. It ${own.includes(behind) ? 'supports the pawn as it advances' : 'attacks the pawn from behind'}.`,
      }
  }
  if (m.piece !== 'k' || SQUARES.some((s) => a.get(s)?.type === 'q')) return
  const k = king(a, them)
  if (
    distance(k, m.to) === 2 &&
    (rank(k) === rank(m.to) || file(k) === file(m.to)) &&
    SQUARES.every((s) => !a.get(s) || 'pk'.includes(a.get(s)!.type))
  ) {
    const mid = ('abcdefgh'[(file(k) + file(m.to)) / 2] + (rank(k) + rank(m.to)) / 2) as Square
    if (!a.get(mid))
      return {
        theme: 'opposition',
        title: 'Take the opposition',
        why: `With the kings on ${m.to} and ${k}, neither king can step onto ${mid}. It is ${color(them)}’s turn.${a.moves({ verbose: true }).every((t) => t.piece === 'k') ? ' There is no pawn move to spare, so the king must give way.' : ''}`,
      }
  }
  const target = [...own, ...enemy]
    .sort((x, y) => distance(x, m.to) - distance(y, m.to))
    .find((s) => distance(m.to, s) < distance(m.from, s))
  if (target) {
    const goal = (target[0] + (a.get(target)!.color === 'w' ? 8 : 1)) as Square
    const protects = own.includes(target)
    return {
      theme: 'king',
      title: (protects ? 'Escort' : 'Approach') + ' the passed pawn',
      why: `${m.san} brings the king closer to the passed pawn on ${target}.${attacks(a, m, target) ? ' The king now ' + (protects ? 'defends' : 'attacks') + ' it directly.' : ' The promotion square is ' + goal + '.'}`,
    }
  }
  const gains = SQUARES.filter(
    (s) => a.get(s)?.type === 'p' && attacks(a, m, s) && !b.attackers(s, side).includes(m.from),
  )
  if (gains.length)
    return {
      theme: 'king',
      title: 'Activate the king',
      why: `${m.san} brings the king close enough to ${a.get(gains[0])!.color === side ? 'protect' : 'attack'} the pawn on ${gains[0]}.`,
    }
}
