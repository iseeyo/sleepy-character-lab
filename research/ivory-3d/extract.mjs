import { writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { filename, readPayload } from './asset.mjs'

const out = process.argv[2] ?? filename
writeFileSync(out, gunzipSync(readPayload()), { flag: 'wx' })
console.log('Exported', out)
