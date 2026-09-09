import { Chess, SQUARES, type Move, type Square } from 'chess.js'
export const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const describe = (board: Chess, square: Square) => names[board.get(square)!.type] + ' on ' + square

function behind(board: Chess, start: Square, target: Square) {
  const dx = Math.sign(target.charCodeAt(0) - start.charCodeAt(0))
  const dy = Math.sign(Number(target[1]) - Number(start[1]))
  let x = target.charCodeAt(0) + dx,
    y = Number(target[1]) + dy
  while (x >= 97 && x <= 104 && y >= 1 && y <= 8) {
    const square = (String.fromCharCode(x) + y) as Square
    if (board.get(square)) return square
    x += dx
    y += dy
  }
}

// Report geometry, without assuming that a fork or pin wins material.
export function motifs([move, response, follow]: Move[]) {
  if (!move || move.san.endsWith('#')) return []
  const before = new Chess(move.before),
    after = new Chess(move.after)
  const targets = SQUARES.filter((s) => after.get(s)?.color === after.turn())
  const direct = targets.filter((s) => after.attackers(s, move.color).includes(move.to))
  const piece = describe(after, move.to)
  const patterns = []
  const fork = direct.filter(
    (s) => after.get(s)!.type !== 'p' || !after.isAttacked(s, after.turn()),
  )
  if (fork.length >= 2) {
    patterns.push({
      name: 'Fork',
      text:
        'The ' +
        piece +
        ' attacks the ' +
        fork.map((s) => describe(after, s)).join(' and the ') +
        ' at once.',
      squares: fork,
    })
  }
  if ('brq'.includes(after.get(move.to)!.type)) {
    for (const target of direct) {
      const rear = behind(after, move.to, target)
      if (!rear || after.get(rear)!.color !== after.turn()) continue
      const frontValue = value[after.get(target)!.type]
      const rearValue = value[after.get(rear)!.type]
      if (frontValue === rearValue || rearValue === 1 || (rearValue < 5 && frontValue === 1))
        continue
      const pin = frontValue < rearValue
      const text = pin
        ? 'The ' +
          piece +
          ' pins the ' +
          describe(after, target) +
          ' to the ' +
          describe(after, rear) +
          '. Moving off that line would expose it.'
        : 'The ' +
          piece +
          ' attacks the ' +
          describe(after, target) +
          '. If it steps aside, the ' +
          describe(after, rear) +
          ' sits behind it.'
      patterns.push({ name: pin ? 'Pin' : 'Skewer', text, squares: [target, rear] })
    }
  }
  for (const square of targets) {
    if (after.get(square)!.type === 'p') continue
    const slider = after
      .attackers(square, move.color)
      .find(
        (s) =>
          s !== move.to &&
          'brq'.includes(after.get(s)!.type) &&
          before.get(s)?.type === after.get(s)!.type &&
          !before.attackers(square, move.color).includes(s),
      )
    if (slider) {
      patterns.push({
        name: 'Discovered attack',
        text:
          'Clearing ' +
          move.from +
          ' lets the ' +
          describe(after, slider) +
          ' attack the ' +
          describe(after, square) +
          '.',
        squares: [slider, square],
      })
      break
    }
  }
  // Confirm deflection in the actual line: the sole defender recaptures
  // on one square and loses its protection of another.
  if (
    response?.captured &&
    response.to === move.to &&
    follow?.captured &&
    follow.to !== response.to &&
    before.get(follow.to)?.color === response.color
  ) {
    const defenders = before.attackers(follow.to, response.color)
    const later = new Chess(response.after)
    if (
      defenders.length === 1 &&
      defenders[0] === response.from &&
      before.attackers(move.to, response.color).includes(response.from) &&
      !later.isAttacked(follow.to, response.color) &&
      move.captured
    ) {
      patterns.unshift({
        name: 'Overloaded defender',
        text:
          'The ' +
          describe(before, response.from) +
          ' guards both ' +
          move.to +
          ' and ' +
          follow.to +
          '. After ' +
          response.san +
          ', ' +
          follow.san +
          ' takes the other target.',
        squares: [response.from, follow.to],
      })
    }
  }
  return patterns
}
