import { build } from 'esbuild'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { page, readPayload, tag, verify } from './asset.mjs'

const input = process.argv[2]
const payload = input ? gzipSync(verify(readFileSync(input)), { level: 3 }) : readPayload()
const dir = fileURLToPath(new URL('.', import.meta.url))
const {
  outputFiles: [bundle],
} = await build({
  absWorkingDir: dir,
  entryPoints: ['viewer.js'],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  charset: 'utf8',
  banner: { js: '/*\n' + readFileSync(dir + 'node_modules/three/LICENSE', 'utf8') + '*/' },
})
const html = readFileSync(dir + 'viewer.html', 'utf8')
  .replace('__MAIN__', () => bundle.text.replace(/<\/script/gi, '<\\/script'))
  .replace('__DATA__', () => tag + payload.toString('base64') + '</script>')
readPayload(html)
const temp = fileURLToPath(page) + '.tmp'
writeFileSync(temp, html)
renameSync(temp, page)
console.log('Ivory V3.9', Buffer.byteLength(html), 'bytes')
