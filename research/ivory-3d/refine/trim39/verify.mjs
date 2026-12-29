import { open, output, group, source, frame } from './model.mjs'
import assert from 'node:assert/strict'
const m = source(),
  b = open(output),
  changed = new Set()
for (const id of [0, 1, 9]) {
  const g = b.json.meshes[0].primitives[id]
  for (const key of ['POSITION', 'NORMAL'])
    changed.add(b.json.accessors[g.attributes[key]].bufferView)
}
assert.deepEqual(m.json.meshes, b.json.meshes)
assert.deepEqual(m.json.materials, b.json.materials)
for (let i = 0; i < m.json.bufferViews.length; i++)
  if (!changed.has(i)) assert(Buffer.from(m.get(i)).equals(Buffer.from(b.get(i))))
for (const id of [5, 6, 7, 8, 10]) {
  const g = group(m, id),
    h = group(b, id)
  for (const i of g.index)
    for (let j = i * 3; j < i * 3 + 3; j++) assert(g.p[j] === h.p[j] && g.norm[j] === h.norm[j])
}
for (const id of [0, 1, 9]) {
  const a = group(m, id),
    d = group(b, id)
  let maxMove = 0,
    maxStretch = 1,
    hand = 0
  for (let j = 0; j < a.p.length; j += 3) {
    const dist = Math.hypot(a.p[j] - d.p[j], a.p[j + 1] - d.p[j + 1], a.p[j + 2] - d.p[j + 2]) * 1e3
    if (dist === 0) continue
    assert(d.p[j + 1] < 0.88)
    assert(Math.abs(Math.hypot(...d.norm.subarray(j, j + 3)) - 1) < 1e-4)
    if (id === 0 && a.p[j] < -0.066 && a.p[j + 1] >= 0.7473 && a.p[j + 2] > 0.049) hand++
    maxMove = Math.max(maxMove, dist)
  }
  for (let j = 0; j < a.index.length; j += 3) {
    for (let k = 0; k < 3; k++) {
      const i = a.index[j + k] * 3,
        l = a.index[j + ((k + 1) % 3)] * 3
      if (a.p[i] === d.p[i] && a.p[l] === d.p[l]) continue
      const len = (p) => Math.hypot(p[i] - p[l], p[i + 1] - p[l + 1], p[i + 2] - p[l + 2])
      if (len(a.p) > 0.00003) maxStretch = Math.max(maxStretch, len(d.p) / len(a.p))
    }
  }
  console.log({ id, maxMove, maxStretch, hand })
  assert.equal(hand, 0)
}
function ext(model) {
  const boxes = [[], [], [], []],
    { p } = group(model, 1)
  for (let i = 0; i < p.length; i += 3) {
    const v = Array.from(p.subarray(i, i + 3), (k) => k * 1e3)
    const id = v[1] > 500 ? 2 + (v[0] > 0) : +(v[0] > 30)
    boxes[id].push(id > 1 ? v : frame(id).to(...v))
  }
  return boxes.map((l) =>
    [0, 1, 2].map((i) => {
      let v = l.map((a) => a[i])
      return Math.max(...v) - Math.min(...v)
    }),
  )
}
const before = ext(m),
  after = ext(b)
before.forEach((row, i) =>
  console.log(
    'trim',
    i,
    'size reduction %',
    row.map((v, k) => (100 - (100 * after[i][k]) / v).toFixed(1)),
  ),
)
console.log('All protected meshes and textures identical')
