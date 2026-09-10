import { Chess, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import {
  capturedSquare,
  describe,
  gain,
  joined,
  king,
  other,
  pawns,
  points,
  recaptures,
  structure,
  type Insight,
} from './facts'

// Test pins with the actual capture, not just the attack map.
export function pinnedDefender(capture: Move) {
  if (!capture.captured) return
  return pinnedGuard(capture)
}
export function pinnedGuard(capture: Move) {
  const b = new Chess(capture.after),
    side = b.turn(),
    k = king(b, side)
  for (const s of b.attackers(capture.to, side)) {
    const piece = b.get(s)!
    if (piece.type === 'k') continue
    const test = new Chess(capture.after)
    test.remove(s)
    test.remove(capture.to)
    test.put(piece, capture.to)
    const pin = test
      .attackers(k, capture.color)
      .find((t) => !b.attackers(k, capture.color).includes(t) && 'brq'.includes(test.get(t)!.type))
    if (pin && test.attackers(k, capture.color).length === 1)
      return `The ${describe(b, s)} can’t take${capture.captured ? ' back' : ''} on ${capture.to}. It is pinned. Moving it would expose the king on ${k} to the ${describe(b, pin)}.`
  }
}

function openedFile(before: Chess, after: Chess, m: Move) {
  if (m.piece !== 'p' || m.to[0] === m.from[0]) return
  const f = m.from[0]
  if (
    pawns(after, m.color).some((s) => s[0] === f) ||
    !pawns(before, m.color).some((s) => s[0] === f)
  )
    return
  const enemy = pawns(after, other(m.color)).find((s) => s[0] === f)
  return enemy
    ? `The ${f}-file is now half-open for ${color(m.color)}, with a target on ${enemy}.`
    : `The ${f}-file is now open for both sides.`
}

// Count consecutive recaptures, not unrelated captures later in the line.
export function exchangeRun(pv: Move[]) {
  const moves: Move[] = []
  for (const m of pv) {
    if (!m.captured || (moves.length && capturedSquare(m) !== moves.at(-1)!.to)) break
    moves.push(m)
  }
  return moves
}

function resultOfTrade(trade: Move[], after: Chess) {
  const first = trade[0],
    last = trade.at(-1)!
  const side = first.color
  const delta = trade.reduce((sum, m) => sum + gain(m) * (m.color === side ? 1 : -1), 0)
  const before = new Chess(first.before)
  if (delta !== 0) {
    const [more] = recaptures(last)
    if (more) return `${color(more.color)} can still recapture with ${more.san}.`
    const winner = delta > 0 ? side : other(side)
    const exchange =
      trade.length === 2 && Math.abs(delta) === 2 && trade.some((m) => m.captured === 'r')
    return exchange
      ? `${color(winner)} wins the exchange, trading a minor piece for a rook.`
      : `${color(winner)} comes out ${Math.abs(delta) === 1 ? '1 material point' : 'about ' + Math.abs(delta) + ' material points'} ahead in this sequence.`
  }
  for (const c of [side, other(side)]) {
    const old = structure(before, c),
      fresh = structure(after, c)
    const isolated = fresh.isolated.find(
      (s) => !old.isolated.some((t) => t[0] === s[0]) && !fresh.passed.includes(s),
    )
    if (isolated)
      return `${color(c)}’s pawn on ${isolated} is now isolated. No pawn on either neighboring file can support it.`
    const passed = fresh.passed.find((s) => !old.passed.some((t) => t[0] === s[0]))
    if (passed) return `That leaves ${color(c)} with a passed pawn on ${passed}.`
  }
  if (first.captured === 'q' && last.captured === 'q') return 'The queens have been exchanged.'
  const file = openedFile(before, after, first) ?? openedFile(before, after, last)
  if (file) return file
  if (last.piece === 'k') {
    const rights = before.getCastlingRights(last.color)
    if (rights.k || rights.q)
      return `Moving the king costs ${color(last.color)} the right to castle.`
  }
  const surviving = after.findPiece({ type: 'b', color: other(side) })
  if (
    surviving.length === 2 &&
    before.findPiece({ type: 'b', color: side }).length === 2 &&
    after.findPiece({ type: 'b', color: side }).length === 1
  )
    return `${color(other(side))} keeps the bishop pair, while ${color(side)} has one bishop left.`
}

// Distinguish legal recaptures from the selected continuation.
export function captureIdea(pv: Move[]): Insight | undefined {
  const [m, reply, next] = pv
  if (!m.captured || m.promotion) return
  const side = color(m.color),
    enemy = color(other(m.color))
  const square = capturedSquare(m)
  const prefix = `${m.san} takes the ${names[m.captured]} on ${square}${m.isEnPassant() ? ' en passant' : ''}${m.san.endsWith('+') ? ' with check' : ''}.`
  const trade = exchangeRun(pv)
  const after = new Chess(m.after)
  if (trade.length >= 2) {
    const last = trade.at(-1)!,
      end = new Chess(last.after)
    const why =
      trade.length === 2
        ? `${prefix} ${reply.san} takes the ${names[reply.captured!]} back${reply.san.endsWith('+') ? ' with check' : ''}.`
        : `The exchange on ${m.to} runs ${notation(trade, trade.length)}.`
    const duo =
      last.piece === 'p' &&
      ['d4', 'e4', 'd5', 'e5'].includes(last.to) &&
      ['d', 'e'].every(
        (f) =>
          end.get((f + last.to[1]) as Square)?.color === last.color &&
          end.get((f + last.to[1]) as Square)?.type === 'p',
      )
    const result = resultOfTrade(trade, end) ?? afterTrade(pv, trade, end)
    const follow = duo
      ? `${color(last.color)} now has a two-pawn center on d${last.to[1]} and e${last.to[1]}.`
      : result
    return { theme: 'exchange', title: `Trade on ${m.to}`, why, follow }
  }
  const retakes = recaptures(m)
  const pin = pinnedDefender(m)
  if (!retakes.length && pin)
    return { theme: 'pin', title: `Exploit the pin on the defender`, why: prefix, follow: pin }
  if (reply?.captured && reply.to !== m.to && (gain(reply) >= gain(m) || gain(reply) >= 3)) {
    return {
      theme: 'exchange',
      title: `Captures on ${square} and ${capturedSquare(reply)}`,
      why: prefix,
      follow: `${enemy} answers with ${reply.san}, taking the ${names[reply.captured]} on ${capturedSquare(reply)}${reply.san.endsWith('+') ? ' with check' : ''}.`,
    }
  }
  if (m.piece === 'k' && reply?.san.endsWith('+'))
    return {
      theme: 'kingSafety',
      title: `The king comes out to ${m.to}`,
      why: prefix,
      follow: `${reply.san} checks the king on ${m.to}.${next ? ' ' + side + ' answers with ' + next.san + '.' : ''}`,
    }
  const target =
    reply &&
    after.get(reply.from)?.color === reply.color &&
    after.attackers(reply.from, m.color).includes(m.to)
  const pressure = target
    ? `The ${names[m.piece]} now attacks the ${describe(after, reply.from)}, which moves away with ${reply.san}.`
    : undefined
  const file = openedFile(new Chess(m.before), after, m)
  const guards = after.attackers(m.to, m.color)
  const defended = guards.length
    ? `The ${joined(guards.map((s) => describe(after, s)))} ${guards.length > 1 ? 'guard' : 'guards'} ${m.to}.`
    : undefined
  const answer =
    retakes.length && reply
      ? `${enemy} could recapture with ${retakes[0].san}, but plays ${reply.san} in this line.`
      : undefined
  return {
    theme: 'material',
    title: m.isEnPassant() ? 'Capture en passant' : `Take the ${names[m.captured]} on ${square}`,
    why: prefix + (!retakes.length ? ` ${enemy} has no immediate recapture on ${m.to}.` : ''),
    follow: pressure ?? answer ?? file ?? defended,
  }
}

export function hangingPiece([m, reply, next]: Move[]): Insight | undefined {
  if (!reply?.captured || gain(reply) <= gain(m) || reply.promotion) return
  const target = capturedSquare(reply)
  if (
    target !== m.to ||
    recaptures(reply).length ||
    (next?.captured && gain(next) + gain(m) >= gain(reply))
  )
    return
  return {
    theme: 'loss',
    title: `${reply.san} takes the ${names[reply.captured]}`,
    why: `${m.san} leaves the ${names[reply.captured]} on ${target} open to ${reply.san} without an immediate recapture on ${reply.to}.`,
    follow: pinnedDefender(reply),
  }
}

// Credit an equal exchange only when the next move uses the resulting square.
function afterTrade(path: Move[], trade: Move[], board: Chess) {
  const last = trade.at(-1)!
  const next = path[trade.length]
  const answer = path[trade.length + 1]
  if (!next || next.before !== last.after) return
  if (
    next.captured &&
    next.to !== last.to &&
    !recaptures(next).length &&
    (next.captured !== 'p' || !answer?.captured)
  ) {
    const old = new Chess(path[0].before)
    const left = trade.find(
      (m) => m.color === last.color && old.attackers(next.to, last.color).includes(m.from),
    )
    const undefended = !board.attackers(next.to, last.color).length
    if (
      left &&
      undefended &&
      old.get(next.to)?.type === next.captured &&
      old.get(next.to)?.color === last.color
    ) {
      const earlier = old
        .moves({ square: next.from, verbose: true })
        .find((m) => m.lan === next.lan)
      const oldReply = earlier && recaptures(earlier).find((r) => r.from === left.from)
      if (oldReply)
        return `Taking on ${next.to} straight away would allow ${oldReply.san}. The trade removes that defense, so ${next.san} takes the ${names[next.captured]} without an immediate recapture.`
    }
  }
  if (next.from === last.to || next.to === last.to) return
  const after = new Chess(next.after)
  if (
    answer?.from === last.to &&
    after.attackers(last.to, next.color).includes(next.to) &&
    !board.attackers(last.to, next.color).includes(next.from) &&
    !answer.captured &&
    last.piece !== 'k'
  )
    return `The recapture puts the ${names[last.piece]} on ${last.to}. ${next.san} attacks it there, so in this line ${color(last.color)} spends the next move on ${answer.san}.`
  const opened = trade.find((m) => m.from === next.to)
  if (opened && !next.captured && 'rqbn'.includes(next.piece)) {
    const target = after
      .board()
      .flat()
      .find(
        (p) =>
          p &&
          p.color === last.color &&
          'kqr'.includes(p.type) &&
          after.attackers(p.square, next.color).includes(next.to),
      )
    if (target)
      return `The exchange frees ${next.to} for the ${names[next.piece]}. ${next.san} uses that square to attack the ${describe(after, target.square)}.`
  }
  const captures = board.moves({ verbose: true }).filter((m) => m.captured && m.to === last.to)
  if (captures.length || last.piece === 'k') return
  const target = board
    .board()
    .flat()
    .find(
      (p) =>
        p &&
        p.color === next.color &&
        p.square === next.from &&
        'qrbn'.includes(p.type) &&
        board.attackers(p.square, last.color).includes(last.to),
    )
  if (target && !next.captured && !after.attackers(next.to, last.color).includes(last.to))
    return `${last.san} also attacks the ${describe(board, next.from)}. ${next.san} moves it out of that attack.`
}
// Verify a costly recapture by replaying all three captures.
export function costlyRecapture(take: Move) {
  const replies = recaptures(take)
  if (replies.length !== 1 || take.promotion || take.isEnPassant()) return
  const [retake] = replies
  if (
    retake.promotion ||
    retake.piece === 'k' ||
    points[retake.piece] <= points[take.piece] ||
    new Chess(retake.after).isGameOver()
  )
    return
  const answer = recaptures(retake).find(
    (m) => !m.promotion && !recaptures(m).length && !new Chess(m.after).isDraw(),
  )
  if (!answer) return
  return {
    retake,
    answer,
    why: `If ${color(retake.color)} tries ${retake.san}, ${answer.san} takes the ${names[retake.piece]} for the ${names[take.piece]}.`,
  }
}
// Keep legal queen trades separate from the principal variation.
export function queenChallenge(path: Move[]) {
  const [defense, next, back] = path
  if (defense?.piece !== 'q' || defense.captured || defense.san.endsWith('#')) return
  const board = new Chess(defense.after)
  const take = board
    .moves({ verbose: true })
    .find((m) => m.piece === 'q' && m.captured === 'q' && m.to === defense.to)
  if (!take) return
  const recaps = recaptures(take)
  const accepted = next?.lan === take.lan && next.before === defense.after
  const reply = accepted && back ? recaps.find((m) => m.lan === back.lan) : recaps[0]
  if (!reply) return
  const intro =
    defense.san +
    (defense.san.endsWith('+') ? ' gives check and offers' : ' offers') +
    ' a queen trade.'
  if (!accepted)
    return (
      `${intro} One option is ${take.san} ${reply.san}.` +
      (next && next.before === defense.after
        ? ` SimpleFish instead continues with ${next.san}.`
        : '')
    )
  const check = path[3]
  const attack = check && check.before === reply.after && /[+#]$/.test(check.san)
  return (
    `${intro} After ${take.san} ${reply.san}, the queens are off the board.` +
    (attack ? ` ${color(check.color)} can still give check with ${check.san}.` : '')
  )
}
