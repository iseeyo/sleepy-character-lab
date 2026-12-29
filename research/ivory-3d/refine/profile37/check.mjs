import { base, output, open, group, decode, atlas, size as D } from './model.mjs'
import assert from 'node:assert/strict'
const a = open(base),
  b = open(output)
assert.deepEqual(a.json.meshes, b.json.meshes)
assert.deepEqual(a.json.materials, b.json.materials)
assert.equal(a.bin.length, b.bin.length)
assert.deepEqual(a.json.images, b.json.images)
assert.equal(a.json.bufferViews.length, b.json.bufferViews.length)
let count = 0
for (let i = 0; i < a.json.bufferViews.length; i++) {
  const before = a.json.bufferViews[i],
    after = b.json.bufferViews[i]
  assert.equal(before.byteOffset, after.byteOffset)
  if (i !== 14) assert.deepEqual(before, after)
  if ([1, 3, 11, 12, 14, 17, 18, 21, 22, 26].includes(i)) continue
  assert(Buffer.from(a.get(i)).equals(Buffer.from(b.get(i))))
  count++
}
for (const [j, mesh] of a.json.meshes[0].primitives.entries()) {
  const { p } = group(a, j),
    { p: q } = group(b, j)
  let peak = 0
  for (let i = 0; i < p.length; i += 3) {
    assert(p[i] === q[i] && p[i + 1] === q[i + 1])
    if (p[i + 2] !== q[i + 2]) assert(p[i + 1] > 1.005 && p[i + 2] > 0.024 && Math.abs(p[i]) < 0.05)
    peak = Math.max(peak, 3150 * Math.abs(p[i + 2] - q[i + 2]))
  }
  assert(peak < 5.5)
  for (const id of [mesh.indices, mesh.attributes.TEXCOORD_0].filter((x) => x !== undefined)) {
    const k = a.json.accessors[id].bufferView
    assert(Buffer.from(a.get(k)).equals(Buffer.from(b.get(k))))
  }
}
const m = decode(a.get(14)),
  n = decode(b.get(14))
const regions = {}
let bad = 0,
  angle = 0
const marks = [
  [95.9, 32, 1.9],
  [-66.85, 64.3, 0.73],
  [-89.35, 43.6, 1.7],
]
const protectedPixels = marks.map(() => 0)
for (let i = 0; i < b.norm.length; i += 3) {
  const x = b.norm[i],
    y = b.norm[i + 1],
    z = b.norm[i + 2]
  assert(Math.abs(Math.hypot(x, y, z) - 1) < 1e-5)
  const d = a.norm[i] * x + a.norm[i + 1] * y + a.norm[i + 2] * z
  angle = Math.max(angle, (Math.acos(Math.min(d, 1)) * 180) / Math.PI)
}
assert(angle < 27)
atlas(a, (i, x, y, z) => {
  const k = 3 * i,
    t = Math.abs(x)
  const mark = marks.findIndex(([a, b, r]) => (x - a) ** 2 + (y - b) ** 2 < r * r)
  if (mark >= 0) protectedPixels[mark]++
  if (
    (t > 37 && t < 82 && y > -25 && y < 12) ||
    (y >= 115 && y <= 140 && t < 39) ||
    (t <= 18 && y >= 79 && y <= 88) ||
    mark >= 0
  ) {
    if (m[k] !== n[k] || m[k + 1] !== n[k + 1] || m[k + 2] !== n[k + 2]) bad++
  }
  const label =
    Math.hypot(x - 55.5, y - 52) < 4
      ? 'highlight'
      : t > 44 && t < 85 && y > 39 && y < 90
        ? 'cheeks'
        : t < 10 && y > 30 && y < 62
          ? 'nose'
          : t < 24 && y > 158 && y < 182
            ? 'chin'
            : null
  if (!label) return
  const r = (regions[label] ??= { count: 0, old: 0, fresh: 0, bias: 0 })
  const rms = (arr) =>
    (arr[k + 1] - 0.25 * (arr[k - 2] + arr[k + 4] + arr[k + 1 - 3 * D] + arr[k + 1 + 3 * D])) ** 2
  r.old += rms(m)
  r.fresh += rms(n)
  r.bias += n[k + 1] - m[k + 1]
  r.count++
})
for (const [name, r] of Object.entries(regions)) {
  console.log(name, {
    rmsBefore: Math.sqrt(r.old / r.count),
    rmsAfter: Math.sqrt(r.fresh / r.count),
    shift: r.bias / r.count,
  })
  assert(r.old > r.fresh)
  assert(Math.abs(r.bias / r.count) < 0.5)
}
console.log({ sameViews: count, angle, bad, protectedPixels })
assert(protectedPixels.every((n) => n > 0))
assert(regions.highlight.fresh < regions.highlight.old * 0.25)
assert.equal(bad, 0)
