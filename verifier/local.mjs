import { createInterface } from 'node:readline'
import { readFile } from 'node:fs/promises'
import { load } from '../supabase/functions/verify-move/factory.js'
import { verifier } from './check.mjs'

const binary = await readFile('node_modules/stockfish/bin/stockfish-18-lite-single.wasm')
const check = await verifier(await load(binary), 'depth 14 movetime 1600')
for await (const moves of createInterface({ input: process.stdin })) {
  try {
    console.log(await check(moves))
  } catch (err) {
    console.error(err)
    console.log('unavailable')
  }
}
