// Offline diagnostics for archived matches. No imports from the browser app.
import type { Decision } from '../src/decision'
import { convergence, retryReply, blockade } from '../src/branches'
import { type Line, color, notation } from '../src/game'
import { comparison } from '../src/counterfactual'
import { planFor } from '../src/position'
import { compareExchanges, missedTactic, missedWindow, blockedCapture } from '../src/opportunity'

// All numerical comparisons and alleged punishments must come from *one*
// Stockfish search. The Java line is used only to locate a divergence.
export function verifyChoice(local: Line, reference: Line[]) {
  const first = reference[0]
  const root = local.pv[0]
  if (
    !first ||
    !root ||
    reference.some((t) => t.engine === 'SimpleFish' || t.pv[0]?.before !== root.before)
  )
    return
  const same = reference.find((t) => t.pv[0].lan === root.lan)
  const choice = first.pv[0]
  const plan = same === first ? undefined : planFor(first.pv, 0)?.focus
  const bestIdea = plan && [plan.why, plan.follow].filter(Boolean).join(' ')
  const gap =
    same && first.type === 'cp' && same.type === 'cp' && first.depth === same.depth
      ? (first.amount - same.amount) * (root.color === 'w' ? 1 : -1)
      : undefined
  let difference: string | undefined
  if (same?.pv[1] && gap !== undefined && gap >= 20) {
    const replies = same.pv.slice(1)
    difference =
      blockade(first.pv, same.pv) ??
      missedTactic(root, replies, first.pv) ??
      retryReply(first.pv, same.pv) ??
      missedWindow(root, replies[0], choice) ??
      compareExchanges(root, replies, first.pv) ??
      blockedCapture(root, replies[0], choice) ??
      comparison(root, reference, undefined, choice.lan)?.explanation
  }
  if (same && same !== first) difference = convergence(same.pv, first.pv) ?? difference
  let divergence: string | undefined
  if (same) {
    const i = same.pv.findIndex((step, j) => local.pv[j] && local.pv[j].lan !== step.lan)
    if (i >= 1 && i <= 5 && local.pv[i].before === same.pv[i].before) {
      const move = same.pv[i]
      divergence = `After ${notation(same.pv.slice(0, i))}, the engines consider different moves for ${color(move.color)}. Stockfish looks at ${move.san} and SimpleFish at ${local.pv[i].san}.`
    }
  }
  if (same === first && !divergence) return
  return {
    agreed: same === first,
    choice: choice.san,
    bestLine: notation(first.pv, 6),
    replyLine: same && same !== first ? notation(same.pv, 6) : undefined,
    bestIdea,
    difference,
    divergence,
  }
}

// Don't compare scores between engines. If a second opinion changes the
// grade, substitute both searches together. Keep Java's static observations
// only for diagrams that are exactly identical.
export function reconcile(local: Decision, reference: Decision): Decision {
  if (
    local.grade.label === reference.grade.label &&
    reference.grade.offer?.lan === local.grade.offer?.lan
  )
    return { ...local, check: 'confirmed' }
  const previous = reference.previous.map((l) => {
    const same = local.previous.find((t) => t.pv[0].after === l.pv[0].after)
    return {
      ...l,
      beforeTerms: local.previous[0].beforeTerms,
      terms: same?.terms,
      replyTerms: same?.pv[1]?.after === l.pv[1]?.after ? same?.replyTerms : undefined,
    }
  })
  const after = reference.after && {
    ...reference.after,
    beforeTerms: local.after?.beforeTerms,
    terms: reference.after.pv[0].after === local.after?.pv[0].after ? local.after.terms : undefined,
  }
  return { previous, after, grade: reference.grade, check: 'revised' }
}

export function iterations(count: number) {
  let complete: string[] = []
  let current: string[] = []
  let depth = 0
  return {
    add(line: string) {
      const match = line.match(/^info depth (\d+) .*multipv (\d+) score .* pv /)
      if (!match) return
      const [, d, rank] = match
      if (+rank === 1 || depth !== +d) {
        current = []
        depth = +d
      }
      if (/\b(upperbound|lowerbound)\b/.test(line) || +rank !== current.length + 1) return
      current.push(line)
      if (current.length === count) complete = current.slice()
    },
    result: () => (complete.length ? complete : current),
  }
}
