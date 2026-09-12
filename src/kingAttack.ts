import { Chess, type Move, type Square } from 'chess.js'
import { attacks, distance, file, king, rank, turnFor, type Idea } from './facts'
import { names } from './ideas'
import { color } from './game'

// An unanswered threat, never a forced line. The helper has to be
// essential: without that piece the king must be able to take the queen.
function supportedMate(board: Chess, entry: Square, hole: Square, helper: Move) {
  if (!attacks(board, helper, hole) || board.isGameOver()) return
  const ready = turnFor(board, helper.color)
  const mate = ready
    ?.moves({ square: entry, verbose: true })
    .find((m) => m.piece === 'q' && m.to === hole && m.san.endsWith('#'))
  if (!mate) return
  const test = new Chess(mate.after)
  test.remove(helper.to)
  if (test.moves({ verbose: true }).some((m) => m.piece === 'k' && m.to === hole)) return mate
}

function entryRoute(build: Move, target: Square, hole: Square) {
  const b = new Chess(build.after)
  const free = turnFor(b, build.color)
  if (!free) return
  // Either the queen arrives first, or the helper comes first. In both
  // cases calculate the threat before interposing a specific defense.
  if (build.piece === 'q' && build.to === target) {
    for (const helper of free.moves({ verbose: true })) {
      if (helper.captured || helper.piece === 'q' || /[+#]$/.test(helper.san)) continue
      const mate = supportedMate(new Chess(helper.after), target, hole, helper)
      if (mate) return { entry: build, helper, mate }
    }
  } else if (attacks(b, build, hole)) {
    for (const entry of free.moves({ verbose: true })) {
      if (entry.to !== target || entry.piece !== 'q' || /[+#]$/.test(entry.san)) continue
      const mate = supportedMate(new Chess(entry.after), target, hole, build)
      if (mate) return { entry, helper: build, mate }
    }
  }
}

function blocks(move: Move, entry: Move) {
  const b = new Chess(move.after)
  if (
    b.get(entry.from)?.type !== 'q' ||
    b.get(entry.from)?.color !== entry.color ||
    b.attackers(entry.to, entry.color).includes(entry.from)
  )
    return false
  b.remove(move.to)
  return b.attackers(entry.to, entry.color).includes(entry.from)
}

// Prove how a defender answers the threat by replaying the check and
// recapture. A pinned defender can appear in the attack map but cannot save.
function guards(board: Chess, mate: Move, defender: Move) {
  const ready = turnFor(board, mate.color)
  const check = ready?.moves({ square: mate.from, verbose: true }).find((m) => m.lan === mate.lan)
  if (!check || !check.san.endsWith('+')) return
  const reply = new Chess(check.after)
    .moves({ verbose: true })
    .find((m) => m.from === defender.to && m.to === check.to && m.captured === 'q')
  if (reply)
    return `${defender.san} covers ${mate.to}. Now ${check.san} can be met by ${reply.san}.`
}

export function shelterAttack(root: Move, pv: Move[]): Idea | undefined {
  const [take, build, defense, punish, recapture] = pv
  if (
    root.captured !== 'p' ||
    !'nbrq'.includes(root.piece) ||
    !build ||
    take.piece !== 'p' ||
    take.to !== root.to ||
    take.captured !== root.piece ||
    take.promotion ||
    /[+#]$/.test(build.san) ||
    pv.at(-1)?.san.endsWith('#') ||
    pv.some((m, i) => m.before !== (i ? pv[i - 1].after : root.after))
  )
    return
  const k = king(new Chess(root.before), take.color)
  if (distance(k, take.from) !== 1 || distance(k, root.to) > 2) return
  const side = color(root.color),
    other = color(take.color),
    hole = take.from
  const route = entryRoute(build, take.to, hole)
  if (!route) return
  const { entry, helper, mate } = route
  const queenFirst = build === entry
  const goal = queenFirst
    ? `${entry.san} brings the queen next to that hole. If ${side} gets time for ${helper.san}, the ${names[helper.piece]} will protect the queen on ${hole}, threatening ${mate.san}.`
    : `${helper.san} covers ${hole}, so ${side} can aim for ${entry.san} followed by ${mate.san}. The king couldn’t take the queen because the ${names[helper.piece]} on ${helper.to} protects it.`
  const why = `${take.san} pulls the pawn away from ${hole}, right next to the king on ${k}. ${goal}`
  let follow: string | undefined
  if (defense) {
    if (!queenFirst && blocks(defense, entry)) {
      const ray =
        file(entry.from) === file(entry.to)
          ? 'file'
          : rank(entry.from) === rank(entry.to)
            ? 'rank'
            : 'diagonal'
      follow = `${other} meets that idea with ${defense.san}, blocking the queen’s ${ray} from ${entry.from} to ${entry.to}.`
      if (punish?.to === defense.to && punish.captured) {
        follow += ` But ${punish.san} takes the ${names[punish.captured]} on ${punish.to}.`
        const [lift, , swing] = pv.slice(5)
        if (
          recapture?.to === punish.to &&
          recapture.captured &&
          lift?.piece === 'r' &&
          swing?.from === lift.to &&
          swing.piece === 'r' &&
          swing.to[0] === root.to[0] &&
          new Chess(swing.after).get(helper.to)?.type === helper.piece &&
          attacks(new Chess(swing.after), swing, helper.to)
        )
          follow += ` After ${recapture.san}, ${lift.san} and ${swing.san} bring the rook over to support the ${names[helper.piece]} on ${helper.to}.`
      }
    } else if (defense.captured && defense.to === build.to) {
      follow = `${defense.san} removes the ${names[build.piece]} on ${build.to}.`
    } else {
      const link = queenFirst ? helper : entry
      const next = new Chess(defense.after).moves({ verbose: true }).find((m) => m.lan === link.lan)
      if (next) {
        const first = guards(new Chess(next.after), mate, defense)
        if (first) follow = `Against this plan, ${first}`
        if (!first && punish?.lan === next.lan && recapture) {
          const answer = guards(new Chess(recapture.after), mate, recapture)
          if (answer) follow = `After ${defense.san} ${punish.san}, ${answer}`
        }
      }
    }
  }
  return { title: `Tear open the king’s shelter on ${hole}`, why, follow }
}

// Some offers let the attacker take a second pawn immediately. That
// doesn't make it an even trade. Keep it available for exploration without
// automatically awarding a brilliant badge for a piece costing two pawns.
export function shieldOffer(root: Move) {
  if (root.captured !== 'p' || !'bnrq'.includes(root.piece)) return
  const b = new Chess(root.after)
  const k = king(b, b.turn())
  if (distance(k, root.to) > 2) return
  const reply = b
    .moves({ verbose: true })
    .find((m) => m.to === root.to && m.piece === 'p' && distance(k, m.from) === 1)
  if (!reply) return
  const take = new Chess(reply.after).moves({ verbose: true })
  if (take.some((m) => m.to === root.to && m.captured && m.promotion)) return
  if (
    take.some(
      (m) =>
        m.piece === 'q' &&
        m.to === root.to &&
        m.captured === 'p' &&
        shelterAttack(root, [reply, m]),
    )
  )
    return reply
}
