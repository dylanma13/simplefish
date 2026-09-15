import { Chess, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import { diagram } from './openings'
import { describe, king, points, recaptures, castle, structure } from './facts'

// A principal variation is one possible continuation. Compare like-for-like
// histories and avoid treating repeated diagrams or clock claims as equal.
export function convergence(a: Move[], b: Move[]) {
  if (!a.length || !b.length || a[0].before !== b[0].before || a[0].lan === b[0].lan) return
  const left = new Set([diagram(a[0].before)]),
    right = new Set(left)
  for (let i = 0; i < Math.min(a.length, b.length, 8); i++) {
    if (i && (a[i].before !== a[i - 1].after || b[i].before !== b[i - 1].after)) return
    const x = diagram(a[i].after),
      y = diagram(b[i].after)
    if (left.has(x) || right.has(y)) return
    if (x === y) {
      if (Math.max(Number(a[i].after.split(' ')[4]), Number(b[i].after.split(' ')[4])) >= 80) return
      const n = i + 1
      return `These move orders transpose. After ${notation(a, n)} or ${notation(b, n)}, the pieces, castling rights and side to move are the same.`
    }
    left.add(x)
    right.add(y)
  }
}

// Play the inferior line's actual reply after the stronger first move.
// Look for a concrete new refutation on the resulting board. Never attach
// the score of the best defense to this hypothetical continuation.
export function retryReply(strong: Move[], weak: Move[]) {
  const [better, defense] = strong,
    [w, reply] = weak
  if (
    !defense ||
    !reply ||
    better.before !== w.before ||
    defense.before !== better.after ||
    reply.before !== w.after ||
    better.lan === w.lan ||
    defense.lan === reply.lan ||
    weak.at(-1)?.san.endsWith('#') ||
    strong.at(-1)?.san.endsWith('#') ||
    reply.promotion ||
    reply.isEnPassant()
  )
    return
  const alt = new Chess(better.after)
  const same = alt
    .moves({ verbose: true })
    .find((m) => m.lan === reply.lan && m.captured === reply.captured)
  if (!same) return
  const board = new Chess(same.after)
  const actual = new Chess(reply.after)
  const options = board.moves({ verbose: true })
  const mate = options.find((m) => m.san.endsWith('#'))
  const lead = `After ${w.san}, ${color(reply.color)} can play ${reply.san}.`
  if (mate && !actual.moves().some((m) => m.endsWith('#'))) {
    return `${lead} Trying the same reply after ${better.san} allows ${mate.san}, checkmate. The line instead starts ${notation([better, defense])}.`
  }
  // A material example needs a real alternative, no immediate check or
  // countercapture and a new attack by the piece that just moved.
  if (
    reply.captured ||
    better.captured ||
    w.captured ||
    better.promotion ||
    w.promotion ||
    actual.inCheck() ||
    board.inCheck()
  )
    return
  const takes = options.filter(
    (t) => t.from === better.to && t.captured && points[t.captured] >= 3 && !t.promotion,
  )
  for (const take of takes) {
    if (recaptures(take).length || new Chess(take.after).isDraw()) continue
    const victim = actual.get(take.to)
    if (victim?.type !== take.captured || victim?.color !== reply.color) continue
    if (
      actual
        .moves({ verbose: true })
        .some((m) => m.to === take.to && m.captured && !recaptures(m).length)
    )
      continue
    const target = describe(board, take.to)
    return `${lead} After ${better.san}, the same reply would allow ${take.san}, taking the ${target} without an immediate recapture. That is one reason to consider ${defense.san} instead.`
  }
}

// Connect a passed pawn's push with an actual king blockade in the
// other line. The king has to occupy the promotion square on that line.
export function blockade(strong: Move[], weak: Move[]) {
  const [better, push, block] = strong,
    [w, r] = weak
  if (
    !block ||
    !r ||
    better.before !== w.before ||
    better.lan === w.lan ||
    push.lan !== r.lan ||
    push.before !== better.after ||
    block.before !== push.after ||
    r.before !== w.after ||
    r.piece !== 'p' ||
    r.captured ||
    better.piece !== 'k' ||
    block.piece !== 'k' ||
    block.to !== r.to[0] + (r.color === 'w' ? '8' : '1') ||
    r.to[1] !== (r.color === 'w' ? '7' : '2')
  )
    return
  const b = new Chess(r.after)
  if (b.moves({ verbose: true }).some((m) => m.piece === 'k' && m.to === block.to)) return
  return `${w.san} lets the pawn reach ${r.to} with only one step left. The king on ${king(b, w.color)} cannot get to ${block.to} in one move. With ${notation([better, push, block])}, the king gets in front of the pawn and blocks promotion.`
}

export function missedPiece(root: Move, replies: Move[], strong: Move[]) {
  const [take, r] = strong
  if (
    !take?.captured ||
    !r ||
    take.lan === root.lan ||
    take.before !== root.before ||
    !replies[0] ||
    replies[0].before !== root.after ||
    take.isEnPassant() ||
    take.promotion ||
    r.captured ||
    r.promotion ||
    take.san.endsWith('#') ||
    replies.at(-1)?.san.endsWith('#') ||
    points[take.captured] < 3 ||
    recaptures(take).length ||
    (root.captured && points[root.captured] >= points[take.captured]) ||
    replies.slice(0, 3).some((m) => m.color === root.color && m.captured && points[m.captured] >= 3)
  )
    return
  return `${take.san} takes the ${names[take.captured]} on ${take.to} immediately. ${color(r.color)} has no legal recapture there. After ${root.san}, ${color(r.color)} can instead play ${replies[0].san}.`
}

// A fork explanation should account for the square the attacker lands on.
// Replay that exact incursion after the alternative, including its check
// status. A pinned defender on the attack map is not a legal recapture.
export function guardFork(root: Move, fork: Move, better: Move) {
  if (
    !fork ||
    fork.before !== root.after ||
    better.before !== root.before ||
    root.lan === better.lan ||
    fork.captured ||
    fork.promotion ||
    fork.san.endsWith('#') ||
    !'nbrq'.includes(fork.piece) ||
    recaptures(fork).length
  )
    return
  const other = new Chess(better.after)
  const same = other.moves({ verbose: true }).find((m) => m.lan === fork.lan && !m.captured)
  if (!same) return
  const retakes = recaptures(same).filter(
    (m) =>
      !m.promotion &&
      (m.piece === 'k' || points[m.piece] <= points[fork.piece] || !recaptures(m).length),
  )
  const guard = retakes.find((m) => m.from === root.from || m.from === better.to) ?? retakes[0]
  if (!guard) return
  const who = names[guard.piece]
  const capture = `After ${better.san}, ${same.san} can be answered by ${guard.san}.`
  if (guard.from === root.from && better.from !== root.from && guard.piece === root.piece) {
    return `${root.san} takes the ${who} away from ${root.from}, where it guarded ${fork.to}. ${capture}`
  }
  if (
    'brq'.includes(guard.piece) &&
    guard.from !== better.to &&
    root.to !== fork.to &&
    new Chess(fork.after).get(guard.from)?.type === guard.piece
  ) {
    const cleared = new Chess(fork.after)
    cleared.remove(root.to)
    if (
      cleared
        .moves({ verbose: true })
        .some((m) => m.from === guard.from && m.to === fork.to && m.captured === fork.piece)
    ) {
      return (
        root.san +
        ' blocks the ' +
        who +
        ' on ' +
        guard.from +
        ' from taking on ' +
        fork.to +
        '. ' +
        capture
      )
    }
  }
  if (guard.from === better.to && guard.piece === better.piece)
    return `${better.san} covers the fork square on ${fork.to}. ${capture}`
  return `${capture} The ${who} on ${guard.from} has no such capture after ${root.san} ${fork.san}.`
}

// A developed bishop may be useful for a very specific reason. Test
// whether castling is available on the next turn against the same reply.
// A different move order that can still castle gives no such evidence.
export function castleTiming(strong: Move[], weak: Move[]) {
  const [move, reply, castleMove] = strong,
    [alt] = weak
  if (
    !castleMove ||
    !alt ||
    move.before !== alt.before ||
    move.lan === alt.lan ||
    move.after !== reply.before ||
    reply.after !== castleMove.before ||
    !castle(castleMove) ||
    castle(alt) ||
    move.captured ||
    alt.captured ||
    reply.captured ||
    move.promotion ||
    alt.promotion ||
    reply.promotion ||
    strong.at(-1)?.san.endsWith('#') ||
    weak.at(-1)?.san.endsWith('#')
  )
    return
  const side = move.color
  const wing = castleMove.isKingsideCastle() ? 'kingside' : 'queenside'
  const files = castleMove.isKingsideCastle() ? 'fg' : 'dcb'
  const row = side === 'w' ? '1' : '8'
  const altBoard = new Chess(alt.after)
  const same = altBoard.moves({ verbose: true }).find((r) => r.lan === reply.lan && !r.captured)
  if (!same) return
  altBoard.move(same)
  if (
    altBoard.isGameOver() ||
    altBoard.moves({ verbose: true }).some((m) => m.lan === castleMove.lan)
  )
    return
  const missing = altBoard.getCastlingRights(side)
  const right = wing === 'kingside' ? missing.k : missing.q
  if (!right) return
  const intro = `In the line ${notation(strong, 3)}, ${color(side)} can castle ${wing}.`
  if (
    files.includes(move.from[0]) &&
    move.from[1] === row &&
    altBoard.get(move.from)?.type === move.piece &&
    altBoard.get(move.from)?.color === side
  ) {
    return `${move.san} clears ${move.from}. ${intro} After ${notation([alt, same])}, the ${names[move.piece]} still occupies ${move.from}.`
  }
  const corridor = castleMove.isKingsideCastle() ? 'efg' : 'edc'
  for (const f of corridor) {
    const s = (f + row) as Square
    const source = altBoard.attackers(s, reply.color)[0]
    if (!source) continue
    const effect =
      f === 'e'
        ? 'the king would be in check'
        : `the king cannot ${s === castleMove.to ? 'land on' : 'cross'} ${s}`
    return `${intro} After ${notation([alt, same])}, the ${describe(altBoard, source)} attacks ${s}. Castling is illegal there because ${effect}.`
  }
}

// Identify an isolated pawn created in the first exchange, then require
// an actual attack in the continuation. No general penalty for an IQP.
export function isolatedTarget(strong: Move[], weak: Move[]) {
  const [m] = weak,
    [best] = strong
  if (
    !m ||
    !best ||
    m.before !== best.before ||
    m.lan === best.lan ||
    weak.at(-1)?.san.endsWith('#') ||
    strong.at(-1)?.san.endsWith('#')
  )
    return
  const initial = new Chess(m.before)
  const us = m.color
  const existing = structure(initial, us).isolated
  const otherLine = strong.slice(0, 5).map((v) => structure(new Chess(v.after), us).isolated)
  for (let i = 0; i < Math.min(3, weak.length - 1); i++) {
    const t = weak[i]
    if (!t.captured || t.promotion || t.isEnPassant()) continue
    const a = new Chess(t.after)
    const targets = structure(a, us).isolated.filter(
      (s) =>
        !existing.includes(s) &&
        !otherLine.some((squares) => squares.includes(s)) &&
        !structure(new Chess(t.before), us).isolated.includes(s),
    )
    for (const square of targets) {
      // An isolated pawn that just changed files was already isolated.
      if (
        t.piece === 'p' &&
        square === t.to &&
        structure(new Chess(t.before), us).isolated.includes(t.from)
      )
        continue
      for (const r of weak.slice(i + 1, i + 5)) {
        if (r.from === square || r.to === square || r.isEnPassant() || r.promotion) break
        const b = new Chess(r.after)
        if (!structure(b, us).isolated.includes(square)) break
        if (r.color === us || !b.attackers(square, r.color).includes(r.to)) continue
        const guards = b.attackers(square, us)
        const cost =
          guards.length === 1
            ? ' The ' + describe(b, guards[0]) + ' is its only defender.'
            : guards.length === 0
              ? ' The pawn has no defender.'
              : ''
        return `After ${notation(weak, i + 1)}, the pawn on ${square} is isolated. No friendly pawn on a neighboring file can protect it. In this line, ${notation([r])} attacks it with the ${names[r.piece]}.${cost} The ${best.san} line avoids that weakness for now.`
      }
    }
  }
}
