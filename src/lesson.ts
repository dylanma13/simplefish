import { turningPoint } from './turningPoint'
import { combination } from './combination'
import { blockade, guardFork, retryReply, missedPiece } from './branches'
import { recaptureLesson } from './deflection'
import {
  consequence,
  blockedCapture,
  compareExchanges,
  missedTactic,
  missedWindow,
} from './opportunity'
import { Chess, SQUARES, type Move } from 'chess.js'
import { color, notation, type Line } from './game'
import { names } from './ideas'
import { tacticalText } from './tactics'
import { exchangeRun, pinnedDefender } from './exchanges'
import { recaptures as legalRecaptures } from './facts'
import { pawnTactics } from './passers'
import { conversion } from './conversions'
import { stopLift } from './initiative'
import { mateIdea } from './safety'
import { planFor } from './position'
import { sacrificeStory, gambit } from './sacrifice'
import { intermezzo } from './intermezzo'

import type { assess } from './verdict'

export type Review = { grade: ReturnType<typeof assess>; previous: Line[]; after: Line }

// Test the exact resource in both positions. A knight capture on e5 after
// Qxe5+ is very different from the same knight move to an empty e5.
function prevented(root: Move, reply: Move, best: Move) {
  const alt = new Chess(best.after)
  const same = alt.moves({ verbose: true }).find((m) => m.lan === reply.lan)
  if (reply.captured && !reply.isEnPassant()) {
    const target = names[reply.captured]
    if (
      reply.to === root.to &&
      best.to !== root.to &&
      alt.get(reply.to)?.color !== root.color &&
      !root.promotion
    )
      return 'With ' + best.san + ', the ' + target + ' never lands on ' + reply.to + '.'
    if (best.from === reply.to && !alt.get(reply.to))
      return best.san + ' moves the ' + target + ' away from ' + reply.to + '.'
    if (same && same.captured === reply.captured) {
      const retake = (m: Move) => legalRecaptures(m)[0]
      const defense = retake(same)
      if (defense?.piece === 'k' && !retake(reply)) {
        const actual = new Chess(reply.after),
          alternative = new Chess(same.after)
        const source = actual.attackers(reply.to, reply.color).find((from) => {
          if (
            !'brq'.includes(actual.get(from)!.type) ||
            alternative.get(from)?.type !== actual.get(from)!.type ||
            alternative.get(from)?.color !== reply.color
          )
            return false
          const test = new Chess(same.after)
          test.remove(best.to)
          return test.attackers(same.to, reply.color).includes(from)
        })
        if (source)
          return (
            best.san +
            ' blocks the ' +
            names[actual.get(source)!.type] +
            ' on ' +
            source +
            ' from guarding ' +
            reply.to +
            ', so ' +
            color(root.color) +
            ' could answer ' +
            same.san +
            ' with ' +
            defense.san +
            '.'
          )
      }
      if (defense && !retake(reply))
        return (
          'After ' +
          best.san +
          ', ' +
          same.san +
          ' can be met with ' +
          defense.san +
          '. That recapture is missing after ' +
          root.san +
          '.'
        )
    }
  }
  if (!same && best.piece === 'p' && reply.piece === 'p' && best.to === reply.to && !reply.captured)
    return `${color(root.color)} can occupy ${best.to} first with ${best.san}, blocking the pawn on ${reply.from}.`
  if (!same) {
    const block = blockedCapture(root, reply, best)
    if (block) return block
  }
  if (!same && best.to === reply.from && best.captured === reply.piece)
    return (
      best.san + ' removes the ' + names[reply.piece] + ' before it can play ' + reply.san + '.'
    )
  if (!same && best.san.endsWith('+'))
    return best.san + ' gives check, so ' + reply.san + ' is not a legal reply.'
  if (!same) return 'After ' + best.san + ', ' + reply.san + ' is no longer a legal reply.'
}
export function errorReview(review?: Review) {
  return review && ['Mistake', 'Blunder', 'Inaccuracy', 'Miss'].includes(review.grade.label)
}
function exposed(root: Move, check: Move) {
  if (!'brq'.includes(check.piece)) return false
  const board = new Chess(check.after)
  const king = SQUARES.find(
    (s) => board.get(s)?.type === 'k' && board.get(s)?.color === root.color,
  )!
  if (board.get(root.from) || !board.attackers(king, check.color).includes(check.to)) return false
  board.put({ type: root.piece, color: root.color }, root.from)
  return !board.attackers(king, check.color).includes(check.to)
}
// A pawn or piece may look defended but recapturing can open a line to
// the king. Check actual attacks after the recapture, including the case
// where the engine avoids taking back.
function punishment(root: Move, pv: Move[]) {
  const [reply, answer, follow] = pv
  if (!reply) return ''
  const sequence = combination(pv)
  if (sequence) return [sequence.why, sequence.follow].filter(Boolean).join(' ')
  const defense = stopLift(reply)
  if (defense) return [defense.why, defense.follow].filter(Boolean).join(' ')
  const tactic = tacticalText(pv)
  if (tactic) return tactic
  const tempo = gambit([root, ...pv])
  if (tempo) return [tempo.why, tempo.follow].join(' ')
  if (reply.captured && !reply.isEnPassant()) {
    const recaptures = legalRecaptures(reply)
    const pinned = pinnedDefender(reply)
    if (!recaptures.length && pinned) return pinned
    const sequence = exchangeRun(pv)
    if (sequence.length >= 3 && sequence[1].piece !== 'k') {
      const exchange = planFor(pv, 0)
      if (exchange?.theme === 'exchange') return exchange.detail
    }
    if (!recaptures.length && !answer?.captured)
      return `There’s no immediate recapture on ${reply.to}.`
    for (const take of recaptures) {
      if (take.lan === answer?.lan || take.from !== root.to) continue
      for (const check of new Chess(take.after).moves({ verbose: true })) {
        if (!/[+#]$/.test(check.san) || !exposed(root, check)) continue
        if (
          !new Chess(check.after)
            .moves({ verbose: true })
            .some((m) => m.to === check.to && m.captured)
        )
          return `Taking back with ${take.san} allows ${check.san} along the line through ${root.from}, the square ${root.san} left open.`
      }
    }
    if (answer?.captured && answer.to === reply.to && follow && /[+#]$/.test(follow.san)) {
      const after = new Chess(follow.after)
      const check = `After ${answer.san}, ${follow.san} gives check`
      if (
        answer.piece === 'k' &&
        after.get(root.to)?.color === root.color &&
        after.attackers(root.to, reply.color).includes(follow.to)
      )
        return `${check} and attacks the ${names[after.get(root.to)!.type]} on ${root.to}.`
      if (exposed(root, follow))
        return `${check} through ${root.from}, the square ${root.san} left open.`
      return check + '.'
    }
  }
  const plan = planFor(pv, 0)
  if (plan) return plan.detail
  return answer && follow
    ? `If ${color(root.color)} responds with ${answer.san}, ${color(reply.color)} can continue with ${follow.san}.`
    : ''
}

function great(root: Move, best: Line, second: Line) {
  const [alt, response] = second.pv
  const scores = `${best.engine ?? 'The analysis'} gives ${best.score} for White after ${root.san}, compared with ${second.score} after ${alt.san}.`
  if (
    root.captured &&
    !root.isEnPassant() &&
    new Chess(alt.after).get(root.to)?.color === (root.color === 'w' ? 'b' : 'w')
  ) {
    const target = names[root.captured]
    const escape =
      response?.from === root.to
        ? `lets the ${target} move away with ${response.san}`
        : `leaves the ${target} on the board`
    const action = new Chess(root.before).inCheck() ? 'answers the check and takes' : 'takes'
    return `${root.san} ${action} the ${target} on ${root.to}. ${alt.san} ${escape}. ${scores}`
  }
  const lead = `The next best move, ${alt.san}, is much worse for ${color(root.color)}. ${scores}`
  if (!response) return lead
  const tactic = tacticalText(second.pv.slice(1))
  const target = response.captured
    ? ' takes the ' + names[response.captured] + ' with '
    : ' can play '
  const reason = prevented(alt, response, root)
  return `${lead} After ${alt.san}, ${color(response.color)}${target}${response.san}. ${tactic ?? reason ?? ''}`.trim()
}

export function stillWinning(root: Move, review?: Review) {
  return (
    review?.grade.label === 'Inaccuracy' &&
    review.after.type === 'cp' &&
    review.after.amount * (root.color === 'w' ? 1 : -1) > 300
  )
}
export function lesson(root: Move, pv: Move[], why: string, review?: Review, alternate = false) {
  const [reply] = pv
  if (alternate) return why
  if (!review || !review.after.pv.length) return why
  const {
    grade,
    previous: [best, second],
    after,
  } = review
  const answer = reply ?? after.pv[0]
  const [better] = best.pv
  const { label, offer } = grade
  const text: string[] = []
  if (label === 'Unclear') return why
  if (errorReview(review) && root.lan !== better.lan && !pv.at(-1)?.san.endsWith('#')) {
    const stopped = blockade(best.pv, [root, ...pv])
    if (stopped) return stopped
    if (answer.captured) {
      const tactic = recaptureLesson(answer, pv[1])
      if (tactic) return root.san + ' allows ' + answer.san + '. ' + tactic
    } else if (better.captured) {
      const tactic = recaptureLesson(better, best.pv[1])
      if (tactic)
        return (
          'Instead of ' +
          root.san +
          ', ' +
          color(root.color) +
          ' can play ' +
          better.san +
          '. ' +
          tactic
        )
    }
  }
  const direct = conversion([root, ...pv])
  const counter =
    errorReview(review) &&
    (conversion(pv) ??
      (answer.piece === 'p' ? pawnTactics(pv, new Chess(answer.after)) : undefined))
  if (errorReview(review) && (direct || counter) && !pv.at(-1)?.san.endsWith('#')) {
    const plan = direct || counter
    if (plan) {
      const alternatives = new Chess(better.after).moves({ verbose: true })
      const canTrade = alternatives.some((t) => t.piece === 'r' && t.captured === 'r')
      const sameReply = alternatives.some(
        (t) => t.lan === answer.lan && t.captured === answer.captured,
      )
      const comparison =
        better.lan === root.lan
          ? ''
          : answer.piece === 'r' && answer.captured === 'r' && !canTrade
            ? `${better.san} avoids the immediate rook trade.`
            : !sameReply
              ? `${better.san} avoids this reply.`
              : `${best.engine ?? 'The analysis'} prefers ${better.san}.`
      return [
        direct || !counter ? '' : `${root.san} allows ${answer.san}.`,
        plan.why,
        plan.follow,
        comparison,
      ]
        .filter(Boolean)
        .join(' ')
    }
  }
  if (errorReview(review)) {
    const stop = stopLift(answer, better, root)
    if (stop)
      return [`${root.san} allows ${answer.san}.`, stop.why, stop.follow].filter(Boolean).join(' ')
    if (stillWinning(root, review)) {
      return `${why} ${color(root.color)} still has a large advantage, though ${best.engine ?? 'The analysis'} preferred ${better.san} at depth ${best.depth}.`
    }
  }
  if (label === 'Brilliant' && offer?.captured) {
    const idea = intermezzo(root, pv) ?? sacrificeStory(root, offer, pv)
    if (idea) return [idea.why, idea.follow].filter(Boolean).join(' ')
    text.push(`${root.san} offers the ${names[offer.captured]} on ${offer.to}.`)
    if (offer.lan !== answer.lan)
      text.push(
        `${after.engine ?? 'The analysis'} prefers ${answer.san} to taking with ${offer.san}.`,
      )
    else if (after.type === 'mate')
      text.push(`Even against best play, ${color(root.color)} can force mate.`)
  } else if (label === 'Great move' && second) {
    if (direct) return why
    const defense = stopLift(root)
    if (defense)
      return `${defense.why} ${best.engine ?? 'The analysis'} scores ${root.san} at ${best.score} for White, versus ${second.score} after ${second.pv[0].san}.`
    text.push(great(root, best, second))
  } else if (errorReview(review) || label === 'Allows mate' || label === 'Missed mate') {
    if (root.lan === better.lan)
      text.push(
        `A new search found a stronger reply, ${answer.san}. The earlier evaluation may be too optimistic.`,
      )
    else if (label === 'Allows mate')
      text.push(
        `${root.san} allows forced mate in ${Math.abs(after.amount)}. ${better.san} avoids that mating line.`,
      )
    else if (label === 'Missed mate')
      text.push(
        `${better.san} forces mate in ${Math.abs(best.amount)}. ${best.engine ?? 'The analysis'} no longer sees that forced win after ${root.san}.`,
      )
    else {
      if (
        root.piece === 'p' &&
        !root.captured &&
        !answer.captured &&
        answer.piece === 'p' &&
        new Chess(root.after).attackers(answer.from, root.color).includes(root.to)
      )
        text.push(why)
      const action = answer.captured ? `takes the ${names[answer.captured]} with` : 'can play'
      text.push(`${color(answer.color)} ${action} ${answer.san}.`)
      const comparison =
        prevented(root, answer, better) ?? `The stronger move here was ${notation([better])}.`
      const tempo = gambit([root, ...pv])
      if (tempo) return [tempo.why, tempo.follow, comparison].join(' ')
      const tactic = tacticalText(pv)
      if (tactic) {
        const resource = /\bforks?\b/i.test(tactic) ? guardFork(root, answer, better) : undefined
        return [...text, punishment(root, pv), resource ?? comparison].join(' ')
      }
      const missed = missedTactic(root, pv, best.pv)
      if (missed) return missed
      const window = missedWindow(root, answer, better)
      if (window) return window
      const loose = missedPiece(root, pv, best.pv)
      if (loose) return loose
      const alternative = retryReply(best.pv, [root, ...pv])
      if (alternative) return alternative
      if (
        !answer.captured &&
        !root.captured &&
        best.pv[1] &&
        root.lan !== better.lan &&
        !pv.at(-1)?.san.endsWith('#')
      ) {
        const threat = mateIdea(best.pv)
        if (threat?.follow && !mateIdea([root, answer]) && !mateIdea(pv)) {
          return [root.san + ' allows ' + answer.san + '.', threat.why, threat.follow].join(' ')
        }
      }
      const turn = turningPoint(root, pv, best.pv)
      if (turn) return turn
      const exchanges = compareExchanges(root, pv, best.pv)
      if (exchanges) return exchanges
      const later = consequence(root, pv, best.pv)
      if (later) return later
      // Avoid telling the reader about the same capture twice.
      const detail = punishment(root, pv)
      if (detail.startsWith(answer.san + ' takes ') || detail.startsWith(answer.san + ' captures '))
        return [detail, comparison].join(' ')
      if (comparison.startsWith('The stronger move here was') && best.pv.length >= 2) {
        const point = planFor(best.pv, 0)?.focus
        if (
          point &&
          point.why !== detail &&
          point.why.length <= 245 &&
          point.why.includes(better.san)
        ) {
          const impact = detail.startsWith(answer.san + ' ') ? detail : text.join(' ')
          return [impact, 'The alternative is ' + notation(best.pv, 3) + '.', point.why]
            .filter(Boolean)
            .join(' ')
        }
      }
      text.push(comparison)
    }
  }
  if (errorReview(review)) text.push(punishment(root, pv))
  else if (label !== 'Great move' || !root.captured || tacticalText([root, ...pv])) text.push(why)
  return text.filter(Boolean).join(' ')
}
