import { Chess, SQUARES, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import {
  attacks,
  castle,
  center,
  describe,
  distance,
  file,
  isPawn,
  joined,
  king,
  other,
  pawns,
  points,
  rank,
  recaptures,
  supports,
  turnFor,
  type Insight,
} from './facts'
import { pressureIdea } from './pressure'
import { clearance } from './depth'

const square = (f: string, r: number) => (f + r) as Square
const direction = (m: Move) => (m.color === 'w' ? 1 : -1)
const sideName = (m: Move) => color(m.color)
const idea = (theme: string, title: string, why: string, follow?: string): Insight => ({
  theme,
  title,
  why,
  follow,
})
// Concrete threats require legal moves, not just an attack map.
const targets = (b: Chess, m: Move) => {
  const direct = SQUARES.filter((s) => b.get(s)?.color === b.turn() && attacks(b, m, s))
  if (!direct.length || b.inCheck()) return []
  const legal = turnFor(b, m.color)?.moves({ square: m.to, verbose: true }) ?? []
  return direct
    .filter((s) => legal.some((t) => t.to === s && t.captured))
    .sort((a, c) => points[b.get(c)!.type] - points[b.get(a)!.type])
}
const victims = (b: Chess, s: Square[]) => joined(s.map((t) => 'the ' + describe(b, t)))

// Link the advance to a square covered or cleared by the original piece.
function preparation([m, r, n, take, back]: Move[], b: Chess, a: Chess) {
  if (
    !n ||
    n.captured ||
    n.piece !== 'p' ||
    n.promotion ||
    r.to === m.to ||
    (r.captured && r.to === m.from)
  )
    return
  if (!attacks(a, m, n.to) || b.attackers(n.to, m.color).includes(m.from)) return
  const later = new Chess(n.after)
  if (!attacks(later, m, n.to)) return
  const hit = targets(later, n)
  const duo = center.find((s) => s !== n.to && s[1] === n.to[1] && isPawn(later, s, m.color))
  const pressure = hit.length
    ? ` attacks ${victims(later, hit)}`
    : duo && center.includes(n.to)
      ? ` builds a two-pawn center with the pawn on ${duo}`
      : ''
  if (!pressure && !center.includes(n.to)) return
  const text = `${m.san} supports ${n.to}. After ${r.san}, ${n.san}${pressure || ' occupies the center'}.`
  const retake =
    take?.to === n.to && take.captured && back?.from === m.to && back.to === n.to && back.captured
  const follow = retake
    ? `If ${color(r.color)} exchanges with ${take.san}, ${back.san} takes back on ${n.to}.`
    : undefined
  return idea('prepare', 'Prepare ' + n.san, text, follow)
}

function centerPlay(path: Move[], a: Chess) {
  const [m, r, n] = path
  const side = m.color,
    them = other(side),
    home = side === 'w' ? 1 : 8
  const hit = targets(a, m)
  const target = hit.find((s) => isPawn(a, s, them) && center.includes(s))
  const tip =
    target && center.find((s) => isPawn(a, s, them) && supports(a, s, them).includes(target))
  const anchor = center.find((s) => isPawn(a, s, side) && attacks(a, m, s))
  const duo = center.find(
    (s) => center.includes(m.to) && s !== m.to && s[1] === m.to[1] && isPawn(a, s, side),
  )
  const controls = SQUARES.filter((s) => attacks(a, m, s))
  const develops = rank(m.from) === home + direction(m) && 'de'.includes(m.from[0])
  const bishop = square(m.from[0] === 'd' ? 'c' : 'f', home)
  const opens =
    develops && a.get(bishop)?.type === 'b' && a.attackers(m.from, side).includes(bishop)
  const open = opens ? ` It also opens the diagonal for the bishop on ${bishop}.` : ''
  if (target) {
    const takes = turnFor(a, side)
      ?.moves({ verbose: true, square: m.to })
      .find((t) => t.to === target)
    const newFile =
      takes && !pawns(new Chess(takes.after), side).some((s) => file(s) === file(m.to))
    const breakIdea =
      takes &&
      newFile &&
      new Chess(takes.after)
        .moves({ verbose: true })
        .some((t) => t.to === takes.to && t.captured) &&
      !tip &&
      hit.length === 1 &&
      !'de'.includes(m.to[0])
        ? `${takes.san} would trade a flank pawn for a central pawn if ${color(them)} recaptures.`
        : ''

    const extra = hit.filter((t) => t !== target)
    const linked = pawns(a, them).find(
      (s) =>
        rank(s) === rank(target) && Math.abs(file(s) - file(target)) === 1 && !'de'.includes(s[0]),
    )
    const pushes = a
      .moves({ square: target, verbose: true })
      .find((t) => !t.captured && !t.promotion)
    const free = pushes && new Chess(pushes.after)
    const advance =
      free &&
      turnFor(free, side)
        ?.moves({ square: m.to, verbose: true })
        .find((s) => !s.captured && center.includes(s.to))
    const space =
      linked &&
      pushes &&
      advance &&
      center.includes(m.to) &&
      rank(m.from) !== home + direction(m) &&
      !tip
        ? `The pawns on ${linked} and ${target} stand side by side. If ${pushes.san}, ${color(side)} can play ${advance.san} to gain space. The pawn on ${linked} supports ${pushes.to}.`
        : ''
    const reason = tip
      ? `The pawn on ${target} supports ${tip}. Exchanging it would weaken the front of the chain.`
      : extra.length
        ? `It also attacks ${victims(a, extra)}.`
        : space ||
          breakIdea ||
          `The ${target[0]}-pawn controls ${joined(SQUARES.filter((s) => a.attackers(s, them).includes(target)))}.`
    const defends =
      r &&
      new Chess(r.after).attackers(target, them).includes(r.to) &&
      !a.attackers(target, them).includes(r.from) &&
      !r.captured
    const follow = defends
      ? `${r.san} reinforces ${target} with the ${names[r.piece]}.`
      : r?.to === m.to && r.captured && n?.captured && n.to === m.to
        ? `After ${r.san}, ${n.san} takes back on ${m.to}.`
        : undefined
    return idea(
      'break',
      tip ? 'Attack the base on ' + target : 'Challenge the pawn on ' + target,
      `${m.san} attacks ${target}. ${reason}${open}`,
      follow,
    )
  }
  if (duo && r?.to !== m.to) {
    const row = +m.to[1] + direction(m)
    return idea(
      'duo',
      'Build a two-pawn center',
      `${m.san} puts the pawns on d${m.to[1]} and e${m.to[1]} side by side. Together they control c${row}, d${row}, e${row} and f${row}.${open}`,
    )
  }
  if (anchor && !center.includes(m.to)) {
    const threat = a.attackers(anchor, them)[0]
    const front = center.find((s) => isPawn(a, s, side) && supports(a, s, side).includes(anchor))
    const detail = front ? ` That pawn in turn supports ${front}.` : ''
    const i = path.findIndex(
      (move, i) => i > 0 && [move.from, move.to].some((s) => s === m.to || s === anchor),
    )
    const takes =
      i > 0 &&
      path[i].captured &&
      path[i].to === anchor &&
      path[i + 1]?.from === m.to &&
      path[i + 1].to === anchor
    const exchange = takes
      ? `When ${color(them)} plays ${notation([path[i]])}, ${path[i + 1].san} restores the pawn chain.`
      : undefined
    return idea(
      'support',
      `Reinforce ${anchor}`,
      `${m.san} backs up the pawn on ${anchor}${threat ? ' against the ' + describe(a, threat) : ''}.${detail}${open}`,
      exchange,
    )
  }
  if (center.includes(m.to)) {
    const guards = supports(a, m.to, side)
    const approach = r && new Chess(r.after).attackers(m.to, them).includes(r.to)
    const saves =
      approach && n && n.to !== m.to && new Chess(n.after).attackers(m.to, side).includes(n.to)
    const partner =
      n &&
      n.piece === 'p' &&
      n.to !== m.to &&
      center.includes(n.to) &&
      n.to[1] === m.to[1] &&
      isPawn(new Chess(n.after), m.to, side)
    const attack = hit.length ? ` It attacks ${victims(a, hit)}.` : ''
    const swap = r?.to === m.to && r.captured === 'p' && n?.captured === 'p' && n.to === r.to
    const answer = swap
      ? `After ${r.san}, ${n.san} brings the ${names[n.piece]} to ${n.to} and restores material equality in the pawn trade.`
      : partner
        ? `After ${r.san}, ${n.san} builds a two-pawn center with ${m.to}.`
        : saves
          ? `${r.san} attacks the pawn on ${m.to}. ${n.san} defends it.`
          : undefined
    return idea(
      'center',
      guards.length ? 'Extend the pawn chain' : 'Claim space in the center',
      `${m.san} controls ${joined(controls)}.${attack}${guards.length ? ' The pawn on ' + guards[0] + ' supports the advance.' : ''}${open}`,
      answer,
    )
  }
}

function pawnPlay(path: Move[], a: Chess) {
  const [m, r, n] = path,
    side = m.color,
    enemy = other(side),
    home = side === 'w' ? 1 : 8
  const next = n?.from === m.to && n.piece === 'p' && r.to !== m.to ? n : undefined
  const nextBoard = next && new Chess(next.after)
  const victim =
    next && nextBoard && targets(nextBoard, next).find((t) => nextBoard.get(t)?.type !== 'p')
  if (next && victim && nextBoard) {
    const target = describe(nextBoard, victim)
    return idea(
      'chase',
      `Prepare to chase the ${target}`,
      `${m.san} puts the pawn one move away from attacking ${victim}. After ${r.san}, ${next.san} attacks the ${target}.`,
    )
  }
  if ('bg'.includes(m.from[0]) && rank(m.from) === home + direction(m)) {
    const bishop = path.slice(1, 7).find((step) => step.to === m.from)
    if (bishop?.piece === 'b' && bishop.color === side && rank(bishop.from) === home) {
      const line = new Chess(bishop.after)
      const controls = center.filter((s) => attacks(line, bishop, s))
      return idea(
        'fianchetto',
        `Make room for the bishop on ${m.from}`,
        `${m.san} frees ${m.from} for the bishop on ${bishop.from}. In this line ${notation([bishop])} ${controls.length ? 'covers ' + joined(controls) : 'places it on the long diagonal'}.`,
      )
    }
  }
  const hit = targets(a, m).filter((s) => a.get(s)?.type !== 'p')
  if (hit.length)
    return idea(
      'attack',
      `Attack the ${describe(a, hit[0])}`,
      `${m.san} attacks ${victims(a, targets(a, m))}.${r && hit.includes(r.from) ? ' ' + r.san + ' moves the ' + names[r.piece] + ' away.' : ''}`,
    )
  const c = centerPlay(path, a)
  if (c) return c
  const squares = SQUARES.filter((s) => attacks(a, m, s))
  const alongside = center.find(
    (s) => s[1] === m.to[1] && Math.abs(file(s) - file(m.to)) === 1 && isPawn(a, s, side),
  )
  if (alongside) {
    const advance = (alongside[0] + (rank(alongside) + direction(m))) as Square
    if (
      !a.get(advance) &&
      attacks(a, m, advance) &&
      turnFor(a, side)
        ?.moves({ square: alongside, verbose: true })
        .some((t) => t.to === advance)
    )
      return idea(
        'prepare',
        'Support the push to ' + advance,
        `${m.san} brings the pawn alongside ${alongside}. The ${alongside[0]}-pawn can advance to ${advance} with pawn support.`,
      )
  }
  const fianchetto =
    rank(m.from) === home + direction(m) &&
    'bg'.includes(m.from[0]) &&
    square(m.from[0] === 'g' ? 'f' : 'c', home)
  if (
    fianchetto &&
    a.get(fianchetto)?.color === side &&
    a.get(fianchetto)?.type === 'b' &&
    !a.get(m.from)
  )
    return idea(
      'fianchetto',
      'Make room on ' + m.from,
      `${m.san} makes ${m.from} available for the bishop on ${fianchetto} and controls ${joined(squares)}.`,
    )
  const stops = squares.flatMap((s) =>
    a
      .attackers(s, enemy)
      .filter((t) => 'nb'.includes(a.get(t)!.type))
      .map((t) => ({ s, t })),
  )[0]
  const central = squares.filter((s) => center.includes(s))
  const stop = path.findIndex((t, i) => i > 0 && (t.from === m.to || t.to === m.to))
  const later = path
    .slice(1, stop > 0 ? Math.min(stop, 9) : 9)
    .find(
      (step) =>
        step.color === side &&
        step.piece === 'p' &&
        squares.includes(step.to) &&
        !step.captured &&
        new Chess(step.after).attackers(step.to, side).includes(m.to),
    )
  const contest = stop > 0 && stop < 9 ? path[stop] : undefined
  if (
    contest?.from === m.to &&
    contest.captured === 'p' &&
    central.includes(contest.to) &&
    !'de'.includes(m.from[0])
  )
    return idea(
      'break',
      `Contest ${contest.to}`,
      `${m.san} controls ${contest.to} from the flank. When ${color(enemy)} occupies that square, ${notation([contest])} trades a flank pawn for a central pawn.`,
    )
  if (later && center.includes(later.to)) {
    const next = new Chess(later.after)
    const attack = targets(next, later)
    return idea(
      'prepare',
      'Prepare ' + later.san,
      `${m.san} supports ${later.to}. In this line ${notation([later])} ${attack.length ? 'attacks ' + victims(next, attack) : 'occupies the center'}.`,
      stops && stops.s !== later.to
        ? `The pawn on ${m.to} also covers ${stops.s}, so the ${describe(a, stops.t)} would come under pawn attack there.`
        : undefined,
    )
  }
  if (central.length && !later && rank(m.from) === home + direction(m)) {
    return idea(
      'center',
      'Control ' + joined(central),
      `${m.san} controls ${joined(central)}.${central.includes(side === 'w' ? 'e4' : 'e5') && isPawn(a, square('e', home + direction(m)), side) ? ' That gives the e-pawn support if it advances two squares.' : ''}`,
    )
  }
  if (stops || later) {
    const why = stops
      ? `${m.san} covers ${stops.s}, so the ${describe(a, stops.t)} would be under pawn attack there.`
      : `${m.san} prepares ${notation([later!])} by protecting the destination with a pawn.`
    return idea(
      'restrict',
      `Control ${stops?.s ?? later!.to}`,
      why,
      later && stops
        ? `The pawn on ${m.to} supports ${notation([later])} in this line.`
        : undefined,
    )
  }
  const route = path
    .slice(1, 9)
    .find((step) => step.color === side && step.piece === 'b' && clearance(m, step))
  if (route && a.get(route.from)?.type === 'b' && a.get(route.from)?.color === side)
    return idea(
      'clearance',
      `Free the bishop on ${route.from}`,
      `${m.san} opens the diagonal through ${m.from}. The bishop uses it to play ${notation([route])}.`,
    )
  if (central.length)
    return idea(
      'center',
      'Control ' + joined(central),
      `${m.san} controls ${joined(central)} without committing a central pawn.`,
    )
  const k = king(a, enemy)
  if (
    Math.abs(file(m.to) - file(k)) <= 1 &&
    distance(m.to, k) <= 4 &&
    distance(king(a, side), m.to) > 2
  ) {
    return idea(
      'attack',
      `Advance toward the king on ${k}`,
      `${m.san} gains space on the ${file(k) < 4 ? 'queenside' : 'kingside'} and controls ${joined(squares)} near ${color(enemy)}’s king.`,
    )
  }
  // Look for a pawn break against the bishop's blocker.
  const advance = path[2]
  if (
    advance?.from === m.to &&
    advance.piece === 'p' &&
    !advance.captured &&
    !advance.promotion &&
    path[1].before === m.after &&
    advance.before === path[1].after
  ) {
    const after = new Chess(advance.after)
    for (const s of a.findPiece({ type: 'b', color: side })) {
      if (!['2', '7'].includes(s[1]) || after.get(s)?.type !== 'b' || after.get(s)?.color !== side)
        continue
      const block = pawns(after, enemy).find(
        (t) =>
          distance(s, t) === 1 &&
          after.attackers(t, side).includes(s) &&
          attacks(after, advance, t),
      )
      if (!block || !isPawn(a, block, enemy) || !a.attackers(block, side).includes(s)) continue
      const take = turnFor(after, side)
        ?.moves({ square: advance.to, verbose: true })
        .find((t) => t.to === block && t.captured === 'p')
      if (take)
        return idea(
          'break',
          'Challenge the pawn on ' + block,
          `${m.san} prepares ${advance.san}. That puts pressure on the pawn on ${block}, which blocks the bishop on ${s}.`,
          `After ${path[1].san} ${advance.san}, the pawn can threaten ${take.san}. Even if the pawn on ${block} is removed, the bishop still needs a safe exit.`,
        )
    }
  }
  const protectedSquare = squares.find(
    (s) =>
      a.get(s)?.color === side &&
      'bnr'.includes(a.get(s)!.type) &&
      !supports(new Chess(m.before), s, side).length,
  )
  if (protectedSquare) {
    const old = a.attackers(protectedSquare, side).filter((s) => s !== m.to)
    const extra =
      old.length === 1 ? ` The ${describe(a, old[0])} can move without leaving it undefended.` : ''
    return idea(
      'support',
      'Give the ' + names[a.get(protectedSquare)!.type] + ' pawn support',
      `${m.san} gives the ${describe(a, protectedSquare)} pawn support.${extra}`,
    )
  }
  // Require a legal capture against the pawn break.
  const forward = square(m.to[0], rank(m.to) + direction(m))
  const locked = isPawn(a, forward, enemy)
  if (locked) {
    const routes = a.moves({ square: forward, verbose: true }).filter((t) => t.captured)
    return idea(
      'restrict',
      `Fix the pawn on ${forward}`,
      `${m.san} stops the pawn on ${forward} from advancing down the ${m.to[0]}-file. The two pawns now block each other.`,
      routes.length
        ? `${color(enemy)} can still change the structure with ${routes[0].san}.`
        : `To free that pawn, ${color(enemy)} would need a capture or help from another piece.`,
    )
  }
  for (const step of a.moves({ verbose: true })) {
    if (step.piece !== 'p' || step.captured || step.promotion || !squares.includes(step.to))
      continue
    const response = new Chess(step.after)
      .moves({ verbose: true, square: m.to })
      .find((t) => t.to === step.to && t.captured === 'p')
    if (!response) continue
    const back = recaptures(response)[0]
    return idea(
      'restrict',
      `Challenge the push to ${step.to}`,
      `${m.san} gives ${color(side)} a pawn capture against ${step.san}. If the pawn on ${step.from} advances there, ${response.san} removes it.`,
      back
        ? `${color(enemy)} could take back with ${back.san}, exchanging the two pawns.`
        : `${color(enemy)} has no immediate recapture on ${step.to}.`,
    )
  }
  return idea(
    'space',
    `Control ${joined(squares)}`,
    `The pawn on ${m.to} now covers ${joined(squares)}. An opposing piece landing there would be under pawn attack.`,
  )
}

function development(path: Move[], b: Chess, a: Chess) {
  const [m] = path
  const us = m.color,
    them = other(us),
    home = us === 'w' ? 1 : 8
  const develop =
    (m.piece === 'n' ? 'bg' : m.piece === 'b' ? 'cf' : '').includes(m.from[0]) &&
    rank(m.from) === home &&
    rank(m.to) !== home
  const post = path.slice(1, 9).find((t) => t.color === us && castle(t))
  const wing = post?.isQueensideCastle() ? 'queenside' : 'kingside'
  const clears =
    post &&
    rank(m.from) === home &&
    (wing === 'kingside' ? 'fg' : 'bcd').includes(m.from[0]) &&
    !a.get(m.from)
  const purpose = clears
    ? `${m.san} clears ${m.from} for ${wing} castling. In this line ${sideName(m)} castles with ${notation([post])}.`
    : undefined
  const hit = targets(a, m)
  const own = SQUARES.filter(
    (s) =>
      a.get(s)?.color === us &&
      a.get(s)?.type !== 'k' &&
      attacks(a, m, s) &&
      !b.attackers(s, us).includes(m.from),
  )
  const guard = own.find((s) => a.isAttacked(s, them))
  const central = center.filter((s) => attacks(a, m, s))
  const intro = develop ? `${m.san} develops the ${names[m.piece]} and` : m.san
  const royal = hit.find((t) => isPawn(a, t, them) && distance(t, king(a, them)) === 1)
  if (royal) {
    const guards = a.attackers(royal, them)
    const only = guards.length === 1 && guards[0] === king(a, them)
    return idea(
      'attack',
      `Pressure on ${royal}`,
      `${intro} attacks the pawn on ${royal}, next to the king on ${king(a, them)}.${only ? ' The king is its only defender.' : ''}`,
      purpose,
    )
  }
  if (guard) {
    const attacker = a.attackers(guard, them)[0]
    return idea(
      'defend',
      `Defend ${guard}`,
      `${intro} defends the ${describe(a, guard)} against the ${describe(a, attacker)}.`,
      purpose,
    )
  }
  if (clears && !develop)
    return idea(
      'castle',
      `Prepare ${wing} castling`,
      `${m.san} vacates ${m.from}, one of the squares the king and rook need clear. ${notation([post])} follows in this line.`,
    )
  if (m.piece === 'r') {
    const advance = rank(m.to) === (us === 'w' ? 7 : 2)
    if (advance && hit.length)
      return idea(
        'invasion',
        'Invade the ' + (us === 'w' ? 'seventh' : 'second') + ' rank',
        `${m.san} attacks ${victims(a, hit)} from behind the opposing pawn line.`,
      )
    const ownPawn = pawns(a, us).find((t) => file(t) === file(m.to))
    const opposing = pawns(a, them).find((t) => file(t) === file(m.to))
    if (!ownPawn) {
      const control = opposing ? 'half-open' : 'open'
      const goal = opposing && hit.includes(opposing) ? ` and attacks the pawn on ${opposing}` : ''
      const entry = path.slice(1, 8).find((t) => t.from === m.to || t.to === m.to)
      return idea(
        'file',
        `Use the ${control} ${m.to[0]}-file`,
        `${m.san} puts the rook on the ${control} ${m.to[0]}-file${goal}.`,
        entry?.from === m.to && file(entry.to) === file(m.to)
          ? `The rook uses that file to play ${notation([entry])}.`
          : undefined,
      )
    }
    if (attacks(a, m, ownPawn))
      return idea(
        'support',
        `Back up the ${ownPawn[0]}-pawn`,
        `${m.san} places the rook on the same file as the pawn on ${ownPawn} and defends it.`,
      )
  }
  if (
    m.piece === 'n' &&
    supports(a, m.to, us).length &&
    (rank(m.to) - home) * direction(m) >= 3 &&
    !pawns(a, them).some(
      (s) => Math.abs(file(s) - file(m.to)) === 1 && (rank(s) - rank(m.to)) * direction(m) > 0,
    )
  )
    return idea(
      'outpost',
      `An outpost on ${m.to}`,
      `The pawn on ${supports(a, m.to, us)[0]} protects the knight on ${m.to}. No enemy pawn on a neighboring file can chase it away.${hit.length ? ' It attacks ' + victims(a, hit) + '.' : ''}`,
    )
  if (hit.length) {
    const target = hit[0]
    const next = path
      .slice(1, 8)
      .find((t) => t.from === target || t.to === target || t.from === m.to || t.to === m.to)
    const defenders = a.attackers(target, them)
    let follow = purpose
    if (!follow && next?.from === m.to && next.to === target && next.captured)
      follow = `In this line the ${names[m.piece]} follows through with ${notation([next])}.`
    else if (!follow && next?.from === target && next.color === them)
      follow = `In this line the ${names[next.piece]} moves away with ${notation([next])}.`
    else if (!follow && defenders.length === 1)
      follow = `The ${describe(a, defenders[0])} is the only piece covering ${target}.`
    return idea('attack', `Attack ${hit[0]}`, `${intro} attacks ${victims(a, hit)}.`, follow)
  }
  if (develop && 'bg'.includes(m.to[0]) && m.piece === 'b' && rank(m.to) === home + direction(m)) {
    const first = square(m.to[0] === 'b' ? 'c' : 'f', home + direction(m) * 2)
    const blocker = a.get(first)
    return idea(
      'fianchetto',
      'Develop on the long diagonal',
      `${m.san} places the bishop on the long diagonal.${blocker?.color === us ? ' The ' + describe(a, first) + ' currently blocks its path.' : central.length ? ' It covers ' + joined(central) + '.' : ''}`,
      purpose,
    )
  }
  // Prefer the piece's role in the line over its attack mask.
  for (const later of path.slice(1, 8)) {
    if (later.from === m.to || later.to === m.to) break
    if (later.color !== us || later.piece !== 'p' || !central.includes(later.to)) continue
    const afterPush = new Chess(later.after)
    if (!attacks(afterPush, m, later.to) || b.attackers(later.to, us).includes(m.from)) continue
    return idea(
      'support',
      'Support the pawn on ' + later.to,
      `${m.san} covers ${later.to}. In this line, ${notation([later])} puts a pawn there with the ${names[m.piece]} on ${m.to} protecting it.`,
      purpose,
    )
  }
  if (develop && central.length)
    return idea(
      'develop',
      'Develop the ' + names[m.piece],
      `${intro} covers ${joined(central)}.${own.some((s) => central.includes(s)) ? ' That supports the ' + describe(a, own.find((s) => central.includes(s))!) + '.' : ''}`,
      purpose,
    )
  if (purpose) return idea('castle', `Prepare ${wing} castling`, purpose)
  // Stop at the first move or capture of the tracked piece.
  const onward = path.slice(1, 7).find((t) => t.from === m.to || t.to === m.to)
  if (onward?.from === m.to && onward.to !== m.from && m.piece !== 'k') {
    const end = new Chess(onward.after)
    const attack = targets(end, onward)
    const support = center.filter((s) => isPawn(end, s, us) && attacks(end, onward, s))
    const control = center.filter((s) => attacks(end, onward, s))
    const action = onward.captured
      ? 'takes the ' + names[onward.captured] + ' on ' + onward.to
      : attack.length
        ? 'attacks ' + victims(end, attack)
        : support.length
          ? 'supports ' + victims(end, support)
          : control.length
            ? 'covers ' + joined(control)
            : ''
    if (action)
      return idea(
        'route',
        `Reroute the ${names[m.piece]} via ${m.to}`,
        `${m.san} brings the ${names[m.piece]} from ${m.from} to ${m.to}. In this line it continues with ${notation([onward])} and ${action}.`,
      )
  }
  if (
    central.length &&
    onward?.from === m.to &&
    onward.color === us &&
    central.includes(onward.to) &&
    onward.to !== m.from
  ) {
    return idea(
      'route',
      'Reach ' + onward.to + ' via ' + m.to,
      `${m.san} brings the ${names[m.piece]} within reach of ${onward.to}. After ${notation(path.slice(1, path.indexOf(onward)), 6)}, it occupies that square with ${notation([onward])}.`,
    )
  }
  if (central.length)
    return idea(
      'develop',
      'Control ' + joined(central),
      `${intro} covers ${joined(central)}.${own.some((s) => central.includes(s)) ? ' That supports the ' + describe(a, own.find((s) => central.includes(s))!) + '.' : ''}`,
      purpose,
    )
  const controls = SQUARES.filter(
    (s) => !a.get(s) && attacks(a, m, s) && !b.attackers(s, us).includes(m.from),
  )
    .sort((s, t) => distance(s, king(a, them)) - distance(t, king(a, them)))
    .slice(0, 2)
  const text = own.length
    ? `${m.san} adds protection to ${victims(a, own.slice(0, 2))}.`
    : controls.length
      ? `From ${m.to}, the ${names[m.piece]} now covers ${joined(controls)}.`
      : `${m.san} moves the ${names[m.piece]} from ${m.from} to ${m.to}.`
  return idea(
    'coordination',
    `${names[m.piece][0].toUpperCase() + names[m.piece].slice(1)} activity on ${m.to}`,
    text,
  )
}

export function quietIdea(path: Move[], b: Chess, a: Chess): Insight {
  const [m] = path,
    enemy = other(m.color)
  const pressure = pressureIdea(path)
  if (pressure?.theme === 'defender') return pressure
  if (m.piece !== 'k' && m.piece !== 'p') {
    const threats = b.attackers(m.from, enemy)
    if (threats.length && !a.isAttacked(m.to, enemy)) {
      const take = turnFor(b, enemy)
        ?.moves({ verbose: true })
        .find(
          (t) =>
            t.to === m.from &&
            t.captured &&
            (points[t.piece] < points[m.piece] || !b.isAttacked(m.from, m.color)),
        )
      if (take) {
        const hit = targets(a, m)
        const def = center.find((s) => isPawn(a, s, m.color) && attacks(a, m, s))
        const extra = hit.length
          ? ' It also attacks ' + victims(a, hit) + '.'
          : def
            ? ' From there it supports the pawn on ' + def + '.'
            : ''
        return idea(
          'escape',
          `Save the ${names[m.piece]}`,
          `The ${describe(b, take.from)} attacks the ${names[m.piece]} on ${m.from}. ${m.san} moves it out of danger.${extra}`,
          pressure?.follow,
        )
      }
    }
  }
  if (pressure && m.piece !== 'p') return pressure
  const prep = preparation(path, b, a)
  if (prep) return prep
  if (m.piece === 'p') {
    if (pressure && !targets(a, m).some((s) => center.includes(s) && isPawn(a, s, enemy)))
      return pressure
    return pawnPlay(path, a)
  }
  return development(path, b, a)
}
