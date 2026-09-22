import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
const directory = 'supabase/local/'
const envFile = directory + '.env'
const marker = directory + 'enabled'
if (!existsSync(envFile))
  writeFileSync(envFile, 'LOCAL_JWT_SECRET=' + randomBytes(48).toString('hex') + '\n', {
    mode: 0o600,
  })
function compose(args, input, quiet = false) {
  return execFileSync(
    'docker',
    ['compose', '--env-file', envFile, '-f', directory + 'compose.yaml', ...args],
    { input, encoding: 'utf8', stdio: ['pipe', quiet ? 'pipe' : 'inherit', 'inherit'] },
  )
}
if (process.argv.includes('--stop')) {
  compose(['down'])
  rmSync(marker, { force: true })
  process.exit()
}
for (const file of ['init.sql', 'gateway.conf']) chmodSync(directory + file, 0o644)
compose(['up', '-d'])
const sql = ['exec', '-T', 'db', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At']
for (let count = 0; count < 60; count++) {
  const response = await fetch('http://127.0.0.1:54321/auth/v1/health').catch(() => null)
  if (!response?.ok) {
    await wait(1000)
    continue
  }
  const state = compose(
    sql,
    "select to_regclass('auth.users') is not null, to_regclass('public.games') is not null;",
    true,
  ).trim()
  if (state.startsWith('t|')) {
    if (state.endsWith('|f'))
      compose(sql, readFileSync('supabase/migrations/202612230001_games.sql'))
    compose(sql, "notify pgrst, 'reload schema';")
      writeFileSync(marker, 'Local development only\n')
      console.log('Supabase Auth and PostgreSQL ready. Start the Java app with npm start.')
      process.exit()
  }
  await wait(1000)
}
throw Error('Local database setup timed out. Check docker compose logs.')
