import { Chess, type Move } from 'chess.js'
import { color, notation } from './game'
import { names } from './ideas'
import { gain, joined, points, recaptures } from './facts'
import { tacticalText } from './tactics'

// Connect a missed tactic to an actual payoff in the better line. A
// geometric fork with no capture in that line is not enough evidence.
export function missedTactic(root: Move, played: Move[], best: Move[]) {
  const [better, reply, take] = best
  if (
    !played.length ||
    played[0].before !== root.after ||
    !take ||
    better.before !== root.before ||
    better.lan === root.lan ||
    !take.captured ||
    take.from !== better.to ||
    take.piece !== better.piece ||
    reply.captured ||
    points[take.captured] < 3 ||
    recaptures(take).length ||
    played.at(-1)?.san.endsWith('#')
  )
    return
  const idea = tacticalText(best)
  if (!idea || !idea.includes(take.san) || !/fork|skewer|pin|discovered/i.test(idea)) return
  if (played.slice(0, 3).some((t) => t.color === root.color && t.captured && t.to === take.to))
    return
  const alternative = played[0]
  const contrast =
    root.captured && !root.isEnPassant()
      ? `${root.san} takes the ${names[root.captured]} on ${root.to}.`
      : `After ${root.san}, ${color(alternative.color)} can play ${alternative.san}.`
  return `${contrast} ${better.san} finds a stronger tactic. ${idea}`
}

// Describe exactly what changed on the board in the first exchange.
// Allow one quiet evasion if the defender has inserted a check before
// taking back. Stop at other quiet moves or a pending legal recapture.
// The material inventory is not a claim of a forced win.
function ledger(path: Move[]) {
  const [first] = path
  if (path.some((m, i) => i > 0 && m.before !== path[i - 1].after)) return
  if (!first || first.promotion || first.isEnPassant()) return
  let end = 1
  while (path[end]?.captured) end++
  const retake = path[end + 1]
  const interrupted =
    end === 2 &&
    !!first.captured &&
    path[1].san.endsWith('+') &&
    !path[2]?.promotion &&
    !path[2]?.san.endsWith('+') &&
    retake?.to === first.to &&
    retake.captured === first.piece
  if (interrupted) {
    end += 2
    while (path[end]?.captured) end++
  }
  const moves = path.slice(0, end)
  if (end > 6 || moves.some((t) => t.promotion || t.isEnPassant()) || path[end]?.promotion) return
  const last = moves.at(-1)!
  if (/[+#]$/.test(last.san) || recaptures(last).length || new Chess(last.after).isGameOver())
    return
  const own = moves.filter((t) => t.color === first.color && t.captured)
  const enemy = moves.filter((t) => t.color !== first.color && t.captured)
  const count = (items: Move[]) => items.reduce((n, t) => n + gain(t), 0)
  const delta = count(own) - count(enemy)
  const captures = (items: Move[]) => {
    const counts = new Map<string, number>()
    for (const item of items) {
      const name = names[item.captured!]
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return joined(
      [...counts].map(([piece, n]) =>
        n === 1 ? 'a ' + piece : (n === 2 ? 'two' : String(n)) + ' ' + piece + 's',
      ),
    )
  }
  const side = color(first.color)
  const inventory =
    own.length && enemy.length
      ? `${side} trades ${captures(enemy)} for ${captures(own)}`
      : own.length
        ? `${side} takes ${captures(own)}`
        : enemy.length
          ? `${side} loses ${captures(enemy)}`
          : 'no material changes hands'
  return { delta, inventory, moves, interrupted }
}
export function compareExchanges(root: Move, pv: Move[], best: Move[]) {
  if (
    best[0]?.before !== root.before ||
    best[0].lan === root.lan ||
    pv[0]?.before !== root.after ||
    best.length < 2 ||
    !pv[0].captured ||
    pv.at(-1)?.san.endsWith('#') ||
    best.at(-1)?.san.endsWith('#')
  )
    return
  const a = ledger([root, ...pv]),
    b = ledger(best)
  if (
    b?.interrupted &&
    b.moves.length === 4 &&
    b.delta > 0 &&
    !root.captured &&
    !pv
      .slice(0, 4)
      .some(
        (m) =>
          m.color === root.color && m.captured && points[m.captured] >= points[best[0].captured!],
      )
  ) {
    const [take, check, , retake] = b.moves
    return [
      'After ' + root.san + ', ' + color(pv[0].color) + ' can play ' + pv[0].san + '.',
      'The opportunity was ' +
        take.san +
        ', taking the ' +
        names[take.captured!] +
        ' on ' +
        take.to +
        '.',
      color(check.color) +
        ' can insert ' +
        check.san +
        ' before recapturing with ' +
        retake.san +
        '.',
      'Even so, after ' + notation(b.moves, 4) + ', ' + b.inventory + '.',
    ].join(' ')
  }
  if (!a || !b || a.delta >= b.delta || (a.moves.length < 3 && b.moves.length < 2)) return
  if (a.moves.length === 2 && !root.captured && !best[0].captured) return
  const balance = (v: number) =>
    v === 0
      ? 'an even trade'
      : Math.abs(v) === 1
        ? 'a pawn’s worth of material'
        : 'about ' + Math.abs(v) + ' points of material'
  const result =
    a.delta === 0
      ? 'The first exchange is even.'
      : a.delta < 0
        ? `That costs ${color(root.color)} ${balance(a.delta)} in this line.`
        : ''
  return [
    `After ${notation(a.moves, 6)}, ${a.inventory}.`,
    result,
    `After ${notation(b.moves, 6)}, ${b.inventory}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// Verify line blocking by removing just the proposed blocker. This also
// distinguishes an interposition from escaping check or a pinned attacker.
export function blockedCapture(root: Move, reply: Move, better: Move) {
  if (
    !reply.captured ||
    reply.isEnPassant() ||
    !'brq'.includes(reply.piece) ||
    better.captured ||
    better.promotion ||
    better.piece === 'k' ||
    better.san.endsWith('+') ||
    better.before !== root.before ||
    reply.before !== root.after ||
    recaptures(reply).length
  )
    return
  const alt = new Chess(better.after)
  if (
    alt.get(reply.to)?.type !== reply.captured ||
    alt.get(reply.to)?.color !== root.color ||
    alt.get(reply.from)?.type !== reply.piece ||
    alt.get(reply.from)?.color !== reply.color ||
    alt.attackers(reply.to, reply.color).includes(reply.from)
  )
    return
  alt.remove(better.to)
  if (
    !alt.moves({ verbose: true }).some((t) => t.lan === reply.lan && t.captured === reply.captured)
  )
    return
  return `${better.san} puts the ${names[better.piece]} on ${better.to}, blocking the ${names[reply.piece]}’s line from ${reply.from} to ${reply.to}.`
}
// A capture is only time-sensitive if waiting really changes its outcome.
// Replay it after the selected response and require a new legal recapture,
// an escape by the target or a concrete blocking move.
export function missedWindow(root: Move, reply: Move, better: Move) {
  if (
    !better.captured ||
    better.lan === root.lan ||
    better.before !== root.before ||
    reply.before !== root.after ||
    root.captured ||
    root.promotion ||
    reply.captured ||
    reply.promotion ||
    better.promotion ||
    better.isEnPassant() ||
    better.from === root.from ||
    /[+#]$/.test(reply.san) ||
    recaptures(better).length ||
    new Chess(better.after).isGameOver()
  )
    return
  const target = names[better.captured]
  const intro = `${better.san} takes the ${target} on ${better.to} without an immediate recapture.`
  const later = new Chess(reply.after)
  const same = later
    .moves({ verbose: true })
    .find((t) => t.lan === better.lan && t.captured === better.captured)
  if (!same && reply.from === better.to)
    return `${intro} ${root.san} gives ${color(reply.color)} time to move it away with ${reply.san}.`
  if (!same) return
  const capture = recaptures(same).find((t) => t.from === reply.to && !recaptures(t).length)
  if (capture && points[better.piece] >= points[better.captured])
    return `${intro} After ${notation([root, reply])}, the ${names[reply.piece]} on ${reply.to} defends ${better.to}. Now ${same.san} can be answered by ${capture.san}.`
}

// Compare outcomes after the first exchange. A recapture that looks
// routine can give the opponent time to grab a second target, or force
// a king move before castling. Keep statements tied to these two lines.
export function consequence(root: Move, pv: Move[], best: Move[]) {
  const [better] = best
  if (
    !better ||
    !pv.length ||
    better.before !== root.before ||
    better.lan === root.lan ||
    pv[0].before !== root.after ||
    pv.at(-1)?.san.endsWith('#') ||
    best.at(-1)?.san.endsWith('#')
  )
    return
  const ours = color(root.color),
    theirs = color(pv[0].color)
  const path = [root, ...pv].slice(0, 9)
  if (path.some((m, i) => m.promotion || m.isEnPassant() || (i && m.before !== path[i - 1].after)))
    return
  const alt = notation(best, 4)
  const rights = new Chess(root.before).getCastlingRights(root.color)
  if (rights.k || rights.q) {
    const index = path.findIndex((m) => m.piece === 'k' && m.color === root.color)
    const king = path[index]
    if (
      index >= 2 &&
      best.length >= index + 1 &&
      Object.values(new Chess(king.before).getCastlingRights(king.color)).some(Boolean) &&
      path[index - 1].san.endsWith('+') &&
      !best
        .slice(0, index + 1)
        .some(
          (m) =>
            m.piece === 'k' &&
            m.color === root.color &&
            !m.isKingsideCastle() &&
            !m.isQueensideCastle(),
        )
    ) {
      const only = new Chess(king.before).moves({ verbose: true }).every((m) => m.piece === 'k')
      return `In the line ${notation(path.slice(0, index + 1), 9)}, ${path[index - 1].san} ${only ? 'forces a king move' : 'draws the king out in this variation'}. ${king.san} costs ${ours} the right to castle. Compare that with ${notation(best.slice(0, index + 1), 9)}, where the king either castles or stays on its starting square.`
    }
  }
  const [take, back] = pv
  if (!take.captured || !back?.captured || take.to !== back.to || gain(take) !== gain(back)) return
  if (
    root.captured &&
    better.captured &&
    take.piece !== 'q' &&
    back.piece !== 'q' &&
    better.to === root.to &&
    better.piece !== root.piece &&
    best[1]?.to === better.to &&
    best[1].captured === better.piece &&
    best[1].piece === better.piece &&
    better.piece === 'q'
  ) {
    const follow = best[2]
    if (follow?.captured === 'q' && follow.to === better.to)
      return `${root.san} and ${better.san} both take the ${names[root.captured!]} on ${root.to}. The difference is the queen trade. With ${notation(best, 3)}, the queens come off and the ${names[follow.piece]} lands on ${follow.to}. After ${notation(path, 3)}, both queens are still in play.`
  }
  const line = ledger(path)
  if (line && line.delta < 0 && line.moves.length > 3) {
    const target = line.moves.slice(3).find((t) => t.color !== root.color && t.captured)
    if (target && !best.slice(0, 5).some((t) => t.lan === target.lan))
      return `The first trade on ${take.to} is even, but the exchanges continue. After ${notation(line.moves, 9)}, ${line.inventory}. The other line starts ${alt}.`
  }
  for (let j = 3; j < path.length; j += 2) {
    const win = path[j]
    if (
      win.captured &&
      better.from === win.to &&
      better.piece === win.captured &&
      !better.captured &&
      !root.captured &&
      win.piece === 'p' &&
      points[win.captured] >= 3 &&
      !win.promotion &&
      !path.slice(3, j).some((t) => t.captured || t.from === win.to || t.to === win.to) &&
      !best.slice(1, j + 1).some((t) => t.captured && t.to === better.to) &&
      new Chess(root.before).attackers(win.to, win.color).includes(win.from) &&
      !new Chess(better.after).attackers(better.to, win.color).includes(win.from)
    ) {
      const back = recaptures(win).find((t) => t.lan === path[j + 1]?.lan) ?? recaptures(win)[0]
      const cost = back
        ? ` Even if ${ours} takes back with ${back.san}, that only recovers a pawn.`
        : ''
      return `The trade on ${take.to} is even. The ${names[win.captured]} on ${win.to} is still under attack. In the line ${notation(path, j + 1)}, the pawn on ${win.from} takes it.${cost} ${better.san} moves it out of that pawn’s reach straight away.`
    }
    if (
      !win.captured ||
      recaptures(win).length ||
      path[j + 1]?.captured ||
      path[j + 1]?.san.endsWith('+')
    )
      continue
    if (
      path.slice(3, j).some((t) => t.captured) ||
      best.slice(0, j + 1).some((t) => t.to === win.to && t.captured)
    )
      continue
    const original = new Chess(root.before)
    if (original.get(win.to)?.type !== win.captured || original.get(win.to)?.color !== root.color)
      continue
    const same = new Chess(better.after)
    const saved = better.from === win.to && !same.get(win.to)
    const tactic = `The exchange on ${take.to} is even. The problem comes after ${notation(path.slice(0, j + 1), 9)}. ${theirs} takes the ${names[win.captured]} on ${win.to} without an immediate recapture.`
    if (saved)
      return tactic + ` ${better.san} moves that ${names[win.captured]} out of danger first.`
    if (!root.captured)
      return tactic + ` In the alternative ${alt}, that capture does not occur at this point.`
  }
}
