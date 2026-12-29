import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { sculpt } from './sculpt.mjs'
import { open, base, output, atlas, decode, local, size as D } from './model.mjs'
const mesh = open(base),
  { json, bin, get, p, norm, index, color } = mesh
const { abs, min, max, round, exp, hypot } = Math
const clamp = (x) => min(1, max(0, x))
function ss(low, high, x) {
  const t = clamp((x - low) / (high - low))
  return t * t * (3 - 2 * t)
}
const blend = (a, b, t) => a + (b - a) * t
const mark = (x, y, xc, yc, r) => ss(0.49, 1.6, ((x - xc) ** 2 + (y - yc) ** 2) / (r * r))
// Fixed in object space, with full exclusion zones for the eyelid, brows, nostrils, lips and beauty marks.
function skin(x, y, z) {
  const a = abs(x)
  let w = ss(65, 97, z) * ss(127, 88, a) * ss(201, 174, y) * ss(-78, -51, y)
  if (!w) return 0
  const orbit = ss(18, 35, a) * ss(106, 85, a) * ss(-55, -39, y) * ss(30, 12, y)
  const lips = ss(65, 44, a) * ss(101, 112, y) * ss(156, 142, y)
  const ala = ss(35, 20, a) * ss(65, 78, y) * ss(101, 89, y)
  const bridge = ss(32, 10, a) * ss(12, 32, y) * ss(81, 64, y)
  w *= (1 - orbit) * (1 - lips) * (1 - ala) * (1 - 0.09 * bridge)
  if (y < 80)
    w *= mark(x, y, 95.9, 32, 2.9) * mark(x, y, -66.85, 64.3, 1.12) * mark(x, y, -89.35, 43.6, 2.55)
  return w
}
const original = decode(get(14)),
  baked = Buffer.from(original)
const weight = new Float32Array(D * D),
  chart = new Uint8Array(D * D),
  active = []
const fill = new Float32Array(D * D)
atlas(mesh, (k, x, y, z) => {
  chart[k] = 1
  const a = abs(x)
  const falloff = (u, v) => exp(-u * u - v * v)
  const tear = 5.8 * falloff((a - 51) / 29, (y - 22) / 11) * ss(12, 19, y)
  const shadow = 6.3 * falloff(x / 27, (y - 152) / 8.5) * ss(143, 150, y)
  const ala = 3.3 * falloff((a - 32) / 14, (y - 68) / 16) * ss(19, 27, a)
  fill[k] = (tear + shadow + ala) * ss(90, 113, z) * ss(103, 154, original[k * 3 + 1])
  const w = skin(x, y, z) * ss(88, 145, original[k * 3 + 1])
  if (w > 0) {
    weight[k] = w
    active.push(k)
  }
})
// Multiscale, range-aware diffusion on the face atlas. Only sample the same
// skin region. Limit influence from deep shadows and UV island boundaries.
const src = Float32Array.from(original),
  next = src.slice()
const offsets = []
for (let y = -2; y <= 2; y++)
  for (let x = -2; x <= 2; x++)
    offsets.push([x + y * D, [1, 4, 6, 4, 1][y + 2] * [1, 4, 6, 4, 1][x + 2]])
let input = src,
  out = next
for (const [step, sigma, amount] of [
  [1, 24, 0.91],
  [2, 20, 0.88],
  [4, 14, 0.84],
  [8, 10, 0.67],
  [12, 8, 0.38],
  [19, 6, 0.23],
]) {
  const inv = 1 / (2 * sigma * sigma)
  for (const i of active) {
    const k = 3 * i,
      r = input[k],
      g = input[k + 1],
      b = input[k + 2]
    let R = 0,
      G = 0,
      B = 0,
      sum = 0
    for (let j = 0; j < offsets.length; j++) {
      const [o, w] = offsets[j],
        u = i + o * step
      if (!weight[u]) continue
      const q = u * 3,
        rr = input[q],
        gg = input[q + 1],
        bb = input[q + 2]
      const t =
        w *
        exp(-inv * (0.23 * (r - rr) ** 2 + 0.54 * (g - gg) ** 2 + 0.23 * (b - bb) ** 2)) *
        min(1, 3 * weight[u])
      R += rr * t
      G += gg * t
      B += bb * t
      sum += t
    }
    out[k] = blend(r, R / sum, amount)
    out[k + 1] = blend(g, G / sum, amount)
    out[k + 2] = blend(b, B / sum, amount)
  }
  ;[input, out] = [out, input]
}
let edited = 0
for (const i of active) {
  const k = i * 3
  const protection = ss(46, 25, abs(original[k + 1] - input[k + 1]))
  // Retain a fine, continuous skin texture even in bright light.
  const t = 0.875 * weight[i] * protection
  for (let c = 0; c < 3; c++)
    baked[k + c] = min(
      255,
      round(blend(original[k + c], input[k + c], t) + fill[i] * (c === 0 ? 0.73 : 1)),
    )
  if (original[k + 1] !== baked[k + 1]) edited++
}
// Propagate only the correction into unused UV gutters for mip filtering.
for (let r = 1; r <= 6; r++)
  for (let i = D; i < D * D - D; i++) {
    if (chart[i]) continue
    let j =
      chart[i - 1] === r
        ? i - 1
        : chart[i + 1] === r
          ? i + 1
          : chart[i - D] === r
            ? i - D
            : chart[i + D] === r
              ? i + D
              : -1
    if (j < 0) continue
    chart[i] = r + 1
    for (let c = 0; c < 3; c++)
      baked[3 * i + c] = max(
        0,
        min(255, original[3 * i + c] + baked[3 * j + c] - original[3 * j + c]),
      )
  }
console.log({ active: active.length, edited })
sculpt(mesh)
// Relax the transported normals while pinning open boundaries and creases.
const verts = [],
  weld = new Map(),
  ids = []
for (let i = 0; i < p.length / 3; i++) {
  const key = p.subarray(i * 3, i * 3 + 3).join()
  if (!weld.has(key)) {
    const pos = local(mesh, i),
      n = Array.from(norm.subarray(i * 3, i * 3 + 3))
    weld.set(key, verts.length)
    verts.push({ pos, n, shade: n, adj: new Set(), w: skin(...pos), copies: [] })
  }
  ids.push(weld.get(key))
  verts[ids[i]].copies.push(i)
}
const edges = new Map()
for (let i = 0; i < index.length; i += 3)
  for (let j = 0; j < 3; j++) {
    const a = ids[index[i + j]],
      b = ids[index[i + ((j + 1) % 3)]],
      k = min(a, b) * verts.length + max(a, b)
    edges.set(k, (edges.get(k) || 0) + 1)
    verts[a].adj.add(b)
    verts[b].adj.add(a)
  }
for (const [k, n] of edges)
  if (n !== 2) {
    const a = Math.floor(k / verts.length),
      b = k % verts.length
    verts[a].w = verts[b].w = 0
    for (const i of [a, b]) for (const j of verts[i].adj) verts[j].w = min(verts[j].w, 0.18)
  }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (v) => {
  const len = hypot(...v) || 1
  return v.map((x) => x / len)
}
for (const v of verts) {
  v.near = Array.from(v.adj, (j) => {
    const b = verts[j],
      l = hypot(...v.pos.map((x, q) => x - b.pos[q]))
    return [b, exp(-max(0, 1 - dot(v.n, b.n)) / 0.045) / max(1.3, l)]
  })
}
for (let pass = 0; pass < 16; pass++) {
  for (const v of verts)
    if (v.w > 0) {
      let sum = 0,
        n = [0, 0, 0]
      for (const [b, t] of v.near) {
        for (let q = 0; q < 3; q++) n[q] += t * b.shade[q]
        sum += t
      }
      if (sum < 1e-8) continue
      v.next = unit(v.shade.map((x, q) => blend(x, n[q] / sum, 0.62)))
    }
  for (const v of verts) if (v.next) v.shade = v.next
}
let peak = 0,
  changed = 0
for (const v of verts)
  if (v.w > 0) {
    const delta = Math.acos(min(1, dot(v.n, v.shade))),
      mix = v.w * min(0.87, 0.12 / (delta || 1e-9))
    const n = unit(v.n.map((x, q) => blend(x, v.shade[q], mix)))
    for (const i of v.copies) norm.set(n, i * 3)
    changed++
    peak = max(peak, (Math.acos(min(1, dot(v.n, n))) * 180) / Math.PI)
  }
// A narrow fold sits underneath the lower lip. Blend the shading across
// the two banks using position in the tilted head frame, not UV distance.
const bank = verts.filter(({ pos: [x, y, z] }) => abs(x) < 51 && y > 131 && y < 182 && z > 103)
const donors = bank
  .filter((v) => norm[v.copies[0] * 3 + 2] > 0.7 && color[v.copies[0] * 4] > 238)
  .map(({ copies: [i], pos }) => [pos, ...norm.slice(i * 3, i * 3 + 3)])
for (const v of bank) {
  const [x, y, z] = v.pos
  const u = y - 156 + 0.0062 * x * x
  const w = ss(43, 21, abs(x)) * ss(14, 3, abs(u)) * ss(138, 148, y)
  if (!w) continue
  let avg = [0, 0, 0]
  for (const [[X, Y, Z], nx, ny, nz] of donors) {
    const dist = (x - X) ** 2 + (y - Y) ** 2 + 0.3 * (z - Z) ** 2
    const t = exp(-dist / 75)
    avg[0] += t * nx
    avg[1] += t * ny
    avg[2] += t * nz
  }
  const n = unit(avg)
  for (const i of v.copies) {
    const current = Array.from(norm.subarray(i * 3, i * 3 + 3))
    const turn = Math.acos(min(1, max(-1, dot(current, n))))
    const mix = w * min(1, 0.28 / (turn || 1))
    norm.set(unit(current.map((a, j) => blend(a, n[j], mix))), i * 3)
    for (let j = 4 * i; j < 4 * i + 3; j++) color[j] = round(blend(color[j], max(color[j], 249), w))
  }
}
const acc = json.accessors[json.meshes[0].primitives[3].attributes.NORMAL]
for (let q = 0; q < 3; q++) {
  const arr = norm.filter((_, i) => i % 3 === q)
  acc.min[q] = min(...arr)
  acc.max[q] = max(...arr)
}
console.log({ changed, peak })
const packed = execFileSync(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-f',
    'rawvideo',
    '-s',
    D + 'x' + D,
    '-pix_fmt',
    'rgb24',
    '-i',
    'pipe:0',
    '-frames:v',
    '1',
    '-c:v',
    'png',
    '-compression_level',
    '8',
    '-f',
    'image2pipe',
    'pipe:1',
  ],
  { input: baked, maxBuffer: 16777216 },
)
const view = json.bufferViews[14]
assert(packed.length < view.byteLength)
get(14).fill(0)
get(14).set(packed)
view.byteLength = packed.length
assert(decode(get(14)).equals(baked))
json.nodes[0].name = 'Ivory - V3.7'
json.asset.generator = 'Ivory / V3.7 profile refinement'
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
console.log(output, packed.length)
