import { bishopTrap } from './bishopTrap'
import { intermediateCheck, kingSidestep } from './betweenChecks'
import { queenNet } from './queenNet'
import { captureRoute, tempoGain } from './turningPoint'
import { mateNet } from './mateNet'
import { protection, purpose } from './purpose'
import { combination } from './combination'
import { recaptureLesson } from './deflection'
import { openingIdea } from './theory'
import { pawnDecision, pawnOutcome } from './kpk'
import { Chess, type Move } from 'chess.js'
import { color, ending, notation, type Line } from './game'
import { names } from './ideas'
import { connection, escapes } from './depth'
import { castleIdea, mateIdea } from './safety'
import { acceptedIdea, gambit, finish } from './sacrifice'
import { intermezzo } from './intermezzo'
import { tacticalIdea } from './tactics'
import { queenChallenge, captureIdea, hangingPiece, pinnedDefender, pinnedGuard } from './exchanges'
import { structureChange } from './pressure'
import { endgame, promotion } from './endgames'
import {
  changeOfChecks,
  contactCheck,
  delayedBattery,
  unsafeCapture,
  stopLift,
  liftPlan,
  interruptRay,
  offerPoint,
} from './initiative'
import { battery, pawnLever, leavePin } from './formation'
import { foothold, maneuver } from './maneuvers'
import { kingRoute, pawnTactics, supportPassers, preparePasser } from './passers'
import { conversion, piecesLeft } from './conversions'
import { quietIdea } from './quiet'
import {
  capturedSquare,
  castle,
  describe,
  joined,
  king,
  other,
  type Idea,
  type Insight,
} from './facts'

export { overview } from './overview'
export type Plan = { title: string; detail: string; theme: string; step: number; focus: Idea }

function mateLine(path: Move[], start: Chess): Insight {
  const first = path[0],
    end = path.at(-1)!
  if (end.color !== first.color) {
    const forced = start.moves().length === 1
    const why = forced
      ? `${first.san} is forced.`
      : `After ${first.san}, ${color(end.color)} has a mating line.`
    return {
      theme: 'defense',
      title: forced ? 'Only one legal reply' : 'Mate in this line',
      why:
        why +
        ' ' +
        (path.length === 2
          ? `${end.san} is checkmate.`
          : `The attack starts with ${path[1].san} and ends with ${notation([end])}.`),
      follow: finish(end),
    }
  }
  if (first === end) {
    const net = mateNet(first)
    if (net)
      return { theme: 'mate', title: net.title, why: first.san + ' gives checkmate. ' + net.why }
  }
  const net = escapes(first, path.slice(1))
  if (net)
    return {
      theme: 'net',
      title: 'Close the escape on ' + net.square,
      why: net.text,
      follow: 'That makes ' + notation([end]) + ' mate in this line.',
    }
  return {
    theme: 'mate',
    title: first === end ? 'Checkmate' : 'Set up checkmate',
    why:
      first === end
        ? `${first.san} gives checkmate.`
        : `In this line, ${first.san} leads to mate with ${notation([end])}.`,
    follow: finish(end),
  }
}

function evade([m, reply, next]: Move[], b: Chess): Insight {
  const k = king(b, m.color),
    checks = b.attackers(k, other(m.color))
  const takesChecker = m.captured && checks.includes(capturedSquare(m))
  const action =
    m.piece === 'k'
      ? `moves the king off ${m.from} to ${m.to}${m.captured ? ' and takes the ' + names[m.captured] : ''}`
      : takesChecker
        ? `takes the checking ${names[m.captured!]} on ${capturedSquare(m)}${m.isEnPassant() ? ' en passant' : ''}`
        : `blocks the check from the ${describe(b, checks[0])}`
  const only = b.moves().length === 1
  const safe =
    m.piece === 'k' && piecesLeft(m.after) <= 5 && !m.captured && !only
      ? new Chess(m.after)
      : undefined
  const escort = safe?.attackers(m.to, m.color).filter((s) => safe.get(s)?.type !== 'k')
  const guards = safe
    ?.board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color === m.color &&
        safe.attackers(p.square, m.color).includes(m.to) &&
        safe.isAttacked(p.square, other(m.color)),
    )
  const defense =
    safe && guards?.[0]
      ? ` From ${m.to} the king guards the ${describe(safe, guards[0].square)}, which is under attack.`
      : safe && escort?.length
        ? ` The ${describe(safe, escort[0])} covers ${m.to}.`
        : ''
  const why = `${m.san} ${action}.${defense}${only ? ' It is the only legal move.' : ''}`
  const pin = reply && pinnedDefender(reply)
  const follow =
    reply && reply.captured
      ? `${reply.san} takes the ${names[reply.captured]}.${pin ? ' ' + pin : next?.captured && next.to === reply.to ? ' ' + next.san + ' takes back.' : ''}`
      : undefined
  return {
    theme: 'evasion',
    title: only
      ? 'Only one legal move'
      : m.piece === 'k'
        ? 'Move out of check'
        : takesChecker
          ? 'Capture the checking piece'
          : 'Block the check',
    why,
    follow,
  }
}

function checking([m, r, next]: Move[], a: Chess): Insight {
  const k = king(a, a.turn()),
    checkers = a.attackers(k, m.color)
  const double = checkers.length > 1
  const first = double
    ? `${m.san} gives double check from ${joined(checkers)}. Only a king move can answer both checks.`
    : `${m.san} ${m.captured ? 'takes the ' + names[m.captured] + ' and ' : ''}checks the king on ${k}.`
  if (!r) return { theme: 'check', title: double ? 'Double check' : 'Check on ' + k, why: first }
  const rights = a.getCastlingRights(r.color)
  const response =
    a.moves().length === 1
      ? `${r.san} is the only legal reply.`
      : r.piece === 'k'
        ? `${r.san} moves the king to ${r.to}.`
        : r.captured
          ? `${r.san} takes the ${names[r.captured]}.`
          : `${r.san} blocks the check on ${r.to}.`
  const loses = r.piece === 'k' && (rights.k || rights.q)
  const pin = next && pinnedDefender(next)
  const follow = loses
    ? `The king move costs ${color(r.color)} the right to castle.`
    : pin
      ? `${next.san} takes the ${names[next.captured!]}. ${pin}`
      : next?.captured
        ? `${next.san} takes the ${names[next.captured]} on ${capturedSquare(next)}.`
        : undefined
  return {
    theme: 'check',
    title: double ? 'Double check' : loses ? 'Disrupt castling' : 'Check the king on ' + k,
    why: first + ' ' + response,
    follow,
  }
}

// Keep explanations anchored to the selected move.
function select(path: Move[]): Insight {
  const [m, r] = path
  const b = new Chess(m.before),
    a = new Chess(m.after)
  if (a.isDraw() && !a.isCheckmate())
    return {
      theme: 'draw',
      title: ending(a),
      why: a.isStalemate()
        ? `${m.san} leaves ${color(a.turn())} with no legal move and no check. The game is drawn by stalemate.`
        : `${m.san} draws the game (${ending(a).toLowerCase()}).`,
    }
  const between = intermezzo(m, path.slice(1))
  if (between) return { theme: 'tactic', ...between }
  if (m.san.endsWith('#')) return mateLine(path, b)
  if (path.at(-1)!.san.endsWith('#')) {
    const sacrifice = acceptedIdea(m, path.slice(1))
    return sacrifice ? { theme: 'sacrifice', ...sacrifice } : mateLine(path, b)
  }
  const forcingIdea = bishopTrap(m) ?? intermediateCheck(m) ?? queenNet(m, r)
  if (forcingIdea) return forcingIdea
  if (m.captured && m.piece !== 'p' && r && !r.captured && !r.san.endsWith('+') && !b.inCheck()) {
    const hidden = recaptureLesson(m, r)
    if (hidden) return { theme: 'tactic', title: 'Why taking back fails', why: hidden }
  }
  const exchange =
    conversion(path) ?? (!b.inCheck() && !a.inCheck() ? pawnTactics(path, a) : undefined)
  if (exchange) return exchange
  const sequence = combination(path)
  if (sequence) return sequence
  const defense = stopLift(m)
  if (defense) return defense
  const immediate = mateIdea(path)
  if (immediate && (immediate.theme === 'threat' || immediate.theme === 'interference'))
    return immediate
  const sacrifice = (r && offerPoint(m, r, path.slice(1))) || acceptedIdea(m, path.slice(1))
  if (sacrifice) return { theme: 'sacrifice', ...sacrifice }
  if (m.promotion) return promotion(m)
  if (immediate) return immediate
  if (a.inCheck() && a.attackers(king(a, a.turn()), m.color).length > 1) return checking(path, a)
  const tactic = tacticalIdea(path)
  if (tactic) return { theme: 'tactic', ...tactic }
  const sidestep = kingSidestep(m)
  if (sidestep) return sidestep
  const route = piecesLeft(m.after) > 0 && kingRoute(path, b, a)
  if (route) return route
  if (b.inCheck()) {
    const response = evade(path, b)
    const route = m.piece === 'k' && !response.follow ? purpose(path, b, a) : undefined
    if (route) return { ...response, follow: route.why }
    return response
  }
  const net = escapes(m, path.slice(1))
  if (net) return { theme: 'net', title: `Deny the king ${net.square}`, why: net.text }
  if (castle(m)) return castleIdea(m)!
  const tempo = gambit(path)
  if (tempo) return { theme: 'gambit', ...tempo }
  const material = hangingPiece(path)
  if (material) return material
  if (a.inCheck() && r?.to !== m.to) return checking(path, a)
  const sequenceGain = captureRoute(path) ?? tempoGain(path)
  if (sequenceGain) return sequenceGain
  const escort = preparePasser(path, b, a)
  if (escort) return escort
  const opening = openingIdea(path)
  if (opening) return opening
  const change = structureChange(path)
  if (change) return change
  const capture = captureIdea(path)
  if (capture) return capture
  const active =
    supportPassers(m, a, path) ??
    liftPlan(m) ??
    delayedBattery(path, a) ??
    contactCheck(m, a) ??
    interruptRay(m, b, a) ??
    leavePin(m, b) ??
    battery(m, a)
  if (active) return active
  if (m.piece === 'q' || m.piece === 'n' || m.piece === 'b') {
    const safe = unsafeCapture(m, b, a)
    if (safe) return safe
  }
  const endingIdea = endgame(path, b, a)
  if (endingIdea) return endingIdea
  const routePlan = foothold(path, a)
  if (routePlan) return routePlan
  const plan = pawnLever(path, a) ?? quietIdea(path, b, a)
  if (
    [
      'develop',
      'coordination',
      'support',
      'restrict',
      'defense',
      'defend',
      'center',
      'route',
    ].includes(plan.theme) &&
    !plan.follow
  ) {
    const defense = protection(m, b, a)
    if (defense) return defense
    const concrete = purpose(path, b, a)
    if (concrete) return concrete
  }
  if (['develop', 'coordination', 'route', 'support'].includes(plan.theme) && !plan.follow) {
    const more = maneuver(path, a)
    if (more) return more
  }
  if (plan.theme === 'coordination' && !plan.follow) {
    const safety = changeOfChecks(m, b, a)
    if (safety) return safety
    plan.follow = connection(m, path.slice(1, 5))
  }
  return plan
}

export function planFor(pv: Move[], offset: 0 | 1): Plan | undefined {
  const path = pv.slice(offset)
  if (!path.length) return
  const { theme, ...focus } = select(path)
  const solved = pawnDecision(path[0])
  if (solved) {
    if (solved.grade.tone === 'bad' || path[0].promotion || path[0].captured) {
      focus.title = solved.title
      focus.why = solved.why
      focus.follow = solved.follow
    } else {
      focus.follow = [focus.follow, solved.why, solved.follow].filter(Boolean).join(' ')
    }
  }
  if (path[0].captured && !solved) {
    const outcome = pawnOutcome(path[0].after)
    if (outcome)
      focus.follow = [
        focus.follow,
        'That leaves king and pawn against king. ' +
          (outcome === 'draw'
            ? 'The lone king can draw with best play.'
            : color(outcome) + ' can force a win.'),
      ]
        .filter(Boolean)
        .join(' ')
  }
  const [, reply, next] = path
  if (
    !solved &&
    reply &&
    next &&
    !path.at(-1)?.san.endsWith('#') &&
    !focus.why.includes(reply.san) &&
    !focus.follow?.includes(next.san) &&
    [
      'passer',
      'passed',
      'escort',
      'advance',
      'coordination',
      'pressure',
      'route',
      'restrict',
      'support',
    ].includes(theme)
  ) {
    focus.follow = queenChallenge(path.slice(1)) ?? focus.follow
  }
  // Include only replies relevant to the selected move.
  if (
    !focus.follow &&
    reply &&
    next &&
    !focus.why.includes(reply.san) &&
    !path.at(-1)!.san.endsWith('#')
  ) {
    const a = new Chess(reply.after)
    const first = path[0]
    if (
      next.captured &&
      capturedSquare(next) === reply.to &&
      next.captured === reply.piece &&
      (capturedSquare(reply) === first.to || next.from === first.to)
    )
      focus.follow = `After ${reply.san}, ${next.san} takes the ${names[next.captured]} on ${capturedSquare(next)}.`
    else if (
      first.piece !== 'k' &&
      a.attackers(first.to, reply.color).includes(reply.to) &&
      a.get(first.to)?.color === first.color
    ) {
      const after = new Chess(next.after)
      const response =
        next.from === first.to
          ? `${next.san} moves it away.`
          : after.attackers(first.to, first.color).includes(next.to)
            ? `${next.san} defends it.`
            : undefined
      if (response)
        focus.follow = `${reply.san} attacks the ${names[first.promotion ?? first.piece]} on ${first.to}. ${response}`
    }
  }
  if (
    !solved &&
    !/pin|expose the king|can’t take/i.test(focus.why + ' ' + (focus.follow ?? '')) &&
    !path.at(-1)?.san.endsWith('#') &&
    path[0].piece !== 'k' &&
    (path[0].san.endsWith('+') || theme === 'tactic' || theme === 'pressure')
  ) {
    const guard = pinnedGuard(path[0])
    if (guard) focus.why += ' ' + guard
  }
  const detail = [focus.why, focus.follow].filter(Boolean).join(' ')
  return { theme, focus, step: offset + 1, title: focus.title, detail }
}

export function positionalIdea(pv: Move[]) {
  if (!pv.length) return ''
  const plan = planFor(pv, 0)!
  return plan.detail
}
export function strategy(lines: Line[], offset: 0 | 1) {
  const plan = lines.length && planFor(lines[0].pv, offset)
  return plan ? plan.title + '. ' + plan.detail : ''
}
