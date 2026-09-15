import { costlyRecapture } from './exchanges'
import { Chess, type Move } from 'chess.js'
import { color, notation } from './game'
import { attacks, describe, gain, points, recaptures, turnFor, type Insight } from './facts'
import { names } from './ideas'

const follows = (path: Move[]) => path.every((m, i) => !i || path[i - 1].after === m.before)

// Follow the same attacker through a series of targets. A route has to be
// played in the variation. Geometric attacks alone do not establish a win.
export function captureRoute(path: Move[]): Insight | undefined {
  const [start, answer, next] = path
  if (
    !start?.captured ||
    !next?.captured ||
    next.from !== start.to ||
    start.piece === 'p' ||
    next.piece !== start.piece ||
    next.to === answer.to ||
    path.at(-1)?.san.endsWith('#') ||
    !follows(path)
  )
    return
  let end = 2
  while (
    end < 6 &&
    path[end + 2]?.captured &&
    path[end + 2].from === path[end].to &&
    path[end + 2].to !== path[end + 1].to
  )
    end += 2
  const seq = path.slice(0, end + 1)
  const last = seq.at(-1)!
  if (
    seq.some((m) => m.promotion || m.isEnPassant()) ||
    recaptures(last).length ||
    path[end + 1]?.captured ||
    path[end + 1]?.promotion ||
    new Chess(last.after).isGameOver()
  )
    return
  const before = new Chess(start.before)
  const targets = seq.filter((m) => m.color === start.color)
  if (
    targets.some(
      (t) => before.get(t.to)?.type !== t.captured || before.get(t.to)?.color !== answer.color,
    )
  )
    return
  const count = seq.reduce((total, m) => total + (m.color === start.color ? 1 : -1) * gain(m), 0)
  if (count <= 0) return
  const route = targets.map((m) => m.to).join('–')
  const ours = color(start.color)
  const takes = targets.every((t) => t.captured === 'p')
    ? targets.length === 2
      ? 'two pawns'
      : targets.length === 3
        ? 'three pawns'
        : 'four pawns'
    : 'material on ' + targets.map((t) => t.to).join(', ')
  const reply = seq.filter((t) => t.color !== start.color && t.captured)
  const trade = reply.length
    ? ' ' +
      color(answer.color) +
      ' takes ' +
      reply.map((t) => 'the ' + names[t.captured!] + ' on ' + t.to).join(' and ') +
      ' in return.'
    : ''
  return {
    theme: 'material',
    title: `Follow the ${names[start.piece]} from ${start.to} to ${last.to}`,
    why: `${start.san} takes the ${names[start.captured]} on ${start.to}. After ${answer.san}, the same ${names[start.piece]} can take the ${names[next.captured]} on ${next.to} with ${next.san}.`,
    follow: `In this line the ${names[start.piece]} follows ${route}, taking ${takes} for ${ours}.${trade}`,
  }
}

// Prove the tempo gain by testing a legal capture if the target stood
// still. Then require the same attacker to cash in on the next move.
export function tempoGain(path: Move[]): Insight | undefined {
  const [m, flee, take] = path
  if (
    !take?.captured ||
    m.captured ||
    flee.captured ||
    flee.piece === 'k' ||
    points[flee.piece] <= points[m.piece] ||
    take.from !== m.to ||
    take.piece !== m.piece ||
    take.to === flee.to ||
    take.isEnPassant() ||
    take.promotion ||
    path[3]?.captured ||
    path.at(-1)?.san.endsWith('#') ||
    !follows(path)
  )
    return
  const b = new Chess(m.after)
  const risk = costlyRecapture(take)
  if (
    !attacks(b, m, flee.from) ||
    (!risk && recaptures(take).length) ||
    new Chess(take.after).isGameOver()
  )
    return
  const threat = turnFor(b, m.color)
    ?.moves({ square: m.to, verbose: true })
    .find((t) => t.to === flee.from && t.captured === flee.piece)
  if (!threat || new Chess(m.before).attackers(flee.from, m.color).includes(m.from)) return
  const payoff = `${flee.san} moves the ${names[flee.piece]} away. That gives the ${names[m.piece]} time for ${take.san}, taking the ${names[take.captured]} on ${take.to}${risk ? '. ' + risk.why : ' without an immediate recapture.'}`
  return {
    theme: 'tactic',
    title: `Gain a tempo against the ${names[flee.piece]}`,
    why: `${m.san} attacks the ${describe(b, flee.from)}, threatening ${threat.san}.`,
    follow: payoff,
  }
}

export function turningPoint(root: Move, pv: Move[], best: Move[]) {
  const [better] = best
  const [answer, back] = pv
  if (
    !answer ||
    !better ||
    better.lan === root.lan ||
    better.before !== root.before ||
    !follows([root, ...pv]) ||
    !follows(best) ||
    best.at(-1)?.san.endsWith('#') ||
    pv.at(-1)?.san.endsWith('#')
  )
    return
  const trade = changedTrade(root, pv, best)
  if (trade) return trade
  const route = captureRoute(pv)
  if (
    route &&
    best[1]?.lan === answer.lan &&
    best[1].captured === answer.captured &&
    best[2]?.from === pv[2].to &&
    !best[2].captured &&
    best[2].piece === pv[2].captured
  ) {
    const escape = best[2]
    return `Both lines allow ${answer.san}. After ${root.san}, ${route.why} ${route.follow} With ${notation(best, 3)}, the ${names[escape.piece]} leaves ${escape.from} before that second capture.`
  }
  if (
    root.captured ||
    !answer.captured ||
    !back?.captured ||
    back.to !== answer.to ||
    gain(answer) !== gain(back) ||
    recaptures(back).length ||
    pv[2]?.captured
  )
    return
  const gainTime = tempoGain(best)
  if (
    gainTime &&
    !pv.slice(0, 5).some((m) => m.color === root.color && m.to === best[2].to && m.captured)
  )
    return `After ${notation([root, answer, back])}, the trade on ${answer.to} is even. ${gainTime.why} ${gainTime.follow}`
}
// Price the first exchange before calling a move a loss. A bishop
// exchanged for a knight needs a different explanation from one taken
// for a pawn. Only compare with a line that keeps that piece.
function changedTrade(root: Move, pv: Move[], best: Move[]) {
  const [take, reply] = pv
  const better = best[0]
  if (
    !root.captured ||
    !take.captured ||
    root.promotion ||
    root.isEnPassant() ||
    take.promotion ||
    take.to !== root.to ||
    take.captured !== root.piece ||
    reply?.captured ||
    !best[1] ||
    better.captured ||
    recaptures(take).length ||
    best.slice(1, 4).some((m) => m.color === take.color && m.captured === root.piece)
  )
    return
  const us = color(root.color),
    them = color(take.color)
  const alternative =
    better.from === root.from
      ? `${better.san} moves the ${names[root.piece]} out of the exchange.`
      : `With ${better.san}, ${us} keeps the ${names[root.piece]} on ${root.from} for now.`
  if (gain(root) < gain(take)) {
    const answer = take.piece === 'k' ? 'king' : names[take.piece]
    return `${root.san} takes a ${names[root.captured]}, but the ${answer} on ${take.from} can take back with ${take.san}. That trades ${us}’s ${names[root.piece]} for a ${names[root.captured]}. ${alternative}`
  }
  if (root.piece !== 'b' || root.captured !== 'n') return
  const before = new Chess(root.before),
    after = new Chess(take.after)
  const pair = (b: Chess) => b.findPiece({ type: 'b', color: root.color }).length === 2
  if (
    !pair(before) ||
    pair(after) ||
    after.findPiece({ type: 'b', color: take.color }).length !== 2
  )
    return
  const targets = after
    .findPiece({ type: 'n', color: root.color })
    .filter((s) => attacks(after, take, s))
  const pressure = targets.length
    ? ` From ${take.to}, the ${names[take.piece]} also attacks the knight on ${targets[0]}.`
    : ''
  return `After ${notation([root, take])}, ${us} has exchanged a bishop for a knight. Only ${them} still has both bishops.${pressure} ${alternative}`
}
