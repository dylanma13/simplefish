import { withDeadline } from './deadline'
import { parseLine, type Line } from './game'
import type { Move } from 'chess.js'
export type FishLine = Line & { terms: number[]; nodes: number; time: number }
export const cache = new Map<string, FishLine[]>()
let worker: Worker | undefined

function webSearch(moves: string, signal: AbortSignal, playing: boolean, review: boolean) {
  return new Promise<string>((resolve, reject) => {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
    const instance = (worker ??= new Worker('/simplefish-worker.js'))
    function cleanup() {
      instance.onmessage = null
      instance.onerror = null
      signal.removeEventListener('abort', fail)
    }
    function fail() {
      cleanup()
      instance.terminate()
      if (worker === instance) worker = undefined
      reject(Error('Browser engine unavailable'))
    }
    signal.addEventListener('abort', fail, { once: true })
    instance.onerror = fail
    instance.onmessage = ({ data }) => {
      if (!data.text) return fail()
      cleanup()
      resolve(data.text)
    }
    instance.postMessage({ moves, playing, review })
  })
}
async function compute(key: string, fen: string, signal: AbortSignal, playing: boolean) {
  const moves = key.slice(1)
  let output: string
  if (document.querySelector('meta[name="java"]')) {
    const response = await fetch(playing ? '/play' : key[0] === 'r' ? '/review' : '/simplefish', {
      method: 'POST',
      body: moves,
      signal,
    })
    if (!response.ok) throw Error('Java engine unavailable')
    output = await response.text()
  } else output = await webSearch(moves, signal, playing, key[0] === 'r')
  const lines = output
    .trim()
    .split('\n')
    .map((raw) => parseFishLine(raw, fen))
  if (cache.size >= 320) cache.delete(cache.keys().next().value!)
  if (!playing) cache.set(key, lines)
  return lines
}

export function parseFishLine(raw: string, fen: string): FishLine {
  const [info, ...chunks] = raw.split(' | ')
  const values = chunks.map((chunk) => chunk.split(' ').map(Number))
  const nodes = Number(info.match(/ nodes (\d+)/)?.[1])
  const time = Number(info.match(/ time (\d+)/)?.[1])
  if (
    !nodes ||
    !time ||
    values.length < 2 ||
    values.some((v) => (v.length !== 6 && v.length !== 7) || !v.every(Number.isFinite))
  )
    throw Error('Incomplete SimpleFish analysis')
  const [terms, beforeTerms, replyTerms] = values
  return {
    ...parseLine(info, fen, 48),
    engine: 'SimpleFish',
    terms,
    beforeTerms,
    replyTerms,
    nodes,
    time,
  }
}

// Serialize searches: the worker has one search stack.
let queue = Promise.resolve()
export function fishSearch(
  history: Move[],
  fen: string,
  signal?: AbortSignal,
  mode: 'a' | 'p' | 'r' = 'a',
) {
  const key = mode + history.map((m) => m.lan).join(' ')
  const job = queue.then(() => {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    return cache.get(key) ?? withDeadline(
      12000,
      (deadline) => compute(key, fen, deadline, mode === 'p'),
      signal,
    )
  })
  queue = job.then(
    () => {},
    () => {},
  )
  return job
}
