import { Compare } from './Compare'
import { useMemo } from 'react'
import type { Chess, Move } from 'chess.js'
import { ChevronRight } from 'lucide-react'
import { type Line, color, notation } from './analysis'
import { planFor, overview } from './position'

type Props = {
  step: number
  jump: (i: number) => void
  game: Chess
  lines: Line[]
  index: number
  select: (i: number) => void
  explore: (move: Move) => void
}
export function Plans({ step, jump, game, lines, index, select, explore }: Props) {
  const { pv } = lines[index] ?? lines[0]
  const best = lines[0].pv[0]
  const summary = useMemo(() => overview(game, best), [game, best])
  const plans = useMemo(() => [planFor(pv, 0), planFor(pv, 1)], [pv])

  return (
    <div className="ideas">
      <h2>Position overview</h2>
      <p>{summary}</p>
      <div className="options" role="group" aria-label="Compare plans">
        {lines.map(({ pv: [move], score }, i) => (
          <button key={move.lan} aria-pressed={i === index} onClick={() => select(i)}>
            <strong>{move.san}</strong>
            <small>{score}</small>
          </button>
        ))}
      </div>
      {plans.map(
        (plan, i) =>
          plan && (
            <section className="plan" key={i}>
              <div className="row">
                <h3>
                  <i className={'playerColor ' + pv[i].color} />
                  Plan for {color(pv[i].color)}
                </h3>
                <small>
                  {i ? 'Against ' + pv[0].san + ' · ' : ''}
                  {notation([pv[i]])}
                </small>
              </div>
              <h4>{plan.title}</h4>
              <p>{plan.detail}</p>
            </section>
          ),
      )}
      {lines[0].engine === 'SimpleFish' && (
        <Compare key={pv[0].before + pv[0].lan} root={pv[0]} lines={lines} />
      )}
      <div className="replay">
        <div className="row">
          <small>One possible continuation</small>
          {step > 0 ? (
            <button onClick={() => jump(0)}>Back to position</button>
          ) : (
            <small>Click to replay</small>
          )}
        </div>
        {pv.map((m, i) => (
          <button
            key={i}
            aria-current={step === i + 1}
            title={'View after ' + notation([m])}
            onClick={() => jump(step === i + 1 ? 0 : i + 1)}
          >
            {m.color === 'w' || !i ? notation([m]) : m.san}
          </button>
        ))}
      </div>
      <button className="outline" onClick={() => explore(pv[0])}>
        Explore {pv[0].san}
        <ChevronRight />
      </button>
    </div>
  )
}
