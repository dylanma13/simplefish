// Run with deno run --allow-env --allow-read --node-modules-dir=manual verifier/edge-test.ts
// Only Auth and the pinned asset fetch are substituted. No live credentials
// or deployed backend are used by this test.
import { strict as assert } from 'node:assert'
const origin = 'https://example.test'
Deno.env.set('SUPABASE_URL', origin)
Deno.env.set('SIMPLEFISH_ORIGIN', origin)
Deno.env.set('SUPABASE_PUBLISHABLE_KEYS', JSON.stringify({ default: 'client-test' }))
let handler: (r: Request) => Promise<Response>
Deno.serve = ((cb: typeof handler) => {
  handler = cb
}) as unknown as typeof Deno.serve
let assets = 0
globalThis.fetch = async (input, init) => {
  if (input === origin + '/auth/v1/user') {
    const token = new Headers(init?.headers).get('authorization')
    if (token === 'Bearer guest')
      return Response.json({ id: 'guest', is_anonymous: true, role: 'authenticated' })
    if (token === 'Bearer user') return Response.json({ id: 'user', role: 'authenticated' })
    return new Response(null, { status: 401 })
  }
  assert.match(
    String(input),
    /^https:\/\/(unpkg.com|esm.sh)\/stockfish@18\.0\.8\/bin\/stockfish-18-lite-single.wasm$/,
  )
  assert.equal(init?.headers, undefined)
  assets++
  return new Response(
    await Deno.readFile('node_modules/stockfish/bin/stockfish-18-lite-single.wasm'),
  )
}
await import('../supabase/functions/verify-move/index.ts')
async function call(moves: string, user = 'user', site = origin) {
  const headers = {
    'content-length': String(moves.length),
    origin: site,
    apikey: 'client-test',
    authorization: 'Bearer ' + user,
  }
  const res = await handler(new Request(origin, { method: 'POST', headers, body: moves }))
  return [res.status, await res.text()]
}
assert.equal((await call('e2e4', 'unknown'))[0], 401)
assert.equal((await call('e2e4', 'guest'))[0], 401)
assert.equal((await call('e2e4', 'user', 'https://invalid.test'))[0], 403)
assert.equal((await call('e2e4\nquit'))[0], 400)
assert.equal(assets, 0)
assert.deepEqual(await call('f2f3 e7e5 g2g4'), [200, 'allows-mate'])
assert.deepEqual(await call('e2e4'), [200, 'sound'])
assert.equal((await call('e2e5'))[0], 400)
assert.equal(assets, 1)
console.log('Edge verifier passed. Auth responses mocked. Real WASM, no network calls.')
