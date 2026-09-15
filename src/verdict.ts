import { possibleTrap } from './bishopTrap'
import { mateNet, lineOpened } from './mateNet'
import { pawnDecision } from './kpk'
import { Chess, SQUARES, type Move } from 'chess.js'
import { names, motifs } from './ideas'
import { inBook, color, type Line } from './game'

import { points as value } from './facts'
const taken = (m?: Move) => (m?.captured ? value[m.captured] : 0)

// Chess.com grade bands use Lichess winning chances as a proxy. Scores favor White when positive.
export function chance(line: Line | undefined, side: number) {
  if (!line) return 0.5
  if (line.type === 'mate') return line.amount * side > 0 ? 1 : 0
  return 1 / (1 + Math.exp(-0.00368208 * side * line.amount))
}
export function band(loss: number) {
  if (loss <= 0) return 'Best move'
  if (loss <= 0.02) return 'Excellent'
  if (loss <= 0.05) return 'Good move'
  if (loss <= 0.1) return 'Inaccuracy'
  if (loss <= 0.2) return 'Mistake'
  return 'Blunder'
}
type Verdict = { label: string; tone: string; reason?: string; offer?: Move }
export function findOffer(move: Move, position: Chess, pv: Move[]) {
  if (move.promotion || !pv.length) return
  const before = new Chess(move.before)
  const [defense, next] = pv
  const captures = position.moves({ verbose: true }).filter((take) => {
    if (!take.captured || take.captured === 'p' || taken(take) - taken(move) < 2) return false
    // The move must create a new offer.
    if (take.to !== move.to && before.attackers(take.to, take.color).includes(take.from))
      return false
    if (
      take.lan === defense.lan &&
      (!next || (taken(take) - taken(move) - taken(next) < 2 && !next.san.endsWith('#')))
    )
      return false
    // Include recaptures outside the PV.
    return !new Chess(take.after)
      .moves({ verbose: true })
      .some((r) => r.to === take.to && (taken(take) - taken(move) - taken(r) < 2 || r.promotion))
  })
  return (
    captures.find((t) => t.lan === defense.lan) ?? captures.sort((a, b) => taken(b) - taken(a))[0]
  )
}
export function assess(
  move: Move,
  previous: Line[],
  reply: Line | undefined,
  position: Chess,
  prior?: Line,
  history?: Move[],
): Verdict {
  const best = previous[0],
    second = previous[1]
  const side = move.color === 'w' ? 1 : -1
  const candidate = previous.find((l) => l.pv[0].lan === move.lan)
  const mate = (l?: Line) => (l?.type === 'mate' ? Math.sign(l.amount * side) : 0)
  const good = (label: string, reason?: string, offer?: Move) => ({
    label,
    tone: 'good',
    reason,
    offer,
  })
  if (position.isCheckmate()) return good('Checkmate')
  if (history && history.at(-1)?.lan === move.lan && inBook(history)) return good('Book move')
  if (!position.isThreefoldRepetition()) {
    const solved = pawnDecision(move)
    if (solved) return solved.grade
  }
  if (mate(reply) < 0)
    return mate(best) < 0
      ? { label: 'Already facing mate', tone: 'warn' }
      : { label: 'Allows mate', tone: 'bad' }
  const target = chance(best, side)
  const sameDepth = candidate && candidate.depth === best.depth
  const played = chance(
    sameDepth && reply && candidate.type === 'cp' && reply.type === 'cp' ? candidate : reply,
    side,
  )
  const loss = Math.max(0, target - played)
  const alternative = candidate === best ? second : best
  const sound =
    reply &&
    loss <= 0.02 &&
    played >= 0.45 &&
    chance(reply, side) >= 0.45 &&
    target - chance(reply, side) <= 0.05
  if (
    sound &&
    alternative &&
    chance(alternative, side) < 0.8 &&
    (mate(best) !== 1 || mate(reply) === 1)
  ) {
    const take = findOffer(move, position, reply.pv)
    if (take) {
      const accepted = take.lan === reply.pv[0].lan
      const why = accepted
        ? mate(reply) === 1
          ? 'There is a forced mate after ' + take.san + '.'
          : 'After ' +
            take.san +
            ', ' +
            color(move.color) +
            ' has compensation for the material in the engine line.'
        : (reply.engine ?? 'The analysis') +
          ' prefers ' +
          reply.pv[0].san +
          ' to accepting with ' +
          take.san +
          '.'
      return good(
        'Brilliant',
        move.san + ' offers the ' + names[take.captured!] + ' on ' + take.to + '. ' + why,
        take,
      )
    }
  }
  if (mate(reply) > 0) return good('Forced mate')
  if (mate(best) > 0 && mate(candidate) !== 1) return { label: 'Missed mate', tone: 'bad' }
  if (
    candidate === best &&
    second &&
    best.depth === second.depth &&
    target >= 0.45 &&
    target - chance(second, side) > 0.1 &&
    // A shallow search can miss a trapped bishop.
    !possibleTrap(move) &&
    (!reply || chance(reply, side) >= 0.45)
  ) {
    return good(
      'Great move',
      'The next choice, ' +
        second.pv[0].san +
        ', gives ' +
        color(move.color) +
        ' a much worse position (' +
        second.score +
        ' for White).',
    )
  }
  if (prior && target >= 0.7 && target - chance(prior, side) > 0.1 && played <= 0.55 && loss <= 0.2)
    return {
      label: 'Miss',
      tone: 'bad',
      reason:
        'The last move gave ' +
        color(move.color) +
        ' a winning chance with ' +
        best.pv[0].san +
        '. ' +
        move.san +
        ' lets it slip.',
    }
  // Deeper estimates do not change the original search ranking.
  const label = loss === 0 && !candidate ? 'Excellent' : band(loss)
  if (
    reply &&
    loss > 0.02 &&
    loss <= 0.1 &&
    (Number(move.to[1]) - Number(move.from[1])) * side > 0 &&
    !move.captured
  ) {
    const fork = (pv: Move[]) => motifs(pv).some((t) => t.name === 'Fork')
    const tactic = fork([move, ...reply.pv]) && !fork(best.pv)
    const sacrifice =
      findOffer(move, position, reply.pv) &&
      !findOffer(best.pv[0], new Chess(best.pv[0].after), best.pv.slice(1))
    if (tactic || sacrifice)
      return {
        label: 'Tricky',
        tone: loss > 0.05 ? 'warn' : 'good',
        reason:
          'This ' +
          label.toLowerCase() +
          ' creates a ' +
          (tactic ? 'fork' : 'piece offer') +
          ' that ' +
          best.pv[0].san +
          ' does not.',
      }
  }
  return { label, tone: loss > 0.1 ? 'bad' : loss > 0.05 ? 'warn' : 'good' }
}

export function mateExplanation(move: Move, reply: Move, better: Move) {
  const position = new Chess(reply.after)
  const king = SQUARES.find((square) => {
    const piece = position.get(square)
    return piece?.type === 'k' && piece.color === move.color
  })
  const attacker = position.attackers(king!, reply.color)[0]
  const reason = [color(reply.color) + ' checkmates with ' + reply.san + '.']
  const opened = lineOpened(move, reply)
  if (opened) reason.push(opened)
  const net = mateNet(reply)
  if (net && !opened) reason.push(net.why)
  else if (attacker) {
    const defenders = position.attackers(attacker, reply.color)
    const protector = defenders.find((square) => position.get(square)!.type !== 'k')
    const adjacent = position.attackers(attacker, move.color).includes(king!)
    if (adjacent && protector) {
      reason.push(
        'The ' +
          names[position.get(protector)!.type] +
          ' on ' +
          protector +
          ' guards ' +
          attacker +
          ', so the king cannot take the checking piece.',
      )
    }
  }
  // Only suggest a defense if it is legal against the same reply in the better line.
  const alternative = new Chess(better.after)
  const check = alternative.moves({ verbose: true }).find((m) => m.lan === reply.lan)
  if (check?.san.endsWith('+')) {
    alternative.move(check)
    const defenses = alternative.moves({ verbose: true })
    const defense = defenses.find((m) => m.to === check.to && m.captured) ?? defenses[0]
    reason.push(
      'After ' +
        better.san +
        ', ' +
        color(move.color) +
        ' can answer ' +
        check.san +
        ' with ' +
        defense.san +
        '.',
    )
  }
  return reason.join(' ')
}
