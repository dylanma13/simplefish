import { Chess, SQUARES } from '/rules.js'
const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const describe = (board, square) => names[board.get(square).type] + ' on ' + square
const enemy = (c) => (c === 'w' ? 'b' : 'w')

function behind(board, start, target) {
  const dx = Math.sign(target.charCodeAt(0) - start.charCodeAt(0))
  const dy = Math.sign(target[1] - start[1])
  let x = target.charCodeAt(0) + dx,
    y = Number(target[1]) + dy
  while (x >= 97 && x <= 104 && y >= 1 && y <= 8) {
    const square = String.fromCharCode(x) + y
    if (board.get(square)) return square
    x += dx
    y += dy
  }
}

// Report geometry, without assuming that a fork or pin wins material.
export function motifs([move, response, follow]) {
  if (!move || move.san.endsWith('#')) return []
  const before = new Chess(move.before),
    after = new Chess(move.after)
  const targets = SQUARES.filter((s) => after.get(s)?.color === after.turn())
  const direct = targets.filter((s) => after.attackers(s, move.color).includes(move.to))
  const piece = describe(after, move.to)
  const patterns = []
  const fork = direct.filter((s) => after.get(s).type !== 'p' || !after.isAttacked(s, after.turn()))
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
  if ('brq'.includes(after.get(move.to).type)) {
    for (const target of direct) {
      const rear = behind(after, move.to, target)
      if (!rear || after.get(rear).color !== after.turn()) continue
      const frontValue = value[after.get(target).type]
      const rearValue = value[after.get(rear).type]
      if (frontValue === rearValue || rearValue === 1) continue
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
    if (after.get(square).type === 'p') continue
    const slider = after
      .attackers(square, move.color)
      .find(
        (s) =>
          s !== move.to &&
          'brq'.includes(after.get(s).type) &&
          before.get(s)?.type === after.get(s).type &&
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

export function plan(lines) {
  const first = lines[0].pv[0]
  const board = new Chess(first.before)
  const side = board.turn()
  const sideName = side === 'w' ? 'White' : 'Black'
  const paths = lines.map((line) => line.pv.filter((m) => m.color === side))
  const goals = new Map()
  let mainThemes
  for (const path of paths) {
    const found = new Set()
    for (const m of path) {
      const after = new Chess(m.after)
      const targets = SQUARES.filter(
        (s) => after.get(s)?.color === enemy(side) && after.attackers(s, side).includes(m.to),
      )
      const king = SQUARES.find((s) => after.get(s)?.type === 'k' && after.get(s).color !== side)
      const flank = targets.find(
        (s) => Math.abs(s.charCodeAt(0) - king.charCodeAt(0)) <= 1 && Math.abs(s[1] - king[1]) <= 1,
      )
      if (m.isKingsideCastle() || m.isQueensideCastle())
        found.add('Castle to move the king off the central files and activate a rook.')
      if (flank) found.add('Build pressure on ' + flank + ' near the opposing king.')
      if (m.piece === 'p' && ['d4', 'd5', 'e4', 'e5'].includes(m.to))
        found.add('Challenge the center with a pawn on ' + m.to + '.')
      if ('nb'.includes(m.piece) && m.from[1] === (side === 'w' ? '1' : '8'))
        found.add('Develop the minor pieces so they can support play away from the back rank.')
      if (m.piece === 'r' && !SQUARES.some((s) => s[0] === m.to[0] && after.get(s)?.type === 'p'))
        found.add('Use the open ' + m.to[0] + '-file for a rook.')
      if (
        m.piece === 'p' &&
        !SQUARES.some((s) => {
          const p = after.get(s)
          return (
            p?.type === 'p' &&
            p.color !== side &&
            Math.abs(s.charCodeAt(0) - m.to.charCodeAt(0)) <= 1 &&
            (Number(s[1]) - Number(m.to[1])) * (side === 'w' ? 1 : -1) > 0
          )
        }) &&
        !m.promotion
      )
        found.add('Advance the passed pawn on the ' + m.to[0] + '-file toward promotion.')
    }
    mainThemes ??= found
    for (const goal of found) goals.set(goal, (goals.get(goal) || 0) + 1)
  }
  const common = [...goals].filter(([goal]) => mainThemes.has(goal)).sort((a, b) => b[1] - a[1])
  const path = paths[0].map((m) => m.san).join(', ')
  if (first.san.endsWith('#')) return 'Finish the game with ' + first.san + '.'
  const recurring = common[0]
  const theme = recurring
    ? recurring[0]
    : board.inCheck()
      ? 'Get out of check first.'
      : 'Consider the piece placement in the main line before committing to a pawn move.'
  const support =
    recurring?.[1] > 1 ? ' This idea appears in ' + recurring[1] + ' candidate lines.' : ''
  return theme + support + ' In the main line, ' + sideName + ' plays ' + path + '.'
}

export function opponentPosition(board) {
  if (board.isGameOver() || board.inCheck()) return null
  const fields = board.fen().split(' ')
  fields[1] = enemy(fields[1])
  fields[3] = '-'
  return new Chess(fields.join(' '))
}
