import { costlyRecapture } from './exchanges'
import { Chess, SQUARES, type Move } from 'chess.js'
import { color } from './game'
import { names } from './ideas'
import {
  center,
  pawns,
  other,
  joined,
  points,
  structure,
  distance,
  isPawn,
  supports,
  king,
} from './facts'
// Explain changes caused by the selected move. A later capture only
// supplies evidence while both units still occupy their original squares.
export function pressureIdea([m, reply, next]: Move[]) {
  if (m.captured || m.promotion || /[+#]$/.test(m.san) || reply?.to === m.to || m.piece === 'k')
    return
  const us = m.color,
    them = other(us)
  const a = new Chess(m.after),
    b = new Chess(m.before)
  const theirPawns = structure(a, them)
  const turn = new Chess(m.after)
  if (!turn.setTurn(us)) return
  const captures = turn
    .moves({ verbose: true, square: m.to })
    .filter((t) => t.captured && !t.isEnPassant())
  const options = captures.flatMap((c) => {
    const target = c.to
    const attackers = a.attackers(target, us)
    const support = attackers.filter((s) => s !== m.to)
    if (b.attackers(target, us).length >= attackers.length) return []
    const victim = a.get(target)!.type
    const isolated = theirPawns.isolated.includes(target)
    const passed = theirPawns.passed.includes(target)
    const guards = a.attackers(target, them)
    const exposed = !new Chess(c.after)
      .moves({ verbose: true })
      .some((r) => r.captured && r.to === target)
    const kingSide = distance(king(a, them), target) === 1
    const forces = points[victim] > points[m.piece]
    const retreats = reply?.from === target
    const defended =
      reply &&
      !retreats &&
      !a.attackers(target, them).includes(reply.from) &&
      new Chess(reply.after).attackers(target, them).includes(reply.to)
    const payoff = next?.from === m.to && next.captured && next.to === target && !retreats
    const duty =
      'bnrq'.includes(victim) &&
      SQUARES.filter(
        (s) =>
          a.get(s)?.color === them &&
          a.get(s)?.type !== 'k' &&
          a.attackers(s, them).length === 1 &&
          a.attackers(s, them)[0] === target &&
          a.attackers(s, us).some((q) => q !== m.to),
      ).sort((x, y) => points[a.get(y)!.type] - points[a.get(x)!.type])[0]
    const chain =
      victim === 'p' &&
      center.find((s) => isPawn(a, s, them) && supports(a, s, them).includes(target))
    const pressure =
      support.length &&
      (kingSide || isolated || passed || chain || defended || payoff || guards.length <= 1)
    if (
      !duty &&
      !pressure &&
      !isolated &&
      !passed &&
      !forces &&
      !(exposed && (retreats || defended || payoff || victim !== 'p'))
    )
      return []
    if (m.piece === 'p' && victim === 'p' && !pressure) return []
    const targetName =
      (passed ? 'passed ' : isolated ? 'isolated ' : '') + names[victim] + ' on ' + target
    const title = duty
      ? 'Attack the defender of ' + duty
      : support.length
        ? 'Increase the pressure on ' + target
        : forces
          ? 'Attack the ' + names[victim] + ' on ' + target
          : 'Target the ' + targetName
    const ally = support[0]
    const notes = [
      ally
        ? `${m.san} brings the ${names[m.piece]} into the attack on the ${targetName}. The ${names[a.get(ally)!.type]} on ${ally} also attacks it.`
        : `${m.san} attacks the ${targetName}.`,
    ]
    if (duty) {
      const ally = a.attackers(duty, us).find((q) => q !== m.to)!
      notes.push(
        `That ${names[victim]} is the only defender of the ${names[a.get(duty)!.type]} on ${duty}, which the ${names[a.get(ally)!.type]} on ${ally} already attacks.`,
      )
    } else if (kingSide && victim === 'p')
      notes.push(`That pawn is part of the king’s cover on ${king(a, them)}.`)
    else if (chain)
      notes.push(
        `The pawn on ${target} supports ${chain}, so exchanging it would weaken the pawn chain.`,
      )
    else if (isolated) notes.push('There is no pawn on either neighboring file to defend it.')
    else if (passed)
      notes.push(
        `This is the pawn ${color(them)} wants to advance toward ${target[0]}${them === 'w' ? 8 : 1}.`,
      )
    else if (guards.length === 1 && !exposed)
      notes.push(`The ${names[a.get(guards[0])!.type]} on ${guards[0]} is its only defender.`)
    if (exposed && !payoff && !retreats && !defended)
      notes.push(`If nothing changes, ${c.san} would take it without an immediate recapture.`)
    let follow = ''
    if (payoff) follow = `After ${reply.san}, ${next.san} takes the ${names[victim]}.`
    else if (retreats) {
      follow = reply.captured
        ? next?.captured && next.to === reply.to
          ? `${reply.san} trades the ${names[victim]} for the ${names[reply.captured]} on ${reply.to}. ${next.san} takes back.`
          : `${reply.san} moves the ${names[victim]} away and takes the ${names[reply.captured]} on ${reply.to}.`
        : `${reply.san} moves the ${names[victim]} off ${target}.`
      if (duty && next?.captured && next.to === duty && next.before === reply.after) {
        const guards = new Chess(reply.after).attackers(duty, them)
        const cost = costlyRecapture(next)
        if (!guards.length)
          follow += ` With the defender gone, ${next.san} takes the ${names[next.captured]}.`
        else if (guards.includes(reply.to))
          follow += ` The ${names[victim]} still guards ${duty}. ${next.san} takes the ${names[next.captured]}.`
        else follow += ` ${next.san} takes the ${names[next.captured]} on ${duty}.`
        if (cost) follow += ' ' + cost.why
      }
    } else if (reply && new Chess(reply.after).attackers(m.to, them).includes(reply.to))
      follow = `${reply.san} attacks the ${names[m.piece]} on ${m.to} in return.`
    else if (defended) follow = `${reply.san} brings the ${names[reply.piece]} to its defense.`
    if (!follow && notes.length === 1 && !forces) return []
    return [
      {
        score: points[victim] + (kingSide ? 5 : 0) + (payoff ? 6 : 0) + (exposed ? 4 : 0),
        theme: duty ? 'defender' : 'pressure',
        title,
        why: notes.join(' '),
        follow,
      },
    ]
  })
  return options.sort((a, b) => b.score - a.score)[0]
}

export function structureChange([root, reply, next]: Move[]) {
  // A pawn recapture can change the file structure of the position.
  // Compare immediately before and after that capture, not a later trade.
  const take =
    reply?.piece === 'p' && reply.captured && reply.to === root.to && root.captured ? reply : root
  if (take.piece !== 'p' || !take.captured || take.promotion || take.isEnPassant()) return
  const recapture = take === root ? reply : next
  if (recapture?.captured && recapture.to === take.to) return
  const b = new Chess(take.before),
    a = new Chess(take.after)
  const side = take.color
  const before = structure(b, side),
    after = structure(a, side)
  const pair = after.doubled.filter((s) => s[0] === take.to[0])
  if (pair.length < 2 || before.doubled.some((s) => s[0] === take.to[0])) return
  const source = take.from[0]
  const opens = !pawns(a, side).some((s) => s[0] === source)
  const enemy = pawns(a, other(side)).find((s) => s[0] === source)
  const lead =
    take === root
      ? take.san + ' captures the ' + names[take.captured] + ' and'
      : `After ${root.san}, recapturing with ${take.san}`
  const detail = `${lead} leaves ${color(side)} with doubled pawns on ${joined(pair)}. They can’t defend one another.`
  const consequence = opens
    ? `The ${source}-file is now ${enemy ? 'half-open for ' + color(side) + ', with an opposing pawn on ' + enemy : 'open for both sides'}.`
    : ''
  return {
    theme: 'structure',
    title: `Doubled pawns on the ${take.to[0]}-file`,
    why: detail,
    follow: consequence,
  }
}
