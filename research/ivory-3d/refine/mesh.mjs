import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export const base = 'source.glb'
export function open(filename) {
  const file = fs.readFileSync(filename)
  if (filename === base)
    assert.equal(
      createHash('sha256').update(file).digest('hex'),
      '94a1fda619f7d6a336d27aeff3957fa28122eec3ee6fac4192867743593761f4',
      'Unexpected input mesh',
    )
  const n = file.readUInt32LE(12),
    json = JSON.parse(file.toString('utf8', 20, 20 + n)),
    bin = file.subarray(28 + n)
  function get(i, C = Uint8Array) {
    const v = json.bufferViews[i]
    return new C(bin.buffer, bin.byteOffset + v.byteOffset, v.byteLength / C.BYTES_PER_ELEMENT)
  }
  const face = json.meshes[0].primitives[3]
  const att = (k, C = Float32Array) =>
    get(json.accessors[k === 'index' ? face.indices : face.attributes[k]].bufferView, C)
  return {
    json,
    bin,
    get,
    p: att('POSITION'),
    uv: att('TEXCOORD_0'),
    norm: att('NORMAL'),
    index: att('index', Uint32Array),
    color: att('COLOR_0', Uint8Array),
  }
}
export const size = 2048
export function decode(src) {
  return execFileSync(
    'ffmpeg',
    ['-loglevel', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { input: src, maxBuffer: 16777216 },
  )
}
const c = Math.cos(0.228),
  s = Math.sin(0.228)
export function local(m, i) {
  const x = m.p[i * 3] * 3150 + 29.2,
    y = (1.077 - m.p[i * 3 + 1]) * 3150 + 7
  return [x * c - y * s, y * c + x * s, m.p[i * 3 + 2] * 3150]
}
export function atlas(m, visit) {
  const { index, uv } = m
  const points = Array.from({ length: m.p.length / 3 }, (_, i) => local(m, i))
  for (let j = 0; j < index.length; j += 3) {
    const a = index[j],
      b = index[j + 1],
      d = index[j + 2]
    const [ax, ay, bx, by, dx, dy] = [a, b, d].flatMap((i) => [
      uv[2 * i] * size - 0.5,
      uv[2 * i + 1] * size - 0.5,
    ])
    const l = bx - ax,
      t = by - ay,
      r = dy - ay,
      h = dx - ax,
      det = l * r - t * h
    if (Math.abs(det) < 1e-6) continue
    const p = points[a],
      q = points[b],
      s = points[d]
    for (let y = Math.ceil(Math.min(ay, by, dy)); y <= Math.max(ay, by, dy); y++)
      for (let x = Math.ceil(Math.min(ax, bx, dx)); x <= Math.max(ax, bx, dx); x++) {
        const v = ((x - ax) * r - (y - ay) * h) / det,
          f = ((y - ay) * l - (x - ax) * t) / det,
          u = 1 - v - f
        if (Math.min(u, v, f) < -1e-7) continue
        visit(
          x + size * y,
          p[0] * u + q[0] * v + s[0] * f,
          p[1] * u + q[1] * v + s[1] * f,
          p[2] * u + q[2] * v + s[2] * f,
        )
      }
  }
}
