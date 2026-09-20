import { withDeadline } from './deadline'
import { useEffect, useState, useRef } from 'react'
import type { Move } from 'chess.js'
import { eligible, probeMove } from './tablebase'

export function TablebaseCheck({ move }: { move: Move }) {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  if (!eligible(move.after)) return null
  async function check() {
    controller.current?.abort()
    const abort = new AbortController()
    controller.current = abort
    setText('')
    setLoading(true)
    try {
      const result = await withDeadline(12000, (signal) => probeMove(move, signal), abort.signal)
      if (!abort.signal.aborted)
        setText(result ?? 'No conclusive result for this position and fifty-move count.')
    } catch {
      if (!abort.signal.aborted) setText('Could not reach the tablebase. Try again later.')
    } finally {
      if (!abort.signal.aborted) setLoading(false)
    }
  }
  return (
    <aside className="tablebase" aria-live="polite">
      {text.startsWith('Could not') ? (
        <>
          <button className="outline" onClick={check}>
            Retry tablebase
          </button>
          <small>{text}</small>
        </>
      ) : text ? (
        <>
          <strong>Lichess tablebase</strong> {text}{' '}
          <small>
            Engine grades are search estimates. The tablebase assumes perfect play and no
            previous repetition.
          </small>
        </>
      ) : (
        <>
          <button disabled={loading} className="outline" onClick={check}>
            {loading ? 'Checking…' : 'Check tablebase'}
          </button>
          <small>Sends one position to Lichess.</small>
        </>
      )}
    </aside>
  )
}
