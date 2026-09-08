import { readdirSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const files = (dir) =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.java') && file !== 'Browser.java')
    .map((file) => dir + '/' + file)
mkdirSync('engine/out', { recursive: true })
execFileSync(
  'java',
  [
    'com.sun.tools.javac.Main',
    '-encoding',
    'UTF-8',
    '-d',
    'engine/out',
    'Server.java',
    ...files('engine/src/main/java/simplefish'),
    ...files('engine/tests'),
  ],
  { stdio: 'inherit' },
)
