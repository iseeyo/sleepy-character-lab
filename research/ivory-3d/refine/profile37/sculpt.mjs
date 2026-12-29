import { local, group } from './model.mjs'
import assert from 'node:assert/strict'
const { min, max, cos, sin, hypot, abs, exp } = Math
const c = cos(0.228),
  s = sin(0.228)
const smooth = (l, r, x) => {
  const t = min(1, max(0, (x - l) / (r - l)))
  return t * t * (3 - 2 * t)
}
const bell = (u, v) => exp(-u * u - v * v)

// Head-local units. The two near-profile Tripo views show a much gentler
// bridge, but the frontal eye spacing and the chin line must stay Ivory's.
// Restrict the change to one continuous, monotone depth transform. Apply it
// to every material in the region, so close contacts follow the same field.
export function shape(x, y, z) {
  if (y <= -26 || y >= 206 || abs(x) >= 111 || z <= 78 || z >= 214) return 0
  const a = abs(x),
    w =
      smooth(-26, -4, y) *
      smooth(206, 177, y) *
      smooth(111, 77, a) *
      smooth(78, 110, z) *
      smooth(214, 183, z)
  // Interpolate between a filled radix and a softer, shorter tip. The nasal
  // base follows the upper lip to maintain the fold beneath the columella.
  const mid = x + 3.6 * smooth(0, 34, y)
  const upper = 3.55 * bell(mid / 25, (y - 1) / 25)
  const lower = -3.3 * bell(mid / 23, (y - 65) / 25)
  const tip = 0.52 * bell(mid / 16, (y - 53) / 12)
  const sidewall = 1.42 * bell((a - 22) / 16, (y - 36) / 26)
  // Softer orbital rim, concentrated on the right turn. Retain the eyelid arc.
  const orbit = (x < 0 ? 3.15 : 2.32) * bell((a - 41) / 32, (y - 9) / 29) * smooth(0, 26, a)
  const cheek = (x < 0 ? 2.9 : 1.95) * bell((a - 51) / 33, (y - 45) / 37) * smooth(0, 28, a)
  const temple = 1.2 * bell((a - 68) / 25, (y - 17) / 42)
  const mouth = (-3.65 - 0.86 * smooth(110, 139, y)) * smooth(74, 103, y) * smooth(69, 22, a)
  const chin =
    (-0.88 * smooth(146, 179, y) + 1.1 * bell(x / 27, (y - 155) / 14)) * smooth(66, 26, a)
  const d = w * (upper + lower + tip + sidewall + orbit + cheek + temple + mouth + chin)
  // Restrict the medial lash root and its host triangles to the same affine
  // transform. Fade into the broader displacement outside this contact.
  const t =
    smooth(19, 34, a) *
    smooth(106, 95, a) *
    smooth(-26, -14, y) *
    smooth(18, 3, y) *
    smooth(91, 104, z) *
    smooth(170, 150, z)
  const lid =
    x < 0 ? 2.8 + 0.044 * (60 - a) + 0.073 * (y + 3) : 2.19 + 0.034 * (60 - a) + 0.06 * (y + 3)
  return d + (lid - d) * t
}

export function sculpt(mesh) {
  const h = 0.04
  for (const id of [0, 2, 3, 4]) {
    const { p, norm, color } = group(mesh, id)
    let changed = 0,
      peak = 0,
      minScale = 1
    for (let i = 0; i < p.length; i += 3) {
      if (
        p[i + 1] < 1.005 ||
        p[i + 1] > 1.105 ||
        p[i + 2] < 0.024 ||
        p[i + 2] > 0.069 ||
        abs(p[i]) > 0.05
      )
        continue
      const [x, y, z] = local({ p }, i / 3)
      const d = shape(x, y, z)
      if (!d) continue
      const dx = (shape(x + h, y, z) - shape(x - h, y, z)) / (2 * h)
      const dy = (shape(x, y + h, z) - shape(x, y - h, z)) / (2 * h)
      const scale = 1 + (shape(x, y, z + h) - shape(x, y, z - h)) / (2 * h)
      minScale = min(minScale, scale)
      const nz = norm[i + 2] / scale
      const nx = norm[i] - nz * (dx * c + dy * s)
      const ny = norm[i + 1] - nz * (dx * s - dy * c)
      const len = hypot(nx, ny, nz)
      norm[i] = nx / len
      norm[i + 1] = ny / len
      norm[i + 2] = nz / len
      p[i + 2] += d / 3150
      ++changed
      peak = max(peak, abs(d))
      if (id !== 3) continue
      // Lift only baked shadow on skin. Keep the eyes, lip line and nostrils.
      const a = abs(x)
      const orbit = 0.53 * bell((a - 31) / 33, (y - 15) / 25)
      const cheek = 0.34 * bell((a - 49) / 33, (y - 44) / 30)
      const wing = 0.3 * bell((a - 24) / 20, (y - 70) / 24)
      const mouth = 0.18 * bell((a - 46) / 23, (y - 118) / 18)
      const lid = smooth(25, 40, a) * smooth(98, 79, a) * smooth(21, 6, y) * smooth(-27, -14, y)
      const w =
        min(0.53, orbit + cheek + wing + mouth) *
        (1 - lid) *
        smooth(-34, -4, y) *
        smooth(104, 78, a) *
        smooth(80, 109, z)
      for (let j = (i / 3) * 4; j < (i / 3) * 4 + 3; j++)
        color[j] += Math.round(w * max(0, 246 - color[j]))
    }
    console.log({ id, changed, peak, minScale })
    assert(minScale > 0.78 && peak < 5.5)
    for (const [k, arr] of [
      ['POSITION', p],
      ['NORMAL', norm],
    ]) {
      const att = mesh.json.accessors[mesh.json.meshes[0].primitives[id].attributes[k]]
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < arr.length; i++) {
        const q = i % 3
        lo[q] = min(lo[q], arr[i])
        hi[q] = max(hi[q], arr[i])
      }
      att.min = lo
      att.max = hi
    }
  }
}
