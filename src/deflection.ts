import { Chess, type Move, type Square } from 'chess.js'
import { capturedSquare, describe, king, points, recaptures } from './facts'
import { color, notation } from './game'
import { names } from './ideas'

// A recapture can remove a blocker, permitting a check and an attack
// elsewhere. Only claim recovery if *every* legal evasion still loses
// the identified piece immediately. Keep this bounded for live analysis.
function proveCheck(take: Move, check: Move, target: Square) {
  const board = new Chess(check.after)
  const victim = board.get(target)
  if (!victim || victim.color === check.color || !'qrbn'.includes(victim.type)) return
  if (!board.attackers(target, check.color).includes(check.to)) return
  const replies = board.moves({ verbose: true })
  if (!replies.length || replies.length > 14) return
  const proof: Move[][] = []
  for (const reply of replies) {
    if (reply.captured || reply.promotion) return
    const square = reply.from === target ? reply.to : target
    const after = new Chess(reply.after)
    const win = after
      .moves({ verbose: true })
      .find(
        (m) =>
          m.captured === victim.type &&
          m.to === square &&
          !m.promotion &&
          !new Chess(m.after).isDraw() &&
          !recaptures(m).length,
      )
    if (!win) return
    proof.push([reply, win])
  }
  const examples = [proof[0]]
  const moveTarget = proof.find((pair) => pair[0].from === target)
  if (moveTarget && moveTarget !== proof[0]) examples.push(moveTarget)
  const checkedKing = king(board, take.color)
  const discovered = board.attackers(checkedKing, check.color).find((s) => s !== check.to)
  const mechanism = discovered
    ? `${check.san} uncovers a check from the ${describe(board, discovered)} and attacks the ${describe(board, target)}.`
    : `${check.san} checks the king and attacks the ${describe(board, target)}.`
  const lines = examples.map(([reply, win]) => notation([reply, win])).join(' or ')
  return { mechanism, proof, lines, check, target, piece: names[victim.type] }
}

export function refutedRecapture(capture: Move, played?: Move) {
  if (
    !capture.captured ||
    capture.isEnPassant() ||
    capture.promotion ||
    capture.piece === 'k' ||
    capture.san.endsWith('#') ||
    points[capture.piece] < 3 ||
    points[capture.captured] > points[capture.piece]
  )
    return
  const takes = recaptures(capture)
  // If there are several ways to recapture, proving a single one bad
  // does not explain why the player can ignore all of them.
  if (takes.length !== 1 || takes[0].lan === played?.lan) return
  const take = takes[0]
  if (take.promotion || take.san.endsWith('#')) return
  const b = new Chess(take.after)
  for (const check of b.moves({ verbose: true })) {
    if (!check.san.endsWith('+') || check.promotion || check.captured) continue
    const a = new Chess(check.after)
    for (const piece of a.board().flat()) {
      if (
        !piece ||
        piece.color !== take.color ||
        piece.type === 'k' ||
        points[piece.type] < points[capture.piece]
      )
        continue
      const result = proveCheck(take, check, piece.square)
      if (result) return { ...result, take }
    }
  }
}

export function recaptureLesson(capture: Move, played?: Move) {
  const result = refutedRecapture(capture, played)
  if (!result) return
  const { take, mechanism, lines, piece } = result
  const target = names[capture.captured!]
  return `${capture.san} takes the ${target} on ${capturedSquare(capture)}. The problem with ${take.san} is that ${mechanism} After every legal reply, ${color(capture.color)} can take that ${piece}. For example, ${lines}.`
}
