import { combination } from './combination'
import { shelterAttack } from './kingAttack'
import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { clearance } from './depth'
import { names } from './ideas'
import { conversion } from './conversions'
import { offerPoint } from './initiative'
import { mateIdea } from './safety'
import { tacticalIdea } from './tactics'

type Idea = { title: string; why: string; follow?: string }
import { gain, points as values, recaptures, turnFor } from './facts'
const describe = (b: Chess, s: Square) => names[b.get(s)!.type] + ' on ' + s
const list = (items: string[]) => new Intl.ListFormat('en').format(items)
const king = (b: Chess) =>
  SQUARES.find((s) => b.get(s)?.type === 'k' && b.get(s)?.color === b.turn())!
const near = (a: Square, b: Square) =>
  Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(+a[1] - +b[1])) === 1

// A mating line is an example against the chosen capture. Only describe
// replies as forced when the position itself has exactly one legal move.
export function finish(m: Move) {
  const b = new Chess(m.after),
    k = king(b)
  const checkers = b.attackers(k, m.color)
  const guard = b.attackers(m.to, m.color)[0]
  if (checkers.includes(m.to) && near(k, m.to) && guard)
    return `The ${describe(b, guard)} protects ${m.to}, so the king can’t take the ${names[b.get(m.to)!.type]}.`
  const exits = SQUARES.filter((s) => near(k, s) && b.get(s)?.color !== b.turn())
  if (!exits.length) return `The king on ${k} is boxed in by its own pieces.`
  const guards = new Map<Square, Square[]>()
  for (const s of exits) {
    const test = new Chess(m.after)
    test.remove(k)
    const a = test.attackers(s, m.color).find((t) => !checkers.includes(t))
    if (a) guards.set(a, [...(guards.get(a) ?? []), s])
  }
  const support = [...guards].sort((a, b) => b[1].length - a[1].length).slice(0, 2)
  if (support.length)
    return (
      support
        .map(([a, s], i) => `${i ? 'the' : 'The'} ${describe(b, a)} covers ${list(s)}`)
        .join(', while ') + '.'
    )
  return `The king on ${k} has no escape and the check cannot be blocked or captured.`
}

function matingLine(root: Move, pv: Move[]): Idea {
  const [take, check, escape] = pv,
    end = pv.at(-1)!
  const defender = color(take.color)
  const only = new Chess(root.after).moves().length === 1
  const route = clearance(take, check)
  const piece = names[take.captured!]
  const intro = only
    ? `${take.san} is the only legal reply.`
    : `If ${defender} accepts with ${take.san}, ${color(root.color)} can attack immediately.`
  const why = [intro]
  if (route)
    why.push(
      `The ${names[take.piece]} leaves ${take.from}, clearing the way for the ${names[check.piece]} on ${check.from}.`,
    )
  if (end === check) why.push(`${check.san} traps the king on ${king(new Chess(end.after))}.`)
  else if (pv.length === 4 && check.san.endsWith('+') && escape.piece === 'k') {
    const forced = new Chess(check.after).moves().length === 1
    why.push(
      `${check.san} ${forced ? 'forces' : 'checks the king. In this line it moves with'} ${escape.san}, and ${end.san} is mate.`,
    )
  } else {
    const path = pv.slice(1)
    why.push(
      path.length <= 8
        ? `The continuation is ${notation(path, 8)}.`
        : `The attack starts with ${check.san} and ends with ${end.san} in this line.`,
    )
  }
  if (!only && check.san.endsWith('+')) {
    why.shift()
    why[0] = `If ${defender} takes with ${take.san}, ${why[0].replace(/^The /, 'the ')}`
  }
  return {
    title: route
      ? `Clear the way for the ${names[check.piece]}`
      : `Taking the ${piece} allows mate`,
    why: why.join(' '),
    follow: [sacrificeMechanism(take, check), finish(end)].filter(Boolean).join(' '),
  }
}

// Find the exact line that has opened to the king. A vacant square is
// relevant only if restoring the piece would interrupt the check.
function openedCheck(root: Move, take: Move, check: Move) {
  const b = new Chess(check.after),
    k = king(b)
  const slider = b.attackers(k, check.color).find((s) => 'brq'.includes(b.get(s)!.type))
  if (!slider) return
  for (const m of [take, root]) {
    if (b.get(m.from)) continue
    const test = new Chess(check.after)
    test.put({ type: m.piece, color: m.color }, m.from)
    if (!test.attackers(k, check.color).includes(slider))
      return `${m.san} clears ${m.from}, so ${check.san} checks the king on ${k} through that square.`
  }
  // A pawn may have left the king's shelter before the offer (e.g. ...f6).
  // Verify the ray on the actual board instead of blaming the recapture.
  if (take.piece === 'p') {
    const home = (take.from[0] + (take.color === 'b' ? '7' : '2')) as Square
    if (near(k, home) && !b.get(home)) {
      const test = new Chess(check.after)
      test.put({ type: 'p', color: take.color }, home)
      if (!test.attackers(k, check.color).includes(slider))
        return `With no pawn on ${home}, ${check.san} checks the king on ${k} through ${home}.`
    }
  }
}

// Stop at the first material recovery. Don't claim a lasting gain from
// a capture when the opponent immediately takes that piece back.
function recovery(root: Move, pv: Move[]) {
  let balance = gain(root)
  for (const [i, m] of pv.slice(0, 10).entries()) {
    balance += gain(m) * (m.color === root.color ? 1 : -1)
    if (i < 1 || m.color !== root.color || !m.captured || balance < 0) continue
    const reply = pv[i + 1]
    if (reply?.captured && gain(reply) > balance) continue
    const lead = i === 1 ? '' : `After ${notation(pv.slice(1, i), 8)}, `
    const what = `${m.san} takes the ${names[m.captured]} on ${m.to}`
    return (
      lead +
      what +
      (balance === 0 ? ' and restores the material balance from before the offer.' : '.')
    )
  }
}

function checkLine(root: Move, pv: Move[]): Idea {
  const [take, check, defense, follow] = pv
  const b = new Chess(check.after)
  const k = king(b)
  const targets = SQUARES.filter(
    (s) =>
      b.get(s)?.color === take.color &&
      'qrbn'.includes(b.get(s)!.type) &&
      b.attackers(s, root.color).includes(check.to),
  )
  const target =
    targets.find((s) => follow?.to === s && follow.captured) ||
    targets.sort((a, c) => values[b.get(c)!.type] - values[b.get(a)!.type])[0]
  const lure = take.piece === 'k'
  const rights = new Chess(take.before).getCastlingRights(take.color)
  const intro = lure
    ? `${take.san} draws the king from ${take.from} to ${take.to}${rights.k || rights.q ? ' and costs ' + color(take.color) + ' the right to castle' : ''}.`
    : `${take.san} takes the ${names[take.captured!]}.`
  const ray = openedCheck(root, take, check)
  const why = [
    intro,
    ray ??
      `${check.san} checks the king on ${k}${target ? ' and attacks the ' + describe(b, target) : ''}.`,
  ]
  if (ray && target) why.push(`The ${names[check.piece]} also attacks the ${describe(b, target)}.`)
  let consequence = ''
  if (defense && follow && target && defense.from !== target && defense.to !== target) {
    const a = new Chess(defense.after),
      f = new Chess(follow.after)
    const saves =
      a.attackers(target, take.color).includes(defense.to) &&
      !b.attackers(target, take.color).includes(defense.from)
    if (follow.captured && follow.to === target)
      consequence = `After ${defense.san}, ${follow.san} takes the ${describe(b, target)}.`
    else if (
      f.attackers(target, root.color).includes(follow.to) &&
      !a.attackers(target, root.color).includes(follow.from)
    ) {
      const pressure = f.attackers(target, root.color)
      consequence = `${defense.san} ${saves ? 'brings the ' + names[defense.piece] + ' over to defend ' + target : 'answers the check'}, but ${follow.san} adds another attacker. ${color(root.color)} now attacks ${target} with ${list(pressure.map((s) => 'the ' + describe(f, s)))}.`
    }
  }
  if (!consequence && defense && follow) {
    const threat = mateIdea([follow, ...pv.slice(4)])
    if (threat?.theme === 'threat') consequence = `After ${defense.san}, ${threat.why}`
    else if (follow.san.endsWith('+') && defense.piece === 'k') {
      consequence = `After ${defense.san}, ${follow.san} ${follow.captured ? 'takes the ' + names[follow.captured] + ' with check' : 'checks the king again on ' + defense.to}.`
      const castle = new Chess(defense.before).getCastlingRights(defense.color)
      if (castle.k || castle.q) consequence += ` The king has lost the right to castle.`
    }
  }
  const returnMove = recovery(root, pv)
  if (returnMove && !consequence) consequence = returnMove
  if (!consequence && defense && follow)
    consequence = `${color(take.color)} answers the check with ${defense.san}. ${color(root.color)} continues with ${follow.san}.`
  return {
    title: lure ? `Draw the king onto ${take.to}` : `Open a line to the king on ${k}`,
    why: why.join(' '),
    follow: consequence || undefined,
  }
}

// Identify a pawn gambit only if the actual capturer is attacked and
// responds by moving away. Tie the gained tempo to the ensuing move.
export function gambit([root, take, chase, retreat, push]: Move[]): Idea | undefined {
  if (
    root.piece !== 'p' ||
    root.captured ||
    take?.captured !== 'p' ||
    take.to !== root.to ||
    take.piece === 'p' ||
    !chase ||
    retreat?.from !== take.to ||
    retreat.captured ||
    !push ||
    push.piece !== 'p' ||
    push.captured ||
    !['d4', 'e4', 'd5', 'e5'].includes(push.to)
  )
    return
  const b = new Chess(chase.after)
  if (
    !b.attackers(take.to, root.color).includes(chase.to) ||
    !b.attackers(push.to, root.color).includes(chase.to)
  )
    return
  const piece = names[take.piece]
  return {
    title: `Give up a pawn to build the center`,
    why: `${take.san} wins a pawn for now, but ${chase.san} attacks the ${piece} on ${take.to} and supports ${push.to}.`,
    follow: `When the ${piece} retreats with ${retreat.san}, ${color(root.color)} has time for ${push.san}.`,
  }
}

function quietLine(root: Move, pv: Move[]): Idea | undefined {
  const [take, next, reply, later] = pv
  if (!later) return
  const b = new Chess(next.after)
  const target = SQUARES.find(
    (s) =>
      b.get(s)?.color === take.color &&
      'qrnb'.includes(b.get(s)!.type) &&
      b.attackers(s, root.color).includes(next.to) &&
      (reply.from === s || (later.to === s && later.captured)),
  )
  if (target) {
    const consequence =
      reply.from === target
        ? `After ${reply.san} moves the ${names[reply.piece]}, ${color(root.color)} has ${later.san}.`
        : `After ${reply.san}, ${later.san} takes the ${names[later.captured!]} on ${later.to}.`
    return {
      title: `Attack the ${names[b.get(target)!.type]} on ${target}`,
      why: `After ${take.san}, ${next.san} attacks the ${describe(b, target)}.`,
      follow: consequence,
    }
  }
  if (later.san.endsWith('+') && clearance(next, later)) {
    return {
      title: `Open a route for the ${names[later.piece]}`,
      why: `After ${take.san}, ${next.san} vacates ${next.from}.`,
      follow: `If ${color(reply.color)} plays ${reply.san}, the ${names[later.piece]} can pass through ${next.from} to give check with ${later.san}.`,
    }
  }
  if (
    later.san.endsWith('+') &&
    new Chess(later.after).attackers(later.to, root.color).includes(next.to) &&
    next.to !== reply.to
  ) {
    return {
      title: `Prepare a check on ${later.to}`,
      why: `After ${take.san}, ${next.san} covers ${later.to}.`,
      follow: `Against ${reply.san}, ${later.san} gives check with support from the ${names[next.piece]} on ${next.to}.`,
    }
  }
}

export function acceptedIdea(root: Move, pv: Move[]): Idea | undefined {
  const [take, next] = pv,
    end = pv.at(-1)
  if (!take?.captured || !next || gain(take) - gain(root) < 2 || take.promotion || root.promotion)
    return
  if (next.captured && gain(take) <= gain(root) + gain(next) && !next.san.endsWith('#')) return
  if (
    take.to !== root.to &&
    new Chess(root.before).attackers(take.to, take.color).includes(take.from)
  )
    return
  if (end?.san.endsWith('#')) return end.color === root.color ? matingLine(root, pv) : undefined
  if (next.san.endsWith('+')) return checkLine(root, pv)
  const attack = shelterAttack(root, pv)
  if (attack) return attack
  const threat = mateIdea(pv.slice(1))
  const tactic = threat ?? tacticalIdea(pv.slice(1))
  if (tactic) return { ...tactic, why: `After ${take.san}, ${tactic.why}` }
  const material = recovery(root, pv)
  if (material) {
    const before = new Chess(take.before),
      after = new Chess(take.after)
    const lost =
      next.captured &&
      next.to !== take.to &&
      before.attackers(next.to, take.color).includes(take.from) &&
      !after.attackers(next.to, take.color).includes(take.to)
    return {
      title: lost ? `Draw the defender away from ${next.to}` : 'Recover the material',
      why: lost
        ? `${take.san} pulls the ${names[take.piece]} away from the defense of ${next.to}.`
        : `${take.san} takes the ${names[take.captured]}.`,
      follow: material,
    }
  }
  return quietLine(root, pv)
}

// Keep acceptance separate from the selected defense. Never splice the
// continuation from the capture into a different reply.
export function sacrificeStory(
  root: Move,
  offer: Move,
  pv: Move[],
  accepted?: Move[],
): Idea | undefined {
  const [reply, next] = pv
  if (!offer.captured || !reply || offer.before !== root.after) return
  const takes = reply.lan === offer.lan
  const line = takes
    ? pv
    : accepted?.[0]?.lan === offer.lan && accepted[0].before === root.after
      ? accepted
      : undefined
  const trade = line && conversion([root, ...line])
  if (trade && !line?.at(-1)?.san.endsWith('#'))
    return takes
      ? trade
      : {
          title: trade.title,
          why: [trade.why, trade.follow].filter(Boolean).join(' '),
          follow: `In the selected line, ${color(reply.color)} instead plays ${reply.san}.`,
        }
  const point = offerPoint(root, offer, pv)
  if (point) {
    const follow = takes
      ? point.follow
      : `In the selected line, ${color(reply.color)} plays ${reply.san} instead.${next ? ' ' + color(next.color) + ' continues with ' + next.san + '.' : ''}`
    return { ...point, follow }
  }
  // A player may ignore a hanging piece because the move has opened
  // a more valuable capture elsewhere. Check the actual acceptance line.
  const payoff = line?.[1]
  if (
    payoff?.captured === 'q' &&
    clearance(root, payoff) &&
    offer.to !== payoff.to &&
    new Chess(root.after).attackers(payoff.to, root.color).includes(payoff.from) &&
    !new Chess(payoff.after)
      .moves({ verbose: true })
      .some((t) => t.captured && t.to === payoff.to) &&
    !line?.at(-1)?.san.endsWith('#')
  ) {
    const mark = names[offer.captured] + ' on ' + offer.to
    const escapes = reply.from === payoff.to && reply.piece === 'q'
    return {
      title: 'Open the line to the queen on ' + payoff.to,
      why: `${root.san} clears ${root.from}, so the ${names[payoff.piece]} on ${payoff.from} attacks the queen on ${payoff.to}. If ${color(offer.color)} takes the ${mark} with ${offer.san}, ${payoff.san} takes the queen with no immediate recapture.`,
      follow: takes
        ? undefined
        : escapes
          ? `${reply.san} moves the queen out of that line instead.`
          : `The selected defense is ${reply.san}.`,
    }
  }
  if (
    payoff?.captured === 'p' &&
    !payoff.isEnPassant() &&
    !root.isEnPassant() &&
    (takes || reply.from !== payoff.to) &&
    !reply.isEnPassant() &&
    root.captured === 'p' &&
    offer.piece === 'k' &&
    !new Chess(payoff.after)
      .board()
      .flat()
      .some((t) => t?.color === offer.color && t.type === 'p') &&
    !line?.at(-1)?.san.endsWith('#')
  ) {
    return {
      title: 'Remove the last two pawns',
      why: `${root.san} eliminates the pawn on ${root.to}. If ${color(offer.color)} accepts the ${names[offer.captured]} with ${offer.san}, ${payoff.san} takes the last ${color(offer.color).toLowerCase()} pawn on ${payoff.to}.`,
      follow: takes
        ? undefined
        : `In the other line, ${reply.san} leaves the pawn on ${payoff.to} in play.`,
    }
  }
  // Test a deflection on all three boards. Before the offer is taken,
  // the defender must actually be able to recapture the same piece.
  if (
    payoff?.captured &&
    payoff.before === offer.after &&
    root.captured &&
    root.to === offer.to &&
    payoff.to !== offer.to &&
    !root.promotion &&
    !offer.promotion &&
    !payoff.promotion &&
    !payoff.isEnPassant() &&
    !root.isEnPassant() &&
    values[payoff.captured] === values[offer.captured] &&
    !recaptures(payoff).length &&
    !line?.at(-1)?.san.endsWith('#') &&
    !new Chess(payoff.after).isGameOver()
  ) {
    const test = (b?: Chess) => {
      const same = b
        ?.moves({ verbose: true })
        .find(
          (t) => t.lan === payoff.lan && t.captured === payoff.captured && t.piece === payoff.piece,
        )
      if (same) return { replies: recaptures(same), same }
    }
    const old = test(turnFor(new Chess(root.after), root.color))
    const guard = old?.replies.find((t) => t.from === offer.from && t.piece === offer.piece)
    if (guard && old?.replies.length === 1) {
      const alt = !takes && reply.from === offer.from ? test(new Chess(reply.after)) : undefined
      const keep = alt?.replies.find((t) => t.from === reply.to)
      const target = names[payoff.captured]
      return {
        title: `Draw the ${names[offer.piece]} away from ${payoff.to}`,
        why: `${root.san} takes the ${names[root.captured]} on ${root.to}. The ${names[offer.piece]} on ${offer.from} is guarding the ${target} on ${payoff.to}. If it takes the ${names[offer.captured]} with ${offer.san}, ${payoff.san} takes the ${target} without a recapture. That trades pieces of equal value and leaves ${color(root.color)} a ${names[root.captured]} ahead in this sequence.`,
        follow: takes
          ? undefined
          : keep
            ? `${reply.san} keeps the ${target} defended. Now ${alt!.same.san} could be met by ${keep.san}.`
            : `${color(reply.color)} instead plays ${reply.san}.`,
      }
    }
  }

  const sequence = line && combination([root, ...line])
  if (sequence) {
    const opening =
      root.to === offer.to && !sequence.why.startsWith(root.san + ' offers')
        ? `${root.san} offers the ${names[root.piece]} on ${root.to}. `
        : ''
    return takes
      ? { ...sequence, why: opening + sequence.why }
      : {
          ...sequence,
          why: opening + [sequence.why, sequence.follow].filter(Boolean).join(' '),
          follow: `${color(reply.color)} declines with ${reply.san}.${next ? ' In that line, ' + color(next.color) + ' continues with ' + next.san + '.' : ''}`,
        }
  }
  const idea = line && acceptedIdea(root, line)
  const piece = names[offer.captured]
  const intro = `${root.san} offers the ${piece} on ${offer.to}.`
  if (takes && idea) return { ...idea, why: intro + ' ' + idea.why }
  if (takes) return
  const player = color(reply.color)
  let response = `${player} plays ${reply.san} instead of ${offer.san}.`
  if (
    next?.captured &&
    next.to === offer.from &&
    next.captured === offer.piece &&
    reply.from !== offer.from
  ) {
    response = `${player} can decline with ${notation([reply])}, but the ${names[offer.piece]} stays on ${offer.from}. ${clearance(root, next) ? 'The ' + names[root.piece] + ' has cleared ' + root.from + ', so ' : ''}${next.san} takes it.`
  } else if (
    next?.from === offer.to &&
    next.piece === offer.captured &&
    root.captured &&
    !reply.captured
  ) {
    response = `After ${reply.san}, ${next.san} saves the ${piece}. ${color(root.color)} has taken the ${names[root.captured]} on ${root.to} without losing the ${piece}.`
  } else if (next?.captured)
    response = `After ${reply.san}, ${next.san} takes the ${names[next.captured]} on ${next.to}.`
  else if (next) {
    const tactic = tacticalIdea([root, ...pv])
    response =
      `${player} declines with ${reply.san}. ` +
      (tactic
        ? [tactic.why, tactic.follow].filter(Boolean).join(' ')
        : `${color(root.color)} continues with ${next.san}.`)
  }
  if (!idea && !line)
    return {
      title: `Why offer the ${piece}?`,
      why: next
        ? `${intro} ${player} could take with ${offer.san}.`
        : `${intro} ${player} chooses ${reply.san} over ${offer.san}.`,
      follow: response.includes(reply.san) && !next ? undefined : response,
    }
  const prefix =
    idea && !idea.why.startsWith('If ') && !idea.why.startsWith('After ')
      ? `If ${player} accepts, `
      : ''
  const detail = idea
    ? [idea.why, idea.follow].filter(Boolean).join(' ')
    : `If ${player} takes with ${offer.san}, the continuation is ${notation(line!.slice(1), 6)}.`
  return {
    title: line?.at(-1)?.san.endsWith('#')
      ? `Taking the ${piece} allows mate`
      : (idea?.title ?? `The ${piece} offer on ${offer.to}`),
    why: `${intro} ${prefix}${detail}`,
    follow: response,
  }
}
// Show why accepting changes the mating geometry. Moving the defender
// back must restore a legal capture, including any pins on that square.
function sacrificeMechanism(take: Move, check: Move) {
  if (!/[+#]$/.test(check.san) || check.before !== take.after) return
  const b = new Chess(check.after)
  const k = king(b)
  const attackers = b.attackers(k, check.color)
  if (attackers.length === 2 && attackers.includes(check.to)) {
    const ray = attackers.find((s) => s !== check.to)!
    const test = new Chess(check.after)
    test.put({ type: check.piece, color: check.color }, check.from)
    if (!test.attackers(k, check.color).includes(ray))
      return `${check.san} is double check. Moving the ${names[check.piece]} off ${check.from} opens a second check from the ${describe(b, ray)}. Only a king move can answer both.`
  }
  if (
    !check.san.endsWith('#') ||
    take.piece === 'k' ||
    take.promotion ||
    b.get(take.from) ||
    check.to === take.to ||
    !new Chess(take.before).attackers(check.to, take.color).includes(take.from)
  )
    return
  const test = new Chess(check.after)
  test.remove(take.to)
  test.put({ type: take.piece, color: take.color }, take.from)
  const answer = test
    .moves({ square: take.from, verbose: true })
    .find((m) => m.to === check.to && m.captured)
  if (answer)
    return `${take.san} draws the ${names[take.piece]} away from ${take.from}. From there it could have answered the check on ${check.to} with ${answer.san}.`
}
