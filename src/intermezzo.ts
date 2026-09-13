import { Chess, type Move, type Square } from 'chess.js'
import { names } from './ideas'
import { color, notation } from './game'

import { gain, points as value } from './facts'
const san = (m: Move) => notation([m])
type Answer = { defense: Move; win: Move; balance: number }
type Trap = { take: Move; check: Move; slider: Square; answers: Answer[] }
const cache = new Map<string, Trap | null>()

// Before calling a piece "free", look for an intervening check that
// reveals an attack on its capturer. Verify every legal response, including
// counterchecks, interpositions and moves of the target itself.
function detect(root: Move): Trap | undefined {
  if (root.promotion || root.piece === 'k' || root.san.endsWith('#')) return
  const b = new Chess(root.after)
  const attackers = b
    .attackers(root.to, b.turn())
    .filter((s) => value[b.get(s)!.type] > value[root.piece])
  if (!attackers.length) return
  for (const from of attackers) {
    const take = b
      .moves({ square: from, verbose: true })
      .find((m) => m.to === root.to && m.captured)
    if (!take || gain(take) <= gain(root)) continue
    const before = new Chess(take.after)
    const moves = before.moves({ verbose: true })
    if (moves.some((m) => m.to === take.to)) continue
    for (const check of moves) {
      if (
        !check.san.endsWith('+') ||
        check.promotion ||
        check.isKingsideCastle() ||
        check.isQueensideCastle()
      )
        continue
      const after = new Chess(check.after)
      const slider = after
        .attackers(take.to, root.color)
        .find(
          (s) =>
            s !== check.to &&
            'qrb'.includes(after.get(s)!.type) &&
            !before.attackers(take.to, root.color).includes(s),
        )
      if (!slider) continue
      const blocked = new Chess(check.after)
      blocked.put({ type: check.piece, color: check.color }, check.from)
      if (blocked.attackers(take.to, root.color).includes(slider)) continue
      const answers: Answer[] = []
      const evasions = after.moves({ verbose: true })
      for (const defense of evasions) {
        const square = defense.from === take.to ? defense.to : take.to
        const board = new Chess(defense.after)
        const options = board
          .moves({ verbose: true })
          .filter((m) => m.to === square && m.captured === take.piece)
        const balance = gain(root) - gain(take) + gain(check) - gain(defense)
        const choices = options
          .map((win) => {
            const end = new Chess(win.after)
            const replies = end.moves({ verbose: true })
            const cost = Math.max(0, ...replies.map(gain))
            const safe = !end.isDraw() && !replies.some((m) => m.san.endsWith('#'))
            return { defense, win, balance: safe ? balance + gain(win) - cost : -Infinity }
          })
          .sort((a, b) => b.balance - a.balance)
        if (!choices.length || choices[0].balance <= 0) break
        answers.push(choices[0])
      }
      if (
        answers.length &&
        answers.length === evasions.length &&
        answers.some((a) => a.win.from === slider)
      )
        return {
          take,
          check,
          slider,
          answers: answers.sort(
            (a, b) =>
              Number(b.defense.to === check.to) - Number(a.defense.to === check.to) ||
              a.balance - b.balance,
          ),
        }
    }
  }
}
function pattern(m: Move) {
  const key = m.before + ' ' + m.lan
  if (!cache.has(key)) {
    if (cache.size >= 250) cache.delete(cache.keys().next().value!)
    cache.set(key, detect(m) ?? null)
  }
  return cache.get(key)
}

function decline(root: Move, t: Trap, reply: Move, next?: Move, played?: Move) {
  const { check } = t
  const us = color(root.color)
  if (reply.captured && reply.to === check.from) {
    let result = `${san(reply)} removes the ${names[check.piece]} before it can give check.`
    if (next?.captured && next.to === reply.to) {
      const guards = (m: Move) => new Chess(m.after).attackers(root.to, root.color).includes(m.to)
      result += guards(next)
        ? ` ${san(next)} recaptures and protects the ${names[root.piece]} on ${root.to}.`
        : ` ${us} takes back with ${san(next)}.`
      if (
        played &&
        played.before === reply.after &&
        played.lan !== next.lan &&
        played.to === reply.to &&
        played.captured
      ) {
        result += ` In the game, ${us} played ${san(played)}${guards(played) ? ', also defending ' + root.to : ' instead'}.`
      }
    }
    return result
  }
  if (reply.from === check.to && next?.from === root.to && next.captured) {
    const b = new Chess(next.after)
    const hit = b
      .findPiece({ type: 'q', color: reply.color })
      .find((s) => b.attackers(s, root.color).includes(next.to))
    return `${san(reply)} saves the ${names[reply.piece]}, but ${san(next)} takes the ${names[next.captured]} on ${next.to}${hit ? ' and attacks the queen on ' + hit : ''}.`
  }
}

// Keep the hypothetical line conditional, and distinguish it from the
// defense being examined and any different recapture in the imported game.
export function intermezzo(root: Move, pv: Move[], played?: Move) {
  const t = pattern(root)
  if (!t) return
  const { take, check, slider, answers } = t
  const [reply, next, defense, win] = pv
  const accepts = reply?.lan === take.lan
  if (accepts && next && next.lan !== check.lan) return
  const chosen =
    accepts && defense ? answers.find((a) => a.defense.lan === defense.lan) : answers[0]
  if (!chosen || (accepts && win && chosen.win.lan !== win.lan)) return
  const b = new Chess(root.after)
  const offered = names[root.piece],
    target = names[take.piece]
  const behind = names[b.get(slider)!.type]
  const threat = check.captured && b.attackers(check.to, root.color).includes(root.to)
  const lead = threat
    ? `${root.san} attacks the ${names[check.captured!]} on ${check.to}.`
    : `${root.san} offers the ${offered} on ${root.to}.`
  const intro = `${lead} The ${offered} looks loose because the ${names[check.piece]} on ${check.from} blocks the ${behind} on ${slider}.`
  const route = slider[0] === root.to[0] ? 'file' : slider[1] === root.to[1] ? 'rank' : 'diagonal'
  const exchange =
    chosen.defense.captured === check.piece &&
    chosen.defense.to === check.to &&
    check.captured === check.piece &&
    !root.captured &&
    chosen.win.from === slider
  const price = exchange
    ? ` With the ${names[check.piece]}s exchanged, ${color(root.color)} wins a ${target} for a ${offered}.`
    : ''
  const result = `After ${san(chosen.defense)}, ${san(chosen.win)} takes the ${target}.${price}`
  const why = `${intro} If ${color(take.color)} plays ${san(take)}, ${color(root.color)} has ${san(check)}! This in-between check clears ${check.from} and opens the ${route} from ${slider} to ${root.to}.`
  const alternatives = answers
    .filter((a) => a !== chosen)
    .slice(0, 2)
    .map((a) => `${a.defense.san} allows ${a.win.san}`)
  const branches = alternatives.length
    ? ` The ${target} also falls after the other replies. ${alternatives.join(' and ')}.`
    : ''
  const follow = accepts
    ? result + branches
    : reply
      ? decline(root, t, reply, next, played)
      : undefined
  if (!accepts && reply && !follow) return
  return {
    title: `Why the ${offered} can’t be taken safely`,
    why: accepts ? why : why + ' ' + result,
    follow,
  }
}
