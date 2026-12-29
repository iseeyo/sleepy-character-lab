import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { page, readPayload, filename } from './asset.mjs'

const html = readFileSync(page, 'utf8')

test('the offline page carries exactly one verified, self-contained V3.9 GLB', () => {
  const glb = gunzipSync(readPayload(html))
  const length = glb.readUInt32LE(12)
  const model = JSON.parse(glb.toString('utf8', 20, 20 + length))
  assert.equal(model.nodes[0].name, 'Ivory - V3.9')
  assert.equal(model.buffers.length, 1)
  assert.equal(model.buffers[0].byteLength, glb.length - 28 - length)
  assert.equal(model.buffers[0].uri, undefined)
  assert(model.images.every((image) => Number.isInteger(image.bufferView) && !image.uri))
  assert.equal((html.match(/type="application\/octet-stream"/g) || []).length, 1)
  assert(!html.includes('originalDelta'))
  assert(html.includes(filename))
})

test('viewer has no comparison controls or external scripts', () => {
  const ui = html.slice(0, html.indexOf('<script'))
  assert.doesNotMatch(ui, /data-mode|切换版本|并排对比|id="cap[AB]"/)
  assert.doesNotMatch(html, /<script[^>]+src=/i)
  for (const yaw of [-90, -70, -45, 0, 45, 70, 90]) assert(ui.includes('data-dir="' + yaw + '"'))
  for (const shot of [
    'all',
    'portrait',
    'face',
    'detail',
    'eyes',
    'nose',
    'mouth',
    'cuff',
    'feet',
    'near',
    'far',
    'back',
  ])
    assert(ui.includes('data-shot="' + shot + '"'))
})
