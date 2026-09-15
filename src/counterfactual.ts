import { convergence, retryReply, blockade, castleTiming, isolatedTarget } from './branches'
import { exchangeRun } from './exchanges'
import { pawnOutcome } from './kpk'
import { Chess, SQUARES, type Move } from 'chess.js'
import { color, type Line, notation } from './game'
import {
  capturedSquare,
  gain,
  castle,
  center,
  distance,
  describe,
  file,
  king,
  other,
  recaptures,
  structure,
  supports,
  pawns,
} from './facts'
import { names } from './ideas'

export const factors = [
  'Material',
  'Piece placement',
  'Activity & bishop pair',
  'Pawn structure',
  'Passed pawns',
  'King safety',
  'NNUE adjustment',
]
const sign = (m: Move) => (m.color === 'w' ? 1 : -1)
const cp = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 100).toFixed(2)

// Replay the exact origin and destination in both branches. A disappearing
// capture is not the same as a capture that is now met by a recapture.
function resource(loose: Move, otherMove: Move, reply?: Move) {
  if (
    !reply ||
    reply.before !== loose.after ||
    (!reply.captured && !/[+#]$/.test(reply.san) && !reply.promotion)
  )
    return
  const alternative = new Chess(otherMove.after)
  const same = alternative.moves({ verbose: true }).find((r) => r.lan === reply.lan)
  const intro = `After ${notation([loose])}, ${color(reply.color)} can play ${notation([reply])}.`
  if (same && reply.san.endsWith('#') && !same.san.endsWith('#')) {
    const moves = new Chess(same.after).moves({ verbose: true })
    const answer = moves.find((m) => m.captured && m.to === same.to) ?? moves[0]
    if (answer?.captured && answer.to === same.to && !same.san.endsWith('+'))
      return `${intro} With ${otherMove.san}, ${same.san} no longer gives check and ${answer.san} takes the ${names[same.promotion ?? same.piece]}.`
    if (answer && same.san.endsWith('+'))
      return `${intro} With ${otherMove.san}, ${same.san} is only check because ${answer.san} is legal.`
  }
  if (same && reply.captured && same.captured === reply.captured && !recaptures(reply).length) {
    const defense = recaptures(same)[0]
    if (defense)
      return `${intro} ${otherMove.san} makes ${defense.san} possible against ${same.san}. That recapture is missing after ${loose.san}.`
  }
  if (same && /[+#]$/.test(reply.san) && !/[+#]$/.test(same.san))
    return `${intro} With ${otherMove.san}, the same move (${same.san}) no longer gives check.`
  if (!same && otherMove.captured && otherMove.to === reply.from)
    return `${intro} ${otherMove.san} removes the ${names[reply.piece]} on ${reply.from} before it can do that.`
  if (!same && otherMove.san.endsWith('+'))
    return `${intro} ${notation([otherMove])} gives check and rules out that reply.`
  if (!same && reply.promotion && otherMove.to === reply.to)
    return `${intro} ${otherMove.san} occupies the promotion square.`
  if (
    reply.captured &&
    !reply.isEnPassant() &&
    !recaptures(reply).length &&
    otherMove.from === reply.to &&
    !alternative.get(reply.to)
  )
    return `${intro} ${otherMove.san} moves the ${names[reply.captured]} off ${reply.to} before that capture.`
  if (
    reply.captured &&
    !reply.isEnPassant() &&
    loose.to === reply.to &&
    !recaptures(reply).length &&
    !alternative.get(reply.to) &&
    reply.captured !== 'p'
  )
    return `${loose.san} puts the ${names[reply.captured]} on ${reply.to}, where ${reply.san} leaves no immediate recapture. ${otherMove.san} keeps it off that square.`
}

// Trace a pawn running to promotion against a move that removes or
// blockades it. Also test whether a future check or capture is actually
// possible on the other board after replaying the preceding moves.
function consequence(path: Move[], defense: Move) {
  const [first, reply] = path
  if (!reply) return
  if (defense.captured === 'p' && reply.piece === 'p' && reply.from === capturedSquare(defense)) {
    let at = reply.from
    for (const m of path.slice(1, 8)) {
      if (m.captured && capturedSquare(m) === at) break
      if (m.color === reply.color && m.from === at && m.piece === 'p') {
        at = m.to
        if (m.promotion)
          return `${defense.san} removes the pawn on ${reply.from}. With ${first.san} it survives and promotes in this line after ${notation(path.slice(0, path.indexOf(m) + 1), 9)}.`
      }
    }
  }
  const alt = new Chess(defense.after)
  const prefix: Move[] = []
  for (const m of path.slice(1, 6)) {
    if (alt.isGameOver()) break
    let actual: Move
    try {
      actual = alt.move(m.lan)
    } catch {
      break
    }
    if (actual.captured !== m.captured || actual.piece !== m.piece) break
    if (prefix.length && m.color !== first.color) {
      if (m.captured && !recaptures(m).length) {
        const answer = recaptures(actual)[0]
        if (answer)
          return `In the ${first.san} line, ${notation([m])} leaves no immediate recapture. Play the same sequence after ${defense.san} and ${notation([actual])} can be answered by ${answer.san}.`
      }
      if (m.san.endsWith('#') && !actual.san.endsWith('#'))
        return `After ${first.san}, the sequence ${notation([...prefix, m])} ends in mate. Starting with ${defense.san}, the same sequence ends with ${actual.san} and the king survives.`
    }
    if (actual.san !== m.san) break
    prefix.push(actual)
  }
}

// A quiet reply can become tactically impossible without becoming illegal.
// Test the resulting positions, including pins and en passant, in both lines.
function quietReply(weak: Move, better: Move, reply?: Move) {
  if (
    !reply ||
    reply.before !== weak.after ||
    reply.captured ||
    reply.promotion ||
    reply.piece === 'k' ||
    /[+#]$/.test(reply.san)
  )
    return
  const branch = new Chess(better.after)
  const same = branch.moves({ verbose: true }).find((t) => t.lan === reply.lan)
  const start = `After ${weak.san}, ${color(reply.color)} can play ${reply.san}.`
  if (!same) {
    if (better.captured && better.to === reply.from)
      return `${start} ${better.san} takes the ${names[reply.piece]} on ${reply.from} before it can move.`
    if (better.san.endsWith('+'))
      return `${start} ${better.san} gives check, so ${reply.san} is no longer a legal reply.`
    if (reply.piece === 'p' && better.to === reply.to)
      return `${start} ${better.san} blocks that pawn on ${reply.from}.`
    return
  }
  if (same.captured || same.piece !== reply.piece || recaptures(reply).length) return
  const take = recaptures(same).find((t) => !recaptures(t).length && !new Chess(t.after).isDraw())
  if (!take) return
  return `${start} After ${better.san}, the same idea runs into ${notation([same, take])}. The ${names[reply.piece]} on ${reply.to} can be taken without an immediate recapture.`
}

// Report the balance at the end of a concrete exchange, never as a
// prediction of the game's outcome. Ignore an unfinished swap or a check.
function exchange(path: Move[]) {
  const from = path[0].captured ? 0 : 1
  if (path[0].promotion) return
  const run = exchangeRun(path.slice(from))
  if (run.length < 2 || run.length > 6 || run.some((t) => t.promotion)) return
  const last = run.at(-1)!
  const next = path[from + run.length]
  if (
    next?.captured ||
    next?.promotion ||
    last.san.match(/[+#]$/) ||
    recaptures(last).length ||
    new Chess(last.after).isGameOver()
  )
    return
  const change = run.reduce((n, t) => n + (t.color === path[0].color ? gain(t) : -gain(t)), 0)
  const side = change > 0 ? path[0].color : other(path[0].color)
  const balance =
    change === 0
      ? 'the material balance is unchanged'
      : color(side) +
        (Math.abs(change) === 2 && run.length === 2 && run.some((t) => t.captured === 'r')
          ? ' wins the exchange'
          : ' gains ' +
            (Math.abs(change) === 1
              ? 'a pawn’s worth of material'
              : 'about ' + Math.abs(change) + ' points of material'))
  return { change, text: `After ${notation(path.slice(0, from + run.length), 7)}, ${balance}.` }
}
function trades(good: Move[], bad: Move[]) {
  const a = exchange(good),
    b = exchange(bad)
  if (a && b && a.change > b.change) return a.text + ' ' + b.text
  if (b && b.change < 0 && !good[0].captured && !good[1]?.captured && good.length > 1)
    return (
      b.text +
      ' In the ' +
      good[0].san +
      ' line, ' +
      good[1].san +
      ' leaves the material on the board for now.'
    )
}

// A feature is only an explanation when we can point to a board fact.
// Java scores are White-relative. Describe the concrete change for the mover.
function observation(m: Move, i: number, v: number) {
  const a = new Chess(m.after),
    b = new Chess(m.before),
    us = m.color,
    them = other(us)
  const who = color(us),
    piece = names[m.promotion ?? m.piece]
  if (i === 4) {
    const now = structure(a, us).passed,
      old = structure(b, us).passed
    if (m.piece === 'p' && now.includes(m.to) && v > 0)
      return old.includes(m.from)
        ? `${m.san} advances the passed pawn to ${m.to}. No enemy pawn is ahead on its file or either adjacent file.`
        : `${m.san} leaves a passed pawn on ${m.to}. Only pieces can blockade it from the front.`
    const enemy = structure(b, them).passed.find((s) => s === m.to)
    if (enemy && m.captured === 'p' && v > 0)
      return `${m.san} eliminates the passed pawn on ${enemy}.`
    for (const s of structure(a, them).passed) {
      if (m.to[0] === s[0] && Number(m.to[1]) - Number(s[1]) === (us === 'w' ? -1 : 1) && v > 0)
        return `The ${piece} on ${m.to} blocks the passed pawn on ${s}.`
    }
  }
  if (i === 5) {
    if (castle(m) && v > 0)
      return `${m.san} moves the king off the e-file and brings the rook into play.`
    const pressure = (x: Chess, side: typeof us) => {
      const k = king(x, side)
      return SQUARES.filter(
        (s) =>
          distance(k, s) <= 1 &&
          x.attackers(s, other(side)).some((t) => 'nbrq'.includes(x.get(t)!.type)),
      )
    }
    for (const side of [them, us]) {
      const before = pressure(b, side),
        after = pressure(a, side)
      const more = side === them ? v > 0 : v < 0
      const changed = more
        ? after.filter((s) => !before.includes(s))
        : before.filter((s) => !after.includes(s))
      if (
        king(a, side) === king(b, side) &&
        changed.length &&
        (more ? after.length > before.length : after.length < before.length)
      ) {
        const board = more ? a : b
        const attacker = other(side)
        const region = king(a, side)
        const at =
          changed.find((s) => s === region) ??
          changed.find((s) => board.get(s)?.color === side) ??
          changed[0]
        const sources = board
          .attackers(at, attacker)
          .filter((t) => 'nbrq'.includes(board.get(t)!.type))
        const source = sources.includes(m.to) ? m.to : sources[0]
        const target =
          at === region
            ? 'the king on ' + region
            : board.get(at)?.color === side
              ? 'the ' + describe(board, at) + ' beside the king on ' + region
              : at + ' beside the king on ' + region
        const piece = describe(board, source)
        if (more) {
          const who =
            source === m.to
              ? 'moves the ' + names[board.get(source)!.type] + ' to ' + source
              : 'opens a line for the ' + piece
          return m.san + ' ' + who + ', bringing ' + target + ' under attack.'
        }
        if (m.captured && capturedSquare(m) === source)
          return m.san + ' removes the ' + piece + ' that was attacking ' + target + '.'
        if (m.from === source)
          return (
            m.san +
            ' moves the ' +
            names[m.piece] +
            ' away from ' +
            source +
            ', giving up its attack on ' +
            target +
            '.'
          )
        return m.san + ' cuts off the ' + piece + ' from ' + target + '.'
      }
    }
    if (
      m.piece === 'p' &&
      distance(m.from, king(b, us)) === 1 &&
      distance(m.to, king(a, us)) > 1 &&
      v < 0
    )
      return `${m.san} moves a pawn away from the king on ${king(a, us)}, thinning its cover on the ${m.from[0]}-file.`
  }
  if (i === 3) {
    const old = structure(b, us),
      now = structure(a, us)
    for (const kind of ['doubled', 'isolated'] as const) {
      if (v < 0 && now[kind].length > old[kind].length) {
        const s = now[kind].find((s) => !old[kind].includes(s))!
        return kind === 'doubled'
          ? `${m.san} leaves two or more ${who.toLowerCase()} pawns on the ${s[0]}-file.`
          : `${m.san} leaves the pawn on ${s} isolated. No friendly pawn on an adjacent file can support it.`
      }
    }
    const backed = pawns(a, us).find(
      (s) =>
        supports(a, s, us).includes(m.to) &&
        !supports(b, s, us).length &&
        b.get(s)?.type === 'p' &&
        b.get(s)?.color === us,
    )
    if (v > 0 && backed)
      return `The pawn on ${m.to} now supports ${backed}, which had no pawn protection.`
  }
  if (i === 1) {
    if (
      v > 0 &&
      'nb'.includes(m.piece) &&
      m.from[1] === (us === 'w' ? '1' : '8') &&
      m.from[1] !== m.to[1]
    )
      return `${m.san} develops the ${piece} from the back rank.`
    const dist = (s: Move['from']) => Math.min(...center.map((t) => distance(t, s)))
    if (
      v > 0 &&
      m.piece === 'k' &&
      !castle(m) &&
      dist(m.to) < dist(m.from) &&
      a
        .board()
        .flat()
        .filter((t) => t && 'nbrq'.includes(t.type)).length <= 4
    )
      return `${m.san} brings the king closer to the center, where it can reach either wing more quickly.`
    if (m.piece === 'n' && dist(m.to) < dist(m.from) && v > 0)
      return `${m.san} brings the knight closer to the center.`
    if (m.piece === 'p' && center.includes(m.to) && v > 0)
      return `${m.san} puts a pawn in the center on ${m.to}.`
  }
  if (i === 2) {
    if (
      m.piece === 'r' &&
      file(m.from) !== file(m.to) &&
      !pawns(a, us).some((s) => file(s) === file(m.to)) &&
      v > 0
    )
      return `${m.san} puts the rook on the ${pawns(a, them).some((s) => file(s) === file(m.to)) ? 'half-open' : 'open'} ${m.to[0]}-file.`
    if (
      m.captured === 'b' &&
      v > 0 &&
      b
        .board()
        .flat()
        .filter((t) => t?.type === 'b' && t.color === them).length === 2
    )
      return `${m.san} takes away ${color(them)}’s bishop pair.`
    if (v > 0) {
      for (const s of SQUARES) {
        const p = a.get(s)
        if (
          p?.color !== us ||
          !'brq'.includes(p.type) ||
          b.get(s)?.type !== p.type ||
          b.get(s)?.color !== us
        )
          continue
        const reach = (board: Chess) =>
          SQUARES.filter(
            (t) =>
              board.get(t)?.color !== us &&
              board.attackers(t, us).includes(s) &&
              !supports(board, t, them).length,
          )
        const old = reach(b),
          now = reach(a)
        if (now.length >= old.length + 3)
          return `${m.san} opens a line for the ${names[p.type]} on ${s}. It now reaches ${now.length} squares free of friendly pieces and enemy pawn attacks, up from ${old.length}.`
      }
    }
  }
}

export function evidence(m: Move, before?: number[], after?: number[], reply?: number[]) {
  if (!before || !after) return
  const candidates = after
    .map((t, i) => ({ i, v: (t - before[i]) * sign(m) }))
    .filter(({ i, v }) => i > 0 && i < 6 && Math.abs(v) >= 12)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
  for (const { i, v } of candidates) {
    const fact = observation(m, i, v)
    if (!fact) continue
    const later = reply ? (reply[i] - before[i]) * sign(m) : undefined
    return {
      fact,
      factor: factors[i],
      change: cp(v),
      later: later === undefined ? undefined : cp(later),
    }
  }
}
export function comparison(root: Move, ranked: Line[], after?: Line, choice?: string) {
  if (
    pawnOutcome(root.before) ||
    !ranked.length ||
    ranked.some((l) => l.pv[0].before !== root.before) ||
    (after && after.pv[0].before !== root.after)
  )
    return
  const alternatives = ranked.filter((l) => l.pv[0].lan !== root.lan)
  const alt = alternatives.find((l) => l.pv[0].lan === choice) ?? alternatives[0]
  const played = ranked.find((l) => l.pv[0].lan === root.lan)
  const score = played ?? after
  if (!alt || !score || alt.engine !== score.engine) return
  const sequence = played?.pv ?? [root, ...after!.pv]
  const [otherMove, reply] = alt.pv
  const sameDepth = played && played.depth === alt.depth
  const delta =
    sameDepth && played.type === 'cp' && alt.type === 'cp'
      ? (played.amount - alt.amount) * sign(root)
      : undefined
  const first = played && ranked.indexOf(played) < ranked.indexOf(alt)
  const punish = first
    ? (consequence(alt.pv, root) ?? resource(otherMove, root, reply))
    : (consequence(sequence, otherMove) ?? resource(root, otherMove, sequence[1]))
  const main = evidence(
    root,
    ranked[0].beforeTerms,
    played?.terms ?? after?.beforeTerms,
    played ? played.replyTerms : after?.terms,
  )
  const second = evidence(otherMove, alt.beforeTerms, alt.terms, alt.replyTerms)
  const transpose = convergence(sequence, alt.pv)
  let explanation = transpose ?? punish
  if (!explanation && (sequence.at(-1)?.san.endsWith('#') || alt.pv.at(-1)?.san.endsWith('#'))) {
    const line = sequence.at(-1)?.san.endsWith('#') ? sequence : alt.pv
    explanation = `The line starting with ${line[0].san} ends in ${notation([line.at(-1)!])}, checkmate for ${color(line.at(-1)!.color)}.`
  }
  if (!explanation && (delta === undefined || Math.abs(delta) >= 20)) {
    const [strong, weak] = first ? [sequence, alt.pv] : [alt.pv, sequence]
    explanation =
      blockade(strong, weak) ??
      retryReply(strong, weak) ??
      trades(strong, weak) ??
      quietReply(weak[0], strong[0], weak[1]) ??
      castleTiming(strong, weak) ??
      isolatedTarget(strong, weak)
  }
  if (!explanation && main && !(delta !== undefined && delta < -50 && main.change.startsWith('+')))
    explanation = main.fact
  if (!explanation && second) explanation = second.fact
  return {
    alternatives,
    alt,
    score,
    sequence,
    delta,
    explanation,
    main: transpose ? undefined : main,
    second: transpose ? undefined : second,
    sameDepth,
  }
}
