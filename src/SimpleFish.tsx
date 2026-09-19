import { evaluationScores } from './evaluation'
import { pawnScore, type Line } from './game'
import { factors as names } from './counterfactual'
import { useState, useEffect } from 'react'
import type { Move } from 'chess.js'

import { cache, fishSearch, type FishLine } from './fish'
// Key every result by the full history. Two identical diagrams can have
// different repetition claims and different fifty-move counters.
export function useSimpleFish(
  history: Move[],
  fen: string,
  enabled: boolean,
  attempt: number,
  playing = false,
): { lines?: FishLine[]; error?: string } {
  const key = (playing ? 'p' : 'a') + history.map((m) => m.lan).join(' ')
  const [result, set] = useState<{
    key: string
    lines?: FishLine[]
    error?: string
    attempt: number
  }>()
  useEffect(() => {
    if (!enabled || cache.has(key)) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fishSearch(history, fen, controller.signal, playing ? 'p' : 'a')
        .then((lines) => {
          if (!controller.signal.aborted) set({ key, lines, attempt })
        })
        .catch(() => {
          if (!controller.signal.aborted)
            set({
              key,
              error: playing
                ? 'Could not calculate a reply.'
                : 'SimpleFish could not finish. Try again.',
              attempt,
            })
        })
    }, 100)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, fen, enabled, attempt, playing])
  const cached = cache.get(key)
  return cached
    ? { lines: cached }
    : result?.key === key && result.attempt === attempt
      ? result
      : {}
}

export function EngineCheck({ line }: { line: Line }) {
  const scores = evaluationScores(line)
  if (!scores) return null
  const { tempo, snapshot, adjustment, terms } = scores
  return (
    <div className="engineCheck">
      <details key={line.pv[0].before}>
        <summary>
          Inside SimpleFish <span>Overall {line.depth ? line.score : 'Pending'}</span>
        </summary>
        <dl className="scoreSummary">
          <div>
            <dt>Overall evaluation</dt>
            <dd>{line.depth ? line.score : 'Pending'}</dd>
          </div>
          <div>
            <dt>Static evaluation</dt>
            <dd>{pawnScore(snapshot)}</dd>
          </div>
          <div>
            <dt>Search adjustment</dt>
            <dd>{adjustment === undefined ? '—' : pawnScore(adjustment)}</dd>
          </div>
        </dl>
        <details className="staticFactors">
          <summary>Static factors</summary>
          <dl>
            {terms.map((v, i) => (
              <div key={i}>
                <dt>{names[i]}</dt>
                <dd>{pawnScore(v)}</dd>
              </div>
            ))}
            <div>
              <dt>Side to move</dt>
              <dd>{pawnScore(tempo)}</dd>
            </div>
            <div>
              <dt>Static evaluation</dt>
              <dd>{pawnScore(snapshot)}</dd>
            </div>
          </dl>
        </details>
      </details>
    </div>
  )
}
