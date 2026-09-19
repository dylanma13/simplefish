import { useMemo, useState } from 'react'
import type { Move } from 'chess.js'
import { color, notation, type Line } from './game'
import { comparison } from './counterfactual'

export function Compare({
  root,
  lines,
  after,
  why,
}: {
  root: Move
  lines: Line[]
  after?: Line
  why?: string
}) {
  const [choice, select] = useState('')
  const data = useMemo(() => comparison(root, lines, after, choice), [root, lines, after, choice])
  if (!data) return null
  const { alt, alternatives, sequence, score, delta, main, second, explanation } = data
  const side = color(root.color)
  const summary =
    delta === undefined
      ? undefined
      : Math.abs(delta) < 20
        ? 'The two moves are close in this search.'
        : `${score.engine ?? 'The analysis'} favors ${delta > 0 ? root.san : alt.pv[0].san} by ${(Math.abs(delta) / 100).toFixed(2)} pawns.`
  const example = main ?? second
  const pair: [Move[], Line][] = [
    [sequence, score],
    [alt.pv, alt],
  ]
  const path = main ? sequence : alt.pv
  return (
    <section className="compareLine" aria-label="Move comparison">
      <div className="compareHeader">
        <strong>Compare {root.san} with</strong>
        {alternatives.map((l) => (
          <button key={l.pv[0].lan} aria-pressed={l === alt} onClick={() => select(l.pv[0].lan)}>
            {l.pv[0].san}
          </button>
        ))}
      </div>
      {explanation && !why?.includes(explanation) && <p>{explanation}</p>}
      {summary && <p>{summary}</p>}
      {example && (
        <div className="factor">
          <strong>
            {example.factor} for {side} · {example.change} after {path[0].san}
          </strong>
          {example.fact !== explanation && <p>{example.fact}</p>}
          <small>
            SimpleFish’s static evaluation of this factor alone, in pawns relative to the starting
            diagram.
            {example.later && path[1]
              ? ` After ${path[1].san} the change is ${example.later}.`
              : ''}
          </small>
        </div>
      )}
      <small>
        {score.engine ?? 'SimpleFish'} · {data.sameDepth ? 'Same search' : 'Separate searches'} ·
        Scores for White
      </small>
      {pair.map(([pv, line]) => (
        <div className="compareRow" key={pv[0].lan}>
          <span>{notation(pv, 5)}</span>
          <b>{line.score}</b>
        </div>
      ))}
    </section>
  )
}
