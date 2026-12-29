// Reproduce the last sculpt pass only when the exact input mesh is supplied.
// This is optional. The web viewer always loads the finished geometry.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { verify } from './asset.mjs'
const [input, output] = process.argv.slice(2)
if (!input || !output) throw Error('Usage: node sculpt.mjs input.glb output.glb')
const src = fs.readFileSync(input)
if (
  createHash('sha256').update(src).digest('hex') !==
  '40ecd1d4d328a2ab2e055b59e0d8af09a7c37e74e79b8d7a811722b196287238'
) {
  throw Error('The input must be the exact pre-sculpt mesh. Do not reapply to the finished model.')
}
const n = src.readUInt32LE(12),
  g = JSON.parse(src.toString('utf8', 20, 20 + n))
function read(i, C = Uint8Array) {
  const v = g.bufferViews[i]
  return new C(src.buffer, src.byteOffset + 28 + n + v.byteOffset, v.byteLength / C.BYTES_PER_ELEMENT)
}
const { abs, exp, sin, cos, round, sqrt, min, max } = Math
const clamp = (t) => max(0, min(1, t)),
  byte = (t) => max(0, min(255, round(t))),
  mix = (a, b, t) => a + (b - a) * t
const ss = (a, b, x) => {
  let t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const gauss = (x, y, a, b, w, h) => exp(-(((x - a) / w) ** 2 + ((y - b) / h) ** 2))
const theta = 0.228,
  c = cos(theta),
  s = sin(theta)
const xyz = (x, y, z) => {
  let a = x * 3150 + 29.2,
    b = 7 + (1.077 - y) * 3150
  return [a * c - b * s, b * c + a * s, z * 3150]
}
const vec = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]
const unit = ([x, y, z]) => {
  const k = 1 / (sqrt(x * x + y * y + z * z) || 1)
  return [x * k, y * k, z * k]
}
const groups = g.meshes[0].primitives
const attr = (gp, key, C = Float32Array) =>
  read(g.accessors[key === 'indices' ? groups[gp].indices : groups[gp].attributes[key]].bufferView, C)
const p = attr(3, 'POSITION'),
  nv = p.length / 3
const points = Array.from({ length: nv }, (_, i) => xyz(...vec(p, i)))
// Head coordinates, negative x faces the camera in the right-facing view.
// Keep the frontal projection and UVs fixed. The only displaced coordinate is depth.
function correction(x, y, z) {
  const a = -x
  if (a < -26 || a > 102 || y < -39 || y > 52 || z < 78 || z > 173) return 0
  const w = ss(-26, -5, a) * ss(102, 79, a) * ss(-39, -16, y) * ss(78, 104, z) * ss(173, 153, z)
  if (!w) return 0
  // The medial wall blends into a slightly fuller radix. Let the outer and
  // lower orbit catch up to the inner corner while preserving lid curvature.
  const orbit = gauss(a, y, 58, 4, 61, 38)
  const lower = gauss(a, y, 51, 26, 41, 16)
  const tear = gauss(a, y, 31, 11, 20, 25)
  const fold = gauss(a, y, 43, -16, 23, 11)
  const outer = gauss(a, y, 76, 1, 22, 28)
  const lash = gauss(a, y, 53, -15, 19, 10)
  const shell =
    (5.87 * orbit +
      3.46 * lower +
      2.7 * tear +
      1.86 * fold +
      1.37 * outer -
      1.24 * lash -
      0.55 * gauss(a, y, 64, -3, 23, 10)) *
    ss(52, 25, y)
  // Fit the upper bridge along the actual yaw axis, fading to zero above the nasal tip.
  const v = y * c - x * s
  const arch =
    (6.1 + 0.43 * Math.tanh((x + 1) / 8) + 1.56 * ss(9, -9, v)) * ss(-33, -8, v) * ss(50, -7, v)
  return w * mix(shell, arch, ss(34, 6, a))
}
// Keep coincident body and face vertices welded. Lashes receive the identical field
// at their own coordinates, including the roots embedded in the upper lid.
const affected = new Set()
for (let i = 0; i < nv; i++) if (correction(...points[i])) affected.add(vec(p, i).join())
for (let gp of [3, 0, 2]) {
  const V = attr(gp, 'POSITION'),
    W = attr(gp, 'NORMAL'),
    colors = gp === 2 ? null : attr(gp, 'COLOR_0', Uint8Array)
  let changed = 0,
    peak = 0,
    minScale = 1
  for (let i = 0; i < V.length / 3; i++) {
    if (V[i * 3 + 1] < 1.035 || V[3 * i + 1] > 1.113 || V[3 * i + 2] < 0.025 || V[3 * i] > 0.004)
      continue
    const pt = vec(V, i),
      [x, y, z] = xyz(...pt)
    const d = correction(x, y, z)
    if (!d || (gp === 0 && !affected.has(pt.join()))) continue
    const h = 0.03
    const dx = (correction(x + h, y, z) - correction(x - h, y, z)) / (2 * h)
    const dy = (correction(x, y + h, z) - correction(x, y - h, z)) / (2 * h)
    const scale = 1 + (correction(x, y, z + h) - correction(x, y, z - h)) / (2 * h)
    minScale = min(minScale, scale)
    const [nx, ny, nz] = vec(W, i)
    // Inverse transpose of the depth warp in model coordinates.
    W.set(
      unit([nx - ((dx * c + dy * s) * nz) / scale, ny - ((dx * s - dy * c) * nz) / scale, nz / scale]),
      i * 3,
    )
    V[i * 3 + 2] += d / 3150
    if (colors) {
      // Ease only the baked occlusion directly under the brow and in the tear trough.
      const t = ss(0, 4, d) * (0.585 * gauss(-x, y, 32, 6, 21, 23) + 0.32 * gauss(-x, y, 60, -15, 23, 9))
      for (let q = 4 * i; q < 4 * i + 3; q++) colors[q] = byte(mix(colors[q], max(colors[q], 235), t))
    }
    changed++
    peak = max(peak, d)
  }
  console.log(gp, changed, 'max shift', peak.toFixed(3), 'min jacobian', minScale.toFixed(3))
  for (const key of ['POSITION', 'NORMAL']) {
    const A = attr(gp, key),
      acc = g.accessors[groups[gp].attributes[key]]
    acc.min = [Infinity, Infinity, Infinity]
    acc.max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < A.length; i++) {
      const j = i % 3
      acc.min[j] = min(acc.min[j], A[i])
      acc.max[j] = max(acc.max[j], A[i])
    }
  }
}
g.asset.generator = 'Ivory / V3.3 orbital contour'
g.nodes[0].name = 'Ivory - V3.3'
let js = Buffer.from(JSON.stringify(g))
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)])
const header = Buffer.from(src.subarray(0, 20))
header.writeUInt32LE(js.length, 12)
header.writeUInt32LE(src.length + js.length - n, 8)
const result = verify(Buffer.concat([header, js, src.subarray(20 + n)]))
fs.writeFileSync(output, result, { flag: 'wx' })
