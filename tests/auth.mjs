// Run only against the disposable local stack. No outbound email.
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const newClient = () =>
  createClient('http://127.0.0.1:54321', 'local-development', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
const a = newClient(),
  b = newClient(),
  guest = newClient()
async function account(client) {
  const credentials = { email: randomUUID() + '@example.com', password: randomUUID() }
  const { data, error } = await client.auth.signUp(credentials)
  assert.ifError(error)
  assert.ok(data.session)
  return { id: data.user.id, credentials }
}
const one = await account(a),
  two = await account(b)
const game = { title: 'Test game', pgn: '1. e4 e5', user_id: one.id, summary: [] }
const conflict = { onConflict: 'user_id,fingerprint' }
const insert = await a.from('games').upsert(game, conflict).select().single()
assert.ifError(insert.error)
const update = await a
  .from('games')
  .upsert({ ...game, title: 'Updated game' }, conflict)
  .select()
  .single()
assert.ifError(update.error)
assert.equal(update.data.id, insert.data.id)
assert.equal(update.data.title, 'Updated game')
assert.ok((await guest.from('games').select()).error)
assert.ok((await b.from('games').insert(game)).error)
assert.ok((await a.from('games').update({ user_id: two.id }).eq('id', insert.data.id)).error)
for (const action of [
  b.from('games').select(),
  b.from('games').update({ title: 'other' }).eq('id', insert.data.id).select(),
  b.from('games').delete().eq('id', insert.data.id).select(),
]) {
  const { data, error } = await action
  assert.ifError(error)
  assert.deepEqual(data, [])
}
assert.ifError((await a.auth.signOut()).error)
assert.ifError((await a.auth.signInWithPassword(one.credentials)).error)
assert.equal((await a.from('games').select().single()).data.title, 'Updated game')
assert.equal((await a.from('games').delete().eq('id', insert.data.id).select()).data.length, 1)
console.log('PASS signup, login, logout, save, resave, delete, guest and cross-account isolation')
