import { open, group, frame, source, output } from './model.mjs'
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
const a = source(),
  b = open(output)
assert.equal(b.json.buffers[0].byteLength, b.bin.length)
assert.equal(fs.statSync(output).size, b.bin.length + 28 + fs.readFileSync(output).readUInt32LE(12))
const src = group(a, 0).p,
  out = group(b, 0).p
let moved = 0
for (let i = 0; i < src.length; i += 3) {
  if (src[i] === out[i] && src[i + 1] === out[i + 1] && src[i + 2] === out[i + 2]) continue
  const foot = +(src[i] > 0.03)
  const [x, y, z] = frame(foot).to(...src.subarray(i, i + 3).map((v) => 1000 * v))
  assert(y - 2.4 * foot < 30.501 && z > -28.01 && Math.abs(x) < 39.01 && z < 33)
  moved++
}
for (let i = 0; i < a.json.bufferViews.length; i++)
  if (i !== 1) {
    assert(Buffer.from(a.get(i)).equals(Buffer.from(b.get(i))), 'modified original buffer ' + i)
  }
assert.deepEqual(a.json.meshes[0].primitives, b.json.meshes[0].primitives.slice(0, 5))
console.log(
  moved,
  'forefoot vertices changed. All original texture, face, trim and other geometry data intact.',
)
const { p, norm } = group(b, 5),
  N = p.length / 3
let minNorm = Infinity
for (let i = 0; i < N; i++) {
  const length = Math.hypot(norm[3 * i], norm[3 * i + 1], norm[3 * i + 2])
  assert(Number.isFinite(length))
  minNorm = Math.min(length, minNorm)
}
console.log('minimum normal length', minNorm)
function parts(ids, closed) {
  const roots = new Map(),
    edges = new Map()
  function root(i) {
    if (!roots.has(i)) roots.set(i, i)
    while (i !== roots.get(i)) {
      roots.set(i, roots.get(roots.get(i)))
      i = roots.get(i)
    }
    return i
  }
  let count = 0,
    back = 0
  for (let k of ids) {
    const { index } = group(b, k)
    for (let j = 0; j < index.length; j += 3) {
      const x = index[j],
        y = index[j + 1],
        z = index[j + 2]
      assert(x < N && y < N && z < N)
      roots.set(root(x), root(y))
      roots.set(root(z), root(y))
      if (closed)
        for (let [l, r] of [
          [x, y],
          [y, z],
          [z, x],
        ]) {
          if (edges.has(r * N + l)) edges.delete(r * N + l)
          else {
            assert(!edges.has(l * N + r))
            edges.set(l * N + r, true)
          }
        }
      const u = p[3 * y] - p[3 * x],
        v = p[3 * y + 1] - p[3 * x + 1],
        w = p[3 * y + 2] - p[3 * x + 2]
      const h = p[3 * z] - p[3 * x],
        i = p[3 * z + 1] - p[3 * x + 1],
        l = p[3 * z + 2] - p[3 * x + 2]
      if (
        [x, y, z].reduce(
          (acc, q) =>
            acc +
            (v * l - w * i) * norm[3 * q] +
            (w * h - u * l) * norm[3 * q + 1] +
            (u * i - v * h) * norm[3 * q + 2],
          0,
        ) <= 0
      )
        back++
      count++
    }
  }
  console.log('groups', ids, 'triangles', count, 'flips', back, 'open edges', edges.size)
  if (closed) assert(!edges.size)
  const result = new Map()
  for (const i of roots.keys()) {
    const c = root(i)
    if (!result.has(c)) result.set(c, [])
    result.get(c).push(i)
  }
  return [...result.values()]
}
const ball = parts([10], true)
assert.equal(ball.length, 2)
assert(minNorm > 0.9999)
const nails = parts([6]),
  toes = parts([5, 6], true),
  beds = parts([7, 8], true)
assert.equal(nails.length, 10)
assert.equal(toes.length, 10)
assert.equal(beds.length, 2)
const nailid = new Map()
nails.forEach((g, k) => g.forEach((i) => nailid.set(i, k)))
for (let g of toes) {
  const n = new Set(g.map((i) => nailid.get(i)).filter((v) => v != null))
  assert.equal(n.size, 1)
}
console.log('10 connected nail plates, one per closed toe. Two closed soles.')
