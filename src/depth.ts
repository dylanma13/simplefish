import { Chess, SQUARES, type Move, type Color, type Square } from 'chess.js'
import { color, notation, replay, type Line } from './game'
import { motifs, names } from './ideas'
import { fishSearch } from './fish'

import { gain as worth } from './facts'
export async function defenses(history: Move[], signal: AbortSignal, reply?: Move) {
  const prefix = reply ? [...history, reply] : history
  const board = replay(prefix)
  if (board.isGameOver()) return []
  const ranked = await fishSearch(prefix, board.fen(), signal)
  return (reply ? ranked.slice(0, 1) : ranked).map((line) => {
    // FEN alone cannot tell us that this game history repeats a position.
    const game = replay(prefix)
    const pv: Move[] = reply ? [reply] : []
    for (const m of line.pv) {
      pv.push(game.move(m))
      if (game.isGameOver()) break
    }
    return { ...line, pv }
  })
}

export function judgement(line: Line) {
  const who = color(line.amount > 0 ? 'w' : 'b')
  if (line.pv[0].san.endsWith('#')) return who + ' wins.'
  if (line.type === 'mate') return who + ' can force mate in ' + Math.abs(line.amount) + '.'
  const cp = Math.abs(line.amount)
  if (cp < 50) return 'The position is roughly equal.'
  return (
    who +
    (cp >= 200
      ? ' has a winning advantage.'
      : cp >= 100
        ? ' has the advantage.'
        : ' has a small edge.')
  )
}

// Look for an offered piece, including one revealed by vacating a line.
// Do not call a routine even exchange a sacrifice.
export function offer(root: Move, legal: Move[]) {
  const before = new Chess(root.before)
  return legal
    .filter(
      (m) =>
        m.captured &&
        worth(m) > worth(root) &&
        (m.to === root.to ||
          (before.get(m.to)?.color === root.color &&
            !before.attackers(m.to, m.color).includes(m.from))),
    )
    .sort((a, b) => worth(b) - worth(a))[0]
}

function king(board: Chess, side: Color) {
  return SQUARES.find((s) => board.get(s)?.type === 'k' && board.get(s)?.color === side)!
}

// A local counterfactual at check: remove just the contributor and ask the
// rules engine which king moves become legal. Never pass this board to UCI.
export function escapes(root: Move, pv: Move[]) {
  if (root.piece === 'k') return
  for (const m of pv) {
    if (
      m.from === root.to ||
      m.to === root.to ||
      (m.isEnPassant() && m.to[0] + m.from[1] === root.to)
    )
      return
    if (m.color !== root.color || !/[+#]$/.test(m.san)) continue
    const end = new Chess(m.after)
    const side = end.turn()
    if (end.attackers(king(end, side), root.color).includes(root.to)) continue
    if (end.get(root.to)?.type !== (root.promotion ?? root.piece)) return
    const guarded = SQUARES.filter((s) => end.attackers(s, root.color).includes(root.to))
    end.remove(root.to)
    const escape = end
      .moves({ verbose: true })
      .find((x) => x.piece === 'k' && guarded.includes(x.to))
    if (escape)
      return {
        move: m,
        square: escape.to,
        text:
          'After ' +
          m.san +
          ', the ' +
          names[root.promotion ?? root.piece] +
          ' on ' +
          root.to +
          ' denies the king ' +
          escape.to +
          '. Remove just that piece from this position and ' +
          escape.san +
          ' becomes legal.',
      }
  }
}

// Did a reply clear the exact route used by a long-range piece?
export function clearance(reply: Move, next: Move) {
  if (!'brq'.includes(next.piece)) return false
  if (next.isKingsideCastle() || next.isQueensideCastle()) return false
  const index = (square: Square) => SQUARES.indexOf(square)
  const dx = Math.sign((index(next.to) % 8) - (index(next.from) % 8))
  const dy = Math.sign(Math.floor(index(next.to) / 8) - Math.floor(index(next.from) / 8))
  const step = dy * 8 + dx
  for (let i = index(next.from) + step; i !== index(next.to); i += step)
    if (i === index(reply.from)) return true
  return false
}

// Relate the move to later play, even when the PV never reaches mate.
// Stop following a piece after it moves or disappears.
export function connection(root: Move, pv: Move[]) {
  const start = new Chess(root.after)
  const from = root.to
  let stayed = true
  let vacated = true
  for (const m of pv) {
    if (m.from === from || m.to === from || (m.isEnPassant() && m.to[0] + m.from[1] === from))
      stayed = false
    if (m.to === root.from) vacated = false
    if (m.color !== root.color) continue
    if (vacated && clearance(root, m))
      return (
        root.san +
        ' frees ' +
        root.from +
        '. Later, the ' +
        names[m.piece] +
        ' travels through that square with ' +
        notation([m]) +
        '.'
      )
    if (!stayed || !start.attackers(m.to, root.color).includes(from)) continue
    const end = new Chess(m.after)
    if (
      end.get(from)?.type !== (root.promotion ?? root.piece) ||
      !end.attackers(m.to, root.color).includes(from)
    )
      continue
    if (end.isAttacked(m.to, end.turn()) && m.piece !== 'k') {
      return (
        'The ' +
        names[root.promotion ?? root.piece] +
        ' on ' +
        from +
        ' supports ' +
        notation([m]) +
        '. It covers ' +
        m.to +
        ', a square also attacked by ' +
        color(end.turn()) +
        '.'
      )
    }
  }
}

function material(moves: Move[]) {
  const side = moves[0].color
  const delta = moves.reduce((sum, m) => sum + worth(m) * (m.color === side ? 1 : -1), 0)
  if (!moves.some(worth)) return ''
  if (!delta) return 'The exchanges balance out in material.'
  return (
    color(delta > 0 ? side : side === 'w' ? 'b' : 'w') +
    ' gains about ' +
    Math.abs(delta) +
    ' point' +
    (Math.abs(delta) === 1 ? '' : 's') +
    ' of material over this line.'
  )
}

export function evidence(root: Move, pv: Move[]) {
  const all = [root, ...pv]
  const notes: string[] = []
  const [reply, next] = pv
  if (!reply) return notes
  const legal = new Chess(root.after).moves({ verbose: true })
  if (legal.length === 1) notes.push(reply.san + ' is the only legal reply.')
  if (next && clearance(reply, next))
    notes.push(
      reply.san +
        ' clears ' +
        reply.from +
        ', opening the route from ' +
        next.from +
        ' to ' +
        next.to +
        ' for the ' +
        names[next.piece] +
        '.',
    )
  const escape = escapes(root, pv)
  if (escape) notes.push(escape.text)
  else {
    const link = connection(root, pv)
    if (link) notes.push(link)
  }
  for (let i = 3; i < Math.min(pv.length, 14); i += 2) {
    if (pv[i].color !== root.color) continue
    const tactic = motifs(pv.slice(i, i + 3))[0]
    if (tactic) {
      notes.push('Watch for ' + notation([pv[i]]) + ' later in this line. ' + tactic.text)
      break
    }
  }
  const last = all.at(-1)!
  if (last.san.endsWith('#')) {
    const end = new Chess(last.after)
    const attacker = end.attackers(king(end, end.turn()), last.color)[0]
    const guard = end.attackers(attacker, last.color)[0]
    if (guard && end.attackers(attacker, end.turn()).includes(king(end, end.turn())))
      notes.push(
        'The ' +
          names[end.get(guard)!.type] +
          ' on ' +
          guard +
          ' protects ' +
          attacker +
          ', so the king cannot take the checking piece.',
      )
    notes.push(notation([last]) + ' is checkmate. ' + color(end.turn()) + ' has no legal response.')
  } else {
    const checks = pv.filter((m) => m.color === root.color && m.san.endsWith('+'))
    if (checks.length)
      notes.push(
        color(root.color) +
          ' gives check with ' +
          checks.map((m) => m.san).join(', ') +
          '. Each check requires an immediate answer.',
      )
    const promo = pv.find((m) => m.promotion)
    if (promo)
      notes.push(
        color(promo.color) +
          ' promotes to a ' +
          names[promo.promotion!] +
          ' with ' +
          notation([promo]) +
          '.',
      )
    const gain = material(all)
    if (gain) notes.push(gain)
  }
  return notes
}

export function contrast(best: Line, chosen: Line, custom: boolean) {
  const [main, follow] = best.pv
  const [other, response] = chosen.pv
  if (main.lan === other.lan || !response || !follow) return ''
  const board = new Chess(other.after)
  const same = board.moves({ verbose: true }).find((m) => m.lan === follow.lan)
  const explanation: string[] = []
  const old = new Chess(main.after)
  const previousTarget = old.get(response.to)
  if (other.from === follow.to && follow.captured && other.piece === follow.captured) {
    explanation.push(
      `${other.san} moves the ${names[other.piece]} away from ${other.from}, so ${follow.san} is no longer available.`,
    )
  } else if (
    response.captured &&
    previousTarget?.type === response.captured &&
    previousTarget.color === other.color
  ) {
    const previous = old.moves({ verbose: true }).find((m) => m.lan === response.lan)
    const defense =
      previous &&
      new Chess(previous.after)
        .moves({ verbose: true })
        .find((m) => m.to === response.to && m.captured)
    if (
      defense &&
      !new Chess(response.after)
        .moves({ verbose: true })
        .some((m) => m.to === response.to && m.captured)
    )
      explanation.push(
        `After ${main.san}, ${previous!.san} could be answered by ${defense.san}. After ${other.san} that recapture is gone.`,
      )
  }
  if (
    !explanation.length &&
    same &&
    response.lan !== follow.lan &&
    follow.san === same.san &&
    follow.captured &&
    same.captured === follow.captured
  ) {
    const punish = new Chess(same.after)
      .moves({ verbose: true })
      .find((m) => m.to === same.to && m.captured)
    const could = new Chess(follow.after)
      .moves({ verbose: true })
      .some((m) => m.to === follow.to && m.captured)
    if (punish && !could)
      explanation.push(`After ${other.san}, repeating ${same.san} would allow ${punish.san}.`)
  }
  if (!custom && best.type === 'cp' && chosen.type === 'cp' && best.depth === chosen.depth) {
    const loss = (chosen.amount - best.amount) * (main.color === 'b' ? 1 : -1)
    if (loss >= 50)
      explanation.push(
        other.san +
          ' costs ' +
          color(main.color) +
          ' about ' +
          (loss / 100).toFixed(1) +
          ' pawns in evaluation.',
      )
  }
  return explanation.join(' ')
}
