import { Chess, type Move, type Square } from 'chess.js'
import { color, notation } from './game'
import { distance, gain, joined, recaptures, turnFor, type Insight } from './facts'
import { names } from './ideas'

// The pawn has to cut an existing diagonal. An attack map alone cannot
// show whether a capture is legal or simply loses a more valuable piece.
export function bishopTrap(push: Move): Insight | undefined {
  if (push.piece !== 'p' || push.captured || push.promotion || /[+#]$/.test(push.san)) return
  const end = new Chess(push.after),
    side = end.turn()
  for (const sq of end.findPiece({ type: 'b', color: side })) {
    if (
      distance(push.to, sq) !== 1 ||
      push.to[0] === sq[0] ||
      push.to[1] === sq[1] ||
      !'1278'.includes(sq[1])
    )
      continue
    const start = turnFor(new Chess(push.before), side)
    if (!start || start.isGameOver() || end.isGameOver()) continue
    const lost = start
      .moves({ square: sq, verbose: true })
      .find(
        (t) =>
          distance(sq, t.to) >= 2 &&
          Math.sign(+t.to[1] - +sq[1]) === +push.to[1] - +sq[1] &&
          Math.sign(t.to.charCodeAt(0) - sq.charCodeAt(0)) ===
            push.to.charCodeAt(0) - sq.charCodeAt(0) &&
          !recaptures(t).length,
      )
    if (!lost) continue
    const exits = end.moves({ square: sq, verbose: true })
    const take = exits.find((t) => t.to === push.to)
    if (!take) continue
    const reply = recaptures(take).find((t) => !recaptures(t).length)
    if (!reply) continue
    const safe: Square[] = [],
      covered: Square[] = []
    for (const t of exits) {
      const caught = gain(t) < 3 && recaptures(t).some((r) => !recaptures(r).length)
      if (caught) covered.push(t.to)
      else safe.push(t.to)
    }
    if (safe.length > 1) continue
    let closure = ''
    if (safe.length) {
      const retreat = exits.find((t) => t.to === safe[0])!
      const copy = turnFor(new Chess(retreat.after), side)
      if (retreat.captured || !copy || !['1', '8'].includes(retreat.to[1])) continue
      const extra = copy.moves({ square: retreat.to, verbose: true }).filter((t) => t.to !== sq)
      if (extra.length > 1) continue
      if (!extra.length)
        closure = `${retreat.san} leads to a dead end. From ${retreat.to} the bishop can only return to ${sq} while the other pieces stay put.`
      else {
        const [way] = extra
        if (way.captured !== 'p') continue
        const block = new Chess(retreat.after)
          .moves({ verbose: true })
          .find(
            (t) =>
              t.piece === 'k' &&
              !t.captured &&
              !t.san.endsWith('+') &&
              distance(t.to, way.to) === 1,
          )
        if (!block) continue
        const attempt = new Chess(block.after)
          .moves({ square: retreat.to, verbose: true })
          .find((t) => t.lan === way.lan)
        const back = attempt && recaptures(attempt).find((t) => t.from === block.to)
        if (!back) continue
        closure = `After ${retreat.san}, ${block.san} covers ${way.to}. Then ${attempt.san} allows ${back.san}, so the bishop would have to return to ${sq} to avoid that trade.`
      }
    } else {
      const rest = covered.filter((s) => s !== push.to)
      closure = rest.length
        ? `Every other exit (${joined(rest)}) also allows an immediate capture.`
        : 'The bishop has no other legal move.'
    }
    return {
      theme: 'trap',
      title: `Box in the bishop on ${sq}`,
      why: `${push.san} blocks the bishop’s retreat from ${sq} through ${push.to} to ${lost.to}. If ${color(side)} tries ${take.san}, ${reply.san} takes the bishop for a pawn.`,
      follow: closure,
    }
  }
}

// An edge bishop can be boxed in even when the engine is looking at
// other replies. Signal the position for a private second opinion.
export function possibleTrap(m: Move) {
  if (!['p', 'b'].includes(m.piece) || /[+#]$/.test(m.san)) return
  const b = new Chess(m.after)
  const bishops = b
    .findPiece({ type: 'b', color: m.color })
    .filter((s) => (m.color === 'w' ? +s[1] >= 7 : +s[1] <= 2))
  if (!bishops.length) return
  for (const pawn of b.findPiece({ type: 'p', color: b.turn() })) {
    if (!bishops.some((s) => Math.abs(pawn.charCodeAt(0) - s.charCodeAt(0)) === 1)) continue
    for (const push of b.moves({ square: pawn, verbose: true })) {
      const idea = bishopTrap(push)
      if (idea) return { push, idea }
    }
  }
}

export function trapLesson(
  root: Move,
  pv: Move[],
  played?: Move[],
  alternative?: Move[],
): Insight | undefined {
  const trap = bishopTrap(root)
  if (trap) return trap
  const info = possibleTrap(root)
  if (!info) return
  const { push, idea } = info
  const inGame = played?.[0]?.before === root.after && played[0].lan === push.lan
  const intro = root.captured
    ? `${root.san} takes the ${names[root.captured]} on ${root.to}.`
    : `After ${root.san}, the danger is ${push.san}.`
  const alternativeMove = alternative?.[0]
  let resource = ''
  if (
    alternativeMove &&
    alternativeMove.before === root.before &&
    alternativeMove.lan !== root.lan &&
    alternative?.[1]?.before === alternativeMove.after
  ) {
    const target = alternative[1]
    const board = new Chess(alternativeMove.after)
    if (
      target.piece !== 'k' &&
      board.attackers(target.from, root.color).includes(alternativeMove.to)
    ) {
      const same = board.moves({ square: push.from, verbose: true }).find((t) => t.lan === push.lan)
      const counter =
        same &&
        new Chess(same.after)
          .moves({ square: alternativeMove.to, verbose: true })
          .find((t) => t.captured === target.piece && t.to === target.from)
      if (counter && gain(counter) >= 3)
        resource = ` ${alternativeMove.san} attacks the ${names[target.piece]} on ${target.from} first. Then ${same!.san} allows ${counter.san}.`
    }
  }
  const context =
    inGame && pv[0]?.lan !== push.lan
      ? ` In the game, ${color(push.color)} played ${notation([push])}.`
      : ''
  if (!root.captured && inGame && pv[0]?.lan !== push.lan)
    return {
      ...idea,
      title: 'The bishop’s escape route',
      why: `After ${root.san}, ${color(push.color)} played ${notation([push])} in the game. ${idea.why}`,
      follow: idea.follow + resource,
    }
  return {
    ...idea,
    title: 'The bishop’s escape route',
    why: intro + context + ' ' + idea.why,
    follow: idea.follow + resource,
  }
}
