import { load, digest } from './factory.js'
import { verifier } from './check.js'

// No database access, no user identifiers. Permit the existing private
// study site. Require both gateway JWT validation and a current user
// validated by Auth. A publishable key alone cannot start a search.
const origin =
  Deno.env.get('SIMPLEFISH_ORIGIN') ?? 'https://knightwise-chess-study.cr-ai-2130.chatgpt.site'
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'text/plain; charset=utf-8',
}
const reply = (s: string, status = 200) => new Response(s, { headers, status })
const urls = [
  'https://unpkg.com/stockfish@18.0.8/bin/stockfish-18-lite-single.wasm',
  'https://esm.sh/stockfish@18.0.8/bin/stockfish-18-lite-single.wasm',
]

async function start() {
  for (const url of urls) {
    try {
      // Fetch only a fixed, version-pinned engine asset. Never send game
      // histories, account credentials or request headers to a CDN.
      const r = await fetch(url, { signal: AbortSignal.timeout(3500) })
      if (!r.ok) continue
      const bytes = await r.arrayBuffer()
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      if (Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join('') !== digest) continue
      return await verifier(await load(new Uint8Array(bytes)), 'depth 13 nodes 50000 movetime 480')
    } catch {
      /* retry from the second pinned mirror */
    }
  }
  throw Error('Could not load verifier')
}

let active: ReturnType<typeof start> | undefined
let inFlight = 0
Deno.serve(async (req) => {
  if (req.headers.get('origin') !== origin) return reply('Forbidden', 403)
  if (req.method === 'OPTIONS') return reply('')
  if (req.method !== 'POST') return reply('Method not allowed', 405)
  const key =
    JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default ??
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  if (!key || req.headers.get('apikey') !== key) return reply('Unauthorized', 401)
  const authorization = req.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return reply('Unauthorized', 401)
  const user = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { apikey: key, authorization },
    signal: AbortSignal.timeout(3000),
  })
  if (!user.ok) return reply('Unauthorized', 401)
  const account = await user.json()
  if (!account.id || account.is_anonymous || account.role !== 'authenticated')
    return reply('Unauthorized', 401)
  const length = Number(req.headers.get('content-length'))
  if (!length || length > 4096) return reply('Invalid length', 400)
  if (inFlight >= 2) return reply('Busy', 429)
  const moves = await req.text()
  if (!moves || moves.length > 4096 || !/^[a-h1-8qnr ]+$/.test(moves)) return reply('Invalid', 400)
  inFlight++
  try {
    const check = await (active ??= start())
    const result = await check(moves)
    return result === 'invalid' ? reply('Invalid', 400) : reply(result)
  } catch {
    active = undefined
    return reply('Unavailable', 503)
  } finally {
    inFlight--
  }
})
