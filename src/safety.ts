import { Chess, SQUARES, type Color, type Move, type Square } from 'chess.js'
import { names } from './ideas'
import { pinnedDefender } from './exchanges'

const sideName = (side: Color) => (side === 'w' ? 'White' : 'Black')
const enemy = (side: Color): Color => (side === 'w' ? 'b' : 'w')
const king = (board: Chess, side: Color) =>
  SQUARES.find((s) => board.get(s)?.type === 'k' && board.get(s)?.color === side)!
const pieceAt = (b: Chess, s: Square) => names[b.get(s)!.type] + ' on ' + s
const list = (s: Square[]) => new Intl.ListFormat('en').format(s)
const cache = new Map<string, Move[]>()

// Change the turn only for a threat test. Never play a null move out of
// check or treat a hypothetical mate as a forced line.
export function mates(fen: string, side: Color) {
  const key = fen + side
  const cached = cache.get(key)
  if (cached) return cached
  const board = new Chess(fen)
  if (board.turn() !== side && (board.inCheck() || !board.setTurn(side))) return []
  const moves = board
    .moves()
    .filter((s) => s.endsWith('#'))
    .map((s) => new Chess(board.fen()).move(s))
  if (cache.size >= 300) cache.delete(cache.keys().next().value!)
  cache.set(key, moves)
  return moves
}

function mateReason(mate: Move) {
  const board = new Chess(mate.after)
  const k = king(board, board.turn())
  const protector = board.attackers(mate.to, mate.color)[0]
  if (
    protector &&
    board.attackers(mate.to, board.turn()).includes(k) &&
    board.attackers(k, mate.color).includes(mate.to)
  ) {
    return ` The ${pieceAt(board, protector)} guards ${mate.to}, so the king can’t take the ${names[mate.promotion ?? mate.piece]}.`
  }
  return ''
}

// Replay the exact mating move against the defense to distinguish a
// blocked line, a new escape square, a capture and an interposition.
function stops(mate: Move, defense: Move) {
  const after = new Chess(defense.after)
  const same = after.moves({ verbose: true }).find((m) => m.lan === mate.lan)
  if (!same) {
    if (defense.to === mate.from && defense.captured)
      return `${defense.san} removes the ${names[mate.piece]} before it can give mate.`
    if (after.inCheck())
      return `${defense.san} gives check, so ${sideName(mate.color)} has to respond first.`
    if ('brq'.includes(mate.piece) && after.get(mate.from)?.type === mate.piece) {
      after.remove(defense.to)
      if (after.attackers(mate.to, mate.color).includes(mate.from))
        return `${defense.san} blocks the ${names[mate.piece]}’s path from ${mate.from} to ${mate.to}.`
    }
    return `After ${defense.san}, the move from ${mate.from} to ${mate.to} is no longer legal.`
  }
  if (same.san.endsWith('#')) return ''
  if (!same.san.endsWith('+')) return `After ${defense.san}, ${same.san} no longer gives check.`
  const replies = new Chess(same.after).moves({ verbose: true })
  const save =
    replies.find((m) => m.captured && m.to === mate.to) ??
    replies.find((m) => m.to === defense.from) ??
    replies[0]
  if (!save) return ''
  if (save.piece === 'k' && !save.captured)
    return `${defense.san} gives the king a way out. After ${same.san}, ${save.san} escapes the check.`
  if (save.to === mate.to && save.captured && save.piece !== 'k') {
    const without = new Chess(save.after)
    without.remove(defense.to)
    const k = king(without, save.color)
    const ray = without.attackers(k, mate.color).find((s) => 'qrb'.includes(without.get(s)!.type))
    if (ray && defense.to !== save.to && defense.to !== save.from) {
      return `${defense.san} blocks the ${pieceAt(without, ray)}’s line to the king on ${k}. That frees the ${names[save.piece]} on ${save.from} to answer ${same.san} with ${save.san}.`
    }
  }
  if (save.to === mate.to && save.captured)
    return `After ${defense.san}, ${same.san} is only check. ${sideName(defense.color)} can capture the ${names[same.promotion ?? same.piece]} with ${save.san}.`
  const action = save.captured ? 'captures to stop the check' : 'blocks the check'
  return `After ${defense.san}, ${same.san} is still check, but ${save.san} ${action}.`
}

export function mateIdea([move, reply]: Move[]) {
  if (!move || /[+#]$/.test(move.san)) return
  const us = move.color,
    them = enemy(us)
  if (new Chess(move.before).inCheck()) return
  const danger = mates(move.before, them)
  if (danger.length && !mates(move.after, them).length) {
    const mate = danger[0]
    return {
      theme: 'kingSafety',
      title: 'Stop mate on ' + mate.to,
      why: `${sideName(them)} was threatening ${mate.san}. ${stops(mate, move)}`,
    }
  }
  if (reply?.san.endsWith('#') || mates(move.after, them).length) return
  const threats = mates(move.after, us)
  if (!threats.length) return
  const mate = threats.find((m) => !mates(move.before, us).some((old) => old.lan === m.lan))
  if (!mate) return
  const answer = reply && stops(mate, reply)
  // Confirm interference by removing the obstructing piece and checking
  // that the original defender could then take the mating piece.
  const before = new Chess(move.before),
    after = new Chess(mate.after)
  if (move.to !== mate.from && move.to !== mate.to && after.get(move.to)?.color === us) {
    const opened = new Chess(mate.after)
    opened.remove(move.to)
    const saved = opened
      .moves({ verbose: true })
      .find(
        (t) =>
          t.to === mate.to &&
          t.captured &&
          before.attackers(mate.to, them).includes(t.from) &&
          !after.attackers(mate.to, them).includes(t.from),
      )
    if (saved) {
      const pin = pinnedDefender(mate)
      return {
        theme: 'interference',
        title: 'Cut off the defense of ' + mate.to,
        why: `${move.san} blocks the ${pieceAt(before, saved.from)} from defending ${mate.to}. That threatens ${mate.san}.${pin ? ' ' + pin : ''}`,
        follow: answer || undefined,
      }
    }
  }
  return {
    theme: 'threat',
    title: 'Threaten mate on ' + mate.to,
    why: `${move.san} threatens ${mate.san}.${mateReason(mate)}`,
    follow: answer || undefined,
  }
}

function shelter(board: Chess, side: Color) {
  const k = king(board, side)
  const row = Number(k[1]) + (side === 'w' ? 1 : -1)
  const front = SQUARES.filter(
    (s) => Number(s[1]) === row && Math.abs(s.charCodeAt(0) - k.charCodeAt(0)) <= 1,
  )
  const guards = front.filter((s) => board.get(s)?.color === side && board.get(s)?.type === 'p')
  const pressure = front.filter((s) => board.isAttacked(s, enemy(side)))
  return { k, guards, pressure }
}
export function castleIdea(m: Move) {
  if (!m.isKingsideCastle() && !m.isQueensideCastle()) return
  const board = new Chess(m.after)
  const { guards, pressure } = shelter(board, m.color)
  const rook = (m.isKingsideCastle() ? 'f' : 'd') + m.to[1]
  const cover = guards.length
    ? ` The ${guards.length === 1 ? 'pawn' : 'pawns'} on ${list(guards)} ${guards.length === 1 ? 'screens' : 'screen'} the king.`
    : ' There are no pawns immediately in front of the king.'
  const caution = pressure.length
    ? ` ${sideName(enemy(m.color))} still attacks ${list(pressure)} near the king.`
    : ''
  return {
    theme: 'castle',
    title: `Castle on the ${m.isKingsideCastle() ? 'kingside' : 'queenside'}`,
    why: `${m.san} moves the king from ${m.from} to ${m.to} and brings the rook to ${rook}.${cover}${caution}`,
  }
}

export function dangerReport(game: Chess) {
  const us = game.turn()
  if (game.inCheck()) {
    const k = king(game, us)
    const attackers = game.attackers(k, enemy(us)).map((s) => 'the ' + pieceAt(game, s))
    return `${sideName(us)} must answer the check from ${new Intl.ListFormat('en').format(attackers)}.`
  }
  const win = mates(game.fen(), us)[0]
  if (win) return `${sideName(us)} has mate in one with ${win.san}.${mateReason(win)}`
  const threat = mates(game.fen(), enemy(us))[0]
  if (threat) return `${sideName(enemy(us))} threatens ${threat.san}.${mateReason(threat)}`
  for (const side of [us, enemy(us)]) {
    const { k, guards, pressure } = shelter(game, side)
    if (!'abcfgh'.includes(k[0]) || !['1', '8'].includes(k[1]) || pressure.length === 0) continue
    const square = pressure.sort(
      (a, b) => game.attackers(b, enemy(side)).length - game.attackers(a, enemy(side)).length,
    )[0]
    const attackers = game.attackers(square, enemy(side))
    if (attackers.length < 2 && guards.length >= 2) continue
    if (attackers.every((s) => game.get(s)?.type === 'k')) continue
    return `${sideName(enemy(side))} attacks ${square} next to the king on ${k} with ${new Intl.ListFormat('en').format(attackers.map((s) => 'the ' + pieceAt(game, s)))}.`
  }
  return ''
}
