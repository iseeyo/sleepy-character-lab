import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

export const filename = 'Ivory-Refined-V3.9.glb'
export const page = new URL('./Ivory-V3.9.html', import.meta.url)
export const tag = '<script type="application/octet-stream" id="model">'
export const digest = '8bd5615a7d91c77af2446b0d8181c7397a6c8d8cea7a7935f5a5af65d6ca4d2f'

export function verify(model) {
  assert.equal(model.toString('ascii', 0, 4), 'glTF')
  assert.equal(model.readUInt32LE(4), 2)
  assert.equal(model.readUInt32LE(8), model.length)
  assert.equal(
    createHash('sha256').update(model).digest('hex'),
    digest,
    'Expected the approved Ivory V3.9 model',
  )
  return model
}

// Reuse the approved compressed stream when rebuilding the viewer in a fresh checkout.
export function readPayload(html = readFileSync(page, 'utf8')) {
  const start = html.indexOf(tag)
  assert(start >= 0 && start === html.lastIndexOf(tag), 'Expected one embedded model')
  const end = html.indexOf('</script>', start)
  assert(end > start)
  const payload = Buffer.from(html.slice(start + tag.length, end), 'base64')
  verify(gunzipSync(payload))
  return payload
}
