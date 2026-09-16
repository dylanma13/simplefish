import type { Move } from 'chess.js'
import { planFor } from './position'
import { mateExplanation } from './verdict'
import type { Idea } from './facts'

export function story(root: Move, replies: Move[], better?: Move): Idea {
  const plan = planFor([root, ...replies], 0)!
  const answer = replies[0]
  if (better && answer?.san.endsWith('#')) {
    return { title: plan.title, why: mateExplanation(root, answer, better) }
  }
  return plan.focus
}
