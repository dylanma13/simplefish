// Extract the unmodified Emscripten factory from the pinned distribution.
// The bundled launcher expects a Node CLI or browser Worker. Here we pass
// the WASM bytes explicitly so no runtime-specific file loader is needed.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const base = 'node_modules/stockfish/bin/stockfish-18-lite-single'
const source = await readFile(base + '.js', 'utf8')
const digest = createHash('sha256')
  .update(await readFile(base + '.wasm'))
  .digest('hex')
const start = source.indexOf('function t(){function e(e)')
const end = source.indexOf('function o(e){if(c.ccall')
if (
  start < 0 ||
  end <= start ||
  digest !== 'a8fbc05ec6920b56d7485826dcb02c5ffd2826bcbf751cf973046f237a9096f1'
)
  throw Error('Unknown engine build. Review the adapter before upgrading.')
const dir = 'supabase/functions/verify-move/'
await writeFile(
  dir + 'factory.js',
  source.slice(0, source.indexOf('!function()')) +
    '\n// Server-only adapter. The upstream CLI and Worker launchers are omitted.\n' +
    'export const digest=' +
    JSON.stringify(digest) +
    ';\n' +
    'export async function load(wasmBinary){const process=undefined,global=undefined,module=undefined,exports=undefined;\n' +
    source.slice(start, end) +
    '\nconst engine = await t()({wasmBinary,listener:()=>{}});\n' +
    'while(engine._isReady && !engine._isReady()) await new Promise(r=>setTimeout(r,5));\nreturn engine;\n}\n',
)
await writeFile(
  dir + 'check.js',
  (await readFile('verifier/check.mjs', 'utf8'))
    .replace("from 'chess.js'", "from 'npm:chess.js@1.4.0'")
    .replace('./quality.mjs', './quality.js'),
)
await writeFile(dir + 'quality.js', await readFile('verifier/quality.mjs', 'utf8'))
