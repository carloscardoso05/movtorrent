import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const source = resolve(root, 'node_modules/webtorrent/dist/webtorrent.min.js')
const target = resolve(root, 'src/vendor/webtorrent.min.js')

mkdirSync(dirname(target), { recursive: true })
copyFileSync(source, target)
console.log('vendor: src/vendor/webtorrent.min.js')
