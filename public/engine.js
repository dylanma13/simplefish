// Static deployments use a dedicated browser worker. The Java edition uses
// the original loopback service for interactive searches.
let worker
let pending = Promise.resolve()

function run(position, fast) {
  return new Promise((resolve, reject) => {
    const result = new Map()
    function fail() {
      clearTimeout(timer)
      worker?.terminate()
      worker = null
      reject(Error('Stockfish could not analyze this position. Try again.'))
    }
    const timer = setTimeout(fail, 30000)
    const fresh = !worker
    worker ??= new Worker('/stockfish-18-lite-single.js')
    worker.onerror = fail
    worker.onmessage = ({ data }) => {
      const line = String(data)
      if (line === 'uciok') {
        worker.postMessage('setoption name MultiPV value 3')
        worker.postMessage('isready')
      }
      if (line === 'readyok') {
        worker.postMessage('ucinewgame')
        worker.postMessage('position ' + position)
        worker.postMessage(fast ? 'go depth 10 movetime 450' : 'go depth 14 movetime 1800')
      }
      const rank = line.match(/^info depth \d+ .*multipv (\d+) score .* pv /)
      if (rank) result.set(Number(rank[1]), line)
      if (line.startsWith('bestmove')) {
        clearTimeout(timer)
        worker.onmessage = null
        if (!result.size) return fail()
        resolve(Array.from(result.values()).join('\n'))
      }
    }
    worker.postMessage(fresh ? 'uci' : 'isready')
  })
}

export function evaluate(moves, fast = false, fen = null) {
  if (!fast && !fen && document.querySelector('meta[name="java"]')) {
    return fetch('/analysis', { method: 'POST', body: moves }).then((response) => {
      if (!response.ok) throw Error('Local engine unavailable')
      return response.text()
    })
  }
  const position = fen ? 'fen ' + fen : 'startpos moves ' + moves
  const job = pending.then(() => run(position, fast))
  pending = job.catch(() => {})
  return job
}
