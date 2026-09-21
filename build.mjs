import { build } from 'vite'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
const out = 'dist'
await build({
  publicDir: false,
  build: {
    outDir: out,
    rollupOptions: {
      output: {
        manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom/client'] },
      },
      onwarn(warning, defaultHandler) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.id?.includes('lucide-react'))
          return
        defaultHandler(warning)
      },
    },
  },
})
for (const asset of ['simplefish-worker.js', 'simplefish-compat.js', 'simplefish.wasm', 'teavm.js', 'Apache-2.0.txt'])
  await copyFile('engine/web/' + asset, out + '/' + asset)
const credits = [
  'SimpleFish third-party notices',
  'TeaVM 0.12.3 · Copyright 2024 Alexey Andreev · Apache 2.0 (Apache-2.0.txt) · https://teavm.org/',
  'Cburnett pieces by Colin M.L. Burnett, via Chessground. Source and licensing: https://github.com/lichess-org/chessground',
]
for (const name of [
  'chess.js',
  '@lichess-org/chessground',
  'lucide-react',
  'react',
  'react-dom',
  '@supabase/supabase-js',
  '@fontsource-variable/inter',
]) {
  credits.push(name, await readFile('node_modules/' + name + '/LICENSE', 'utf8'))
}
await writeFile(out + '/notices.txt', credits.join('\n\n'))
