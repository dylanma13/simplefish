import type { Line } from './game'

// Java's classic evaluation includes a 12 cp tempo bonus. The NNUE
// adjustment is already relative to that baseline. All terms are white POV.
export function evaluationScores(line: Line) {
  const first = line.pv[0],
    terms = line.beforeTerms
  if (!first || !terms?.length || !terms.every(Number.isInteger)) return
  const tempo = first.color === 'w' ? 12 : -12
  const snapshot = terms.reduce((total, value) => total + value, tempo)
  const adjustment = line.type === 'cp' && line.depth > 0 ? line.amount - snapshot : undefined
  return { snapshot, adjustment, tempo, terms }
}
