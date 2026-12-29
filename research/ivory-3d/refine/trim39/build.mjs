import fs from 'node:fs'
import assert from 'node:assert/strict'
import { source, frame, group, centers, output } from './model.mjs'
const m = source(),
  { bin, json } = m
const { abs, max, min, floor, hypot } = Math
function smooth(a, b, x) {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const read = (p, i) => [1000 * p[3 * i], 1000 * p[3 * i + 1], 1000 * p[3 * i + 2]]
const write = (p, i, v) =>
  p.set(
    v.map((q) => q * 0.001),
    3 * i,
  )
const minus = (a, b) => a.map((v, k) => v - b[k])
const add = (a, b, t = 1) => a.map((v, k) => v + t * b[k])
const cross = ([a, b, c], [u, v, w]) => [b * w - c * v, c * u - a * w, a * v - b * u]
const dot = ([a, b, c], [u, v, w]) => a * u + b * v + c * w
const regions = [[0, 30, -10], [0, 30, -10], ...centers]
const frames = [frame(0), frame(1)]
function coord([x, y, z]) {
  if (y <= 100) {
    const id = +(x > 30)
    return [id, frames[id].to(x, y - 2.4 * id, z)]
  }
  return [2 + (x > 0), [x, y, z]]
}
const rest = (id, q) => (id >= 2 ? q : frames[id].from(q[0], q[1] + id * 2.4, q[2]))
// Use the actual locations of the pile roots as a deform mask. Smooth
// it in a metric grid so that the fused wrist, dress and ankle remain continuous.
const N = 76,
  D = 2.5,
  mid = N / 2
function mask(origin) {
  const samples = new Float32Array(N * N * N)
  const idx = (x, y, z) => x + N * (y + N * z)
  const grid = (p) => p.map((v, k) => mid + (v - origin[k]) / D)
  function seed(pos) {
    const [x, y, z] = grid(pos).map(Math.round)
    for (let k = -6; k <= 6; k++)
      for (let j = -6; j <= 6; j++)
        for (let i = -6; i <= 6; i++) {
          const l = idx(x + i, y + j, z + k)
          samples[l] = max(samples[l], smooth(6.4, 1.7, hypot(i, j, k)))
        }
  }
  function smoothMask() {
    const tmp = new Float32Array(samples.length)
    for (let pass = 0; pass < 3; pass++)
      for (const h of [1, N, N * N]) {
        for (let i = h * 2; i < tmp.length - h * 2; i++)
          tmp[i] =
            (samples[i - 2 * h] +
              4 * samples[i - h] +
              6 * samples[i] +
              4 * samples[i + h] +
              samples[i + 2 * h]) /
            16
        samples.set(tmp)
      }
  }
  function at(p) {
    const [x, y, z] = grid(p),
      u = floor(x),
      v = floor(y),
      w = floor(z)
    if (min(u, v, w) < 0 || max(u, v, w) >= N - 1) return 0
    const a = x - u,
      b = y - v,
      c = z - w,
      i = idx(u, v, w)
    function row(k) {
      return samples[k] * (1 - a) + samples[k + 1] * a
    }
    function plane(k) {
      return row(k) * (1 - b) + row(k + N) * b
    }
    return smooth(0.035, 0.82, plane(i) * (1 - c) + plane(i + N * N) * c)
  }
  return { seed, smoothMask, at }
}
const masks = regions.map(mask)
const trim = group(m, 1)
for (let i = 0; i < trim.p.length / 3; i += 7) {
  let [id, p] = coord(read(trim.p, i))
  masks[id].seed(p)
}
masks.forEach((v) => v.smoothMask())
function deform(id, q, lining = false, body = false) {
  let amount = lining ? 1 : masks[id].at(q)
  if (amount === 0) return q
  let [x, y, z] = q
  if (id >= 2) {
    let [u, v, w] = minus(q, centers[id - 2])
    const radial = (d) => d * 0.133 * smooth(9, 37, abs(d))
    const d = [radial(u), v * 0.131, radial(w)]
    // Keep the dress seam and the resting little finger out of the cuffs.
    if (id === 2) {
      amount *= 1 - smooth(-92, -66, x) * smooth(75, 46, z)
      if (body)
        amount *= 1 - smooth(740.15 + 4.35 * smooth(49, 58, z), 747.3, y) * smooth(32, 49, z)
      amount *= 1 - 0.57 * smooth(733, 758, y) * smooth(47, 17, z)
      const upper = smooth(702, 735, y) * smooth(38, 12, z)
      d[0] *= 1 - 0.76 * upper
      d[2] *= 1 - 0.91 * upper
    } else {
      amount *= 1 - smooth(86, 49, x) * smooth(61, 36, z)
    }
    // Horizontal forearm enters the right cuff at the inside edge.
    if (id === 3) {
      d[0] = u * 0.128
      d[1] *= 1 - 0.82 * smooth(-13, -34, u) * smooth(31, 18, abs(v))
      d[2] *= 1 - 0.78 * smooth(-13, -34, u) * smooth(33, 18, abs(w))
      const shoulder = smooth(777, 808, y) * smooth(75, 43, z)
      d[0] *= 1 - 0.86 * shoulder
      d[2] *= 1 - 0.98 * shoulder
    }
    return add(q, d, -amount)
  }
  // Pull the sides in and the crown down, but keep the leather rim and toe opening fixed.
  const rx = x - 1
  let dx = -rx * 0.134 * smooth(18, 43, abs(rx)) * smooth(7, 17, y)
  let dy = -0.173 * max(0, y - 25) * smooth(24, 37, y)
  let dz = -0.104 * (z + 10) * smooth(15, 34, y) * smooth(4, 19, abs(z + 10))
  if (lining) {
    dx *= smooth(10, 30, y)
    dy *= 0.5
    dz *= 0.425
  }
  return add(q, [dx, dy, dz], amount * smooth(6, 11, y))
}
const finite = (v) => v.every(Number.isFinite)
let minDet = 1,
  changed = [0, 0, 0, 0]
// Transport normals using the cofactor of the local derivative without
// recomputing the originals at UV boundaries.
function move(g, i, lining = false) {
  const { p, norm } = g,
    point = read(p, i)
  if (point[1] > 880 || (point[1] > 94 && point[1] < 607)) return
  const [id, q] = coord(point)
  const next = deform(id, q, lining, g === old)
  if (q === next || hypot(...minus(q, next)) < 1e-6) return
  function project(pos) {
    const u = id > 1 ? pos : frames[id].to(pos[0], pos[1] - 2.4 * id, pos[2])
    return rest(id, deform(id, u, lining, g === old))
  }
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  const [a, b, c] = axes.map((e) =>
    minus(project(add(point, e, 0.5)), project(add(point, e, -0.5))),
  )
  const x = cross(b, c),
    y = cross(c, a),
    z = cross(a, b)
  const det = dot(a, x)
  minDet = min(minDet, det)
  const n = read(norm, i)
  const v = x.map((k, j) => k * n[0] + y[j] * n[1] + z[j] * n[2])
  const l = hypot(...v)
  assert(l > 0 && finite(v))
  norm.set(
    v.map((t) => t / l),
    3 * i,
  )
  write(p, i, rest(id, next))
  changed[id]++
}
function shorten(g, first, count, scale) {
  const root = read(g.p, first)
  for (let j = first + 1; j < first + count; j++) {
    const p = read(g.p, j)
    write(g.p, j, add(root, minus(p, root), scale))
  }
}
const old = group(m, 0),
  pile = group(m, 9)
for (let i = 0; i < old.p.length / 3; i++) move(old, i)
for (let i = 0; i < trim.p.length / 3; i += 7) {
  for (let j = 0; j < 7; j++) move(trim, i + j)
  const root = read(trim.p, i)
  // Scale from the base triangle's center. Retain original strand width.
  const center = add(
    add(root, minus(read(trim.p, i + 1), root), 1 / 3),
    minus(read(trim.p, i + 2), root),
    1 / 3,
  )
  const midPos = read(trim.p, i + 3)
  const shift = minus(center, midPos)
  for (let j = 3; j < 6; j++) write(trim.p, i + j, add(read(trim.p, i + j), shift, 0.18))
  write(trim.p, i + 6, add(center, minus(read(trim.p, i + 6), center), 0.82))
}
const count = new Uint16Array(pile.p.length / 3)
for (const i of pile.index) count[i]++
for (let i = 0; i < count.length; i++) if (count[i]) move(pile, i, true)
for (let k = 0; k < pile.index.length; k += 3) {
  const i = pile.index[k]
  if (count[i] === 1) {
    assert(
      min(pile.index[k + 1], pile.index[k + 2]) === i + 1 &&
        max(pile.index[k + 2], pile.index[k + 1]) === i + 2,
    )
    shorten(pile, i, 3, 0.81)
  }
}
console.log('moved', changed, 'min Jacobian', minDet)
assert(minDet > 0.13)
for (const k of [0, 1, 9]) {
  const { p } = group(m, k),
    acc = json.accessors[json.meshes[0].primitives[k].attributes.POSITION]
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((v) => -v)
  for (let i = 0; i < p.length; i++) {
    const d = i % 3
    lo[d] = min(lo[d], p[i])
    hi[d] = max(hi[d], p[i])
  }
  acc.min = lo
  acc.max = hi
}
json.nodes[0].name = 'Ivory - V3.9'
json.asset.generator = 'Ivory / V3.9 fitted cuffs and soft shoe trim'
let meta = Buffer.from(JSON.stringify(json))
meta = Buffer.concat([meta, Buffer.alloc((4 - (meta.length % 4)) % 4, 32)])
const hdr = Buffer.alloc(20),
  chunk = Buffer.alloc(8)
hdr.write('glTF')
hdr.writeUInt32LE(2, 4)
hdr.writeUInt32LE(28 + meta.length + bin.length, 8)
hdr.writeUInt32LE(meta.length, 12)
hdr.write('JSON', 16)
chunk.writeUInt32LE(bin.length, 0)
chunk.write('BIN\0', 4)
fs.writeFileSync(output, Buffer.concat([hdr, meta, chunk, bin]))
