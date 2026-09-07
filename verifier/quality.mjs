// Only coarse move quality leaves this process. No search results, scores,
// rankings or moves are serialized in the HTTP response.
export function quality(before, after, played) {
  if (!before.length || !after.length) throw Error('Incomplete verification')
  const best = before[0]
  const candidate = before.find((t) => t.move === played)
  const reply = after[0]
  if (reply.mate && reply.value > 0) return best.mate && best.value < 0 ? 'lost' : 'allows-mate'
  if (reply.mate && reply.value < 0) return 'winning'
  if (best.mate && best.value > 0 && !candidate?.mate) return 'missed-mate'
  const chances = (v) => (v.mate ? Number(v.value > 0) : 1 / (1 + Math.exp(-0.00368208 * v.value)))
  // Scores from this private UCI stream are relative to the player to move.
  const p = 1 - chances(reply)
  const observed = candidate && !candidate.mate ? chances(candidate) : p
  const loss = chances(best) - observed
  if (loss > 0.2) return 'blunder'
  if (loss > 0.1) return 'mistake'
  if (loss > 0.05) return 'inaccuracy'
  if (loss > 0.02 || p < 0.45 || chances(best) - p > 0.05) return 'playable'
  return 'sound'
}
