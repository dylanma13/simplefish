import { shieldOffer } from './kingAttack'
import { Compare } from './Compare'
import type { Review } from './lesson'
import { describeMove } from './describeMove'
import { useEffect, useMemo, useState } from 'react'
import { ScanSearch, Play } from 'lucide-react'
import { Chess, type Move } from 'chess.js'
import { color, notation, type Line } from './analysis'
import { defenses, contrast } from './depth'
import { fishSearch } from './fish'
import { findOffer } from './verdict'

const cache = new Map<string, Line[]>()
function remember(key: string, lines: Line[]) {
  if (cache.size >= 80) cache.delete(cache.keys().next().value!)
  cache.set(key, lines)
}
type Props = {
  play: (m: Move) => void
  explore: (reply?: Move) => void
  rankedMoves: Line[]
  responses?: Line[]
  review?: Review
  better?: Move
  game?: Move[]
  last?: boolean
  history: Move[]
  root: Move
  fallback: Move[]
  paused: boolean
}
export function MoveIdea({
  history,
  root,
  fallback,
  paused,
  play,
  explore,
  last,
  better,
  game,
  review,
  rankedMoves,
  responses,
}: Props) {
  const key = history.map((m) => m.lan).join(' ') + ' ' + root.lan
  const [loaded, setLoaded] = useState<{ key: string; lines: Line[] }>()
  const [picked, pick] = useState<{ key: string; index: number }>()
  const ranked = responses ?? (loaded?.key === key ? loaded.lines : cache.get(key))
  const offer = useMemo(
    () =>
      (review ? review.grade.offer : findOffer(root, new Chess(root.after), fallback)) ??
      shieldOffer(root),
    [review?.grade.offer, last, root, fallback],
  )
  const missing =
    offer && ranked?.length && !ranked.some((l) => l.pv[0].lan === offer.lan) ? offer : undefined
  const captureKey = key + '/' + missing?.lan
  const [extra, setExtra] = useState<{ key: string; line?: Line }>()
  const checked = extra?.key === captureKey ? extra : undefined
  const capture = checked?.line ?? cache.get(captureKey)?.[0]
  const lines = ranked && missing && capture ? [...ranked, capture] : ranked
  const index = picked?.key === key && lines?.[picked.index] ? picked.index : 0
  const line = lines?.[index]
  const pv = line?.pv ?? fallback
  useEffect(() => {
    if (paused || ranked || !fallback.length) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      fishSearch([...history, root], root.after, abort.signal)
        .then((data) => {
          if (abort.signal.aborted) return
          remember(key, data)
          setLoaded({ key, lines: data })
        })
        .catch(() => {
          if (!abort.signal.aborted) setLoaded({ key, lines: [] })
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [key, ranked, paused, history, root, fallback.length])
  // A losing capture often falls outside MultiPV. Search after it separately
  // without changing the ranking, score or evaluation of the game move.
  useEffect(() => {
    if (paused || !missing || capture || checked) return
    const abort = new AbortController()
    defenses([...history, root], abort.signal, missing)
      .then(([line]) => {
        if (abort.signal.aborted) return
        if (line) remember(captureKey, [line])
        setExtra({ key: captureKey, line })
      })
      .catch(() => {
        if (!abort.signal.aborted) setExtra({ key: captureKey })
      })
    return () => abort.abort()
  }, [paused, missing, capture, checked, history, root, captureKey])
  const accepted = offer && lines?.find((l) => l.pv[0].lan === offer.lan)
  const detail = useMemo(
    () => describeMove({ root, pv, game, offer, index, accepted: accepted?.pv, better, review }),
    [root, pv, game, offer, index, accepted, better, review],
  )
  const action = last ? pv[0] : root
  const diff =
    lines && line && index && !detail.sacrifice ? contrast(lines[0], line, line === capture) : ''
  return (
    <div className="inlineIdea">
      {pv[0] && (
        <div className="replyPicker">
          <small>{color(pv[0].color)}’s reply</small>
          {lines?.length ? (
            lines.map(({ pv: [move], score }, i) => (
              <button
                key={move.lan}
                title={
                  (i === 0 ? 'Best reply · ' : '') +
                  (move.lan === offer?.lan ? 'Accept the sacrifice · ' : '') +
                  score +
                  ' for White'
                }
                aria-pressed={i === index}
                onClick={() => pick({ key, index: i })}
              >
                {move.san}
              </button>
            ))
          ) : (
            <strong>{pv[0].san}</strong>
          )}
          {!lines && !paused && (
            <small className="searchNote" role="status">
              Checking replies…
            </small>
          )}
          {missing && !capture && !paused && (
            <small className="searchNote" role="status">
              {checked ? 'Could not verify ' + missing.san : 'Checking ' + missing.san + '…'}
            </small>
          )}
        </div>
      )}
      <div className="positional">
        <h3>{detail.title}</h3>
        <p>{detail.why}</p>
        {detail.follow && <p>{detail.follow}</p>}
        {diff && <p>{diff}</p>}
      </div>
      {pv.length > 0 && (
        <div className="variation">
          <small>
            {index === 0
              ? 'Best reply'
              : line === accepted
                ? 'Sacrifice accepted'
                : 'Alternative reply'}
            {line ? ' · ' + 'Depth ' + line.depth + ' · ' + line.score + ' for White' : ''}
          </small>
          {notation(pv, 8)}
        </div>
      )}
      {!index && (
        <Compare key={key} root={root} lines={rankedMoves} after={review?.after} why={detail.why} />
      )}
      <div className="candidateActions">
        <button className="outline expandIdea" onClick={() => explore(line?.pv[0])}>
          <ScanSearch />
          Explore replies
        </button>
        {action && (
          <button className="primary" onClick={() => play(action)}>
            <Play size={15} fill="currentColor" />
            Play {action.san}
          </button>
        )}
      </div>
    </div>
  )
}
