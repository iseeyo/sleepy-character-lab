import * as T from 'three'
import { source, output, frame, group } from './model.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { sin, cos, PI, abs, min, max, sqrt, exp, pow } = Math
const sat = (x) => min(1, max(0, x)),
  mix = (a, b, t) => a + (b - a) * t
function sm(lo, hi, t) {
  t = sat((t - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}
const gauss = (x, s) => exp(-(x * x) / (s * s))
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t)),
  tint = (a, t) => a.map((v) => v * t)
const m = source(),
  { json, bin } = m,
  body = group(m, 0),
  { p } = body
const frames = [frame(0), frame(1)]
// Recess the fused toe box inside the slipper. Keep the arch, upper and heel.
let moved = 0
for (let i = 0; i < p.length; i += 3) {
  if (p[i + 1] > 0.033) continue
  const side = +(p[i] > 0.03),
    f = frames[side],
    dy = 2.4 * side
  let [x, Y, z] = f.to(p[i] * 1000, p[i + 1] * 1000, p[i + 2] * 1000)
  let y = Y - dy
  if (z < -28 || y >= 30.5 || abs(x) > 39) continue
  const k = sm(30.5, 19.8, y) * sm(39, 21, abs(x)),
    d = z + 28
  const depth = (d > 8 ? d - 4 : (d * d) / 16) * 0.68
  const w = sm(-28, -1, z) * sm(15, 6, y)
  const xyz = f.from(
    x * (1 - 0.185 * w - 0.115 * sm(-13, 9, z) * sm(24, 15, y) * (1 - sm(24, 34, abs(x)))),
    Y + 2.6 * w,
    z - k * depth,
  )
  p.set(
    xyz.map((v) => v * 0.001),
    i,
  )
  moved++
}
const bounds = (arr) => {
  const min = [Infinity, Infinity, Infinity],
    max = min.map((v) => -v)
  for (let i = 0; i < arr.length; i++) {
    const k = i % 3
    min[k] = Math.min(min[k], arr[i])
    max[k] = Math.max(max[k], arr[i])
  }
  return { min, max }
}
Object.assign(json.accessors[1], bounds(p))
const parts = [bin]
let offset = bin.length
function accessor(array, type, length, opts = {}) {
  const componentType =
    array instanceof Float32Array ? 5126 : array instanceof Uint32Array ? 5125 : 5121
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
  const bufferView =
    json.bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: bytes.length,
      target: type === 'SCALAR' ? 34963 : 34962,
    }) - 1
  parts.push(bytes)
  offset += bytes.length
  assert.equal(offset % 4, 0)
  return (
    json.accessors.push({
      bufferView,
      type,
      componentType,
      count: array.length / length,
      ...opts,
    }) - 1
  )
}
const material = (name, roughnessFactor, specularFactor, metallicFactor = 0) =>
  json.materials.push({
    name,
    pbrMetallicRoughness: { metallicFactor, roughnessFactor },
    extensions: { KHR_materials_specular: { specularFactor } },
  }) - 1
const skin = material('Ivory / toe pads', 0.56, 0.47),
  nail = material('Ivory / pearl shell enamel', 0.31, 0.69),
  sole = material('Ivory / cushioned satin footbed', 0.63, 0.41),
  piping = material('Ivory / piping', 0.39, 0.52, 0.12)
const fur = material('Ivory / short pile', 0.935, 0.69)
json.materials[fur].doubleSided = true
const instep = material('Ivory / forefoot', 0.59, 0.42)
const vertices = [],
  rgb = [],
  indices = new Map([
    [skin, []],
    [nail, []],
    [sole, []],
    [piping, []],
    [fur, []],
    [instep, []],
  ])
function point(s, x, y, z, color) {
  const pos = frames[s].from(x, y + 2.4 * s, z)
  vertices.push(...pos.map((v) => v * 0.001))
  rgb.push(
    ...color.map((v) =>
      Math.round(
        255 *
          T.ColorManagement.colorSpaceToWorking(new T.Color(sat(v / 255), 0, 0), T.SRGBColorSpace)
            .r,
      ),
    ),
    255,
  )
  return vertices.length / 3 - 1
}
function tri(s, mat, a, b, c) {
  if (a === b || a === c || b === c) return
  indices.get(mat).push(a, s ? c : b, s ? b : c)
}
function strip(s, mat, A, B) {
  assert.equal(A.length, B.length)
  for (let j = 0; j < A.length; j++) {
    let k = (j + 1) % A.length
    tri(s, mat, A[j], A[k], B[j])
    tri(s, mat, B[j], A[k], B[k])
  }
}
const centers = [-12.42, -0.25, 8.64, 16.28, 22.6],
  radii = [7.48, 4.55, 4.21, 3.35, 2.9]
const tips = [28.2, 26.4, 23.4, 19.1, 14.25],
  rise = [6.04, 4.97, 4.38, 4.16, 3.47],
  lengths = [9.43, 6.68, 5.53, 4.85, 3.91]
const shift = (s) => (s ? -2.65 : 0)
function floor(s, x, z) {
  return 8.35 + 0.35 * s + 0.6 * sm(9, -22, z) + 0.16 * (x / 26) ** 2
}
function digit(s, i) {
  const tip = tips[i] + s * [0.15, -0.22, 0.13, -0.16, 0.12][i],
    radius = radii[i],
    half = rise[i],
    len = lengths[i],
    zc = tip - len,
    cx = centers[i] + shift(s)
  const unit = radius / 7.1
  const slant = [-0.073, 0.062, 0.1, 0.183, 0.287][i] + s * [0.018, -0.025, 0.028, 0.033, 0.023][i]
  const start = [0.126, 0.246, 0.229, 0.28, 0.35][i],
    end = [1.052, 1.077, 1.097, 1.095, 1.07][i]
  const arc = (start + end) / 2,
    hw = [0.716, 0.68, 0.65, 0.632, 0.595][i],
    hl = (end - start) / 2
  // Each nail shares the contour of its own toe. Parameterize the distal pad
  // by longitude and latitude, using a ring grid across the lateral folds.
  function surface(X, Y, Z, H = 0, D = 4, A = 0, tail = 0) {
    const back = max(0, -Z),
      forward = max(0, Z)
    const z = zc + Z
    const joint = gauss(back - 4.7 * unit, 2.3 * unit) * sm(0, 3, back)
    const taper = 1 - 0.069 * gauss(back - 2.0 * unit, 1.6 * unit) * sm(0, 1.7 * unit, back)
    const width = radius * taper * (1 - 0.06 * sm(7, 21, back))
    const g = cx + X * width
    const x =
      g + (0.094 - 0.007 * g) * (z - 19) * sm(0, 15, z) + 0.24 * sm(-5, 3, z) - 0.42 * sm(19, 27, z)
    const padFlatten = (i === 0 ? 0.265 : 0.23) * half
    const elongate = 1 + 0.085 * joint + 0.49 * sm(3, 20, back)
    const high = half * elongate
    const ht = high - 0.38 + 0.64 * sm(3, 15, back) - 0.98 * (forward / len) ** 2 + 0.32 * Y ** 2
    let y =
      ht + high * Y - padFlatten * sm(0.19, -0.82, Y) + 0.32 * sm(0.03, 0.82, Y) * gauss(X, 0.87)
    y = 0.5 * (y + sqrt(y * y + 0.021)) - 0.015
    const top = sm(0.35, 0.9, Y),
      fold = back + unit * (0.43 * X + 0.6 * X ** 2)
    const crease =
      (gauss(fold - 3.45 * unit, 0.38 * unit) + 0.58 * gauss(fold - 4.5 * unit, 0.33 * unit)) * top
    y -= 0.078 * crease * sqrt(unit)
    const gap = 1 - sm(1.015, 1.05, D)
    const nailBed = 1 - sm(0.98, 1.019, D)
    const folds = gauss(D - 1.046, 0.039),
      edge = gauss(D - 1.134, 0.062)
    const h =
      (0.116 + 0.118 * (1 - min(D, 1) ** 2)) * (0.55 + 0.45 * unit) * gap +
      0.061 * edge -
      0.051 * folds
    // Offset along the ellipsoid normal. Flatten the transverse arch of the nail.
    const nx = X / width,
      ny = Y / high,
      nz = forward / (len * len),
      l = Math.hypot(nx, ny, nz) || 1
    const down = sm(0.06, 0.77, forward / len)
    const center = 1 - abs(X)
    let c = blend(
      [232, 182, 163],
      [224, 153, 138],
      0.38 * down + 0.285 * joint + 0.21 * (1 - center),
    )
    c = blend(c, [222, 139, 128], 0.26 * gauss(D - 1.15, 0.29))
    const blush = blend([225, 166, 160], [249, 218, 211], 0.54 + 0.45 * sm(start, end, A))
    const polished = blend(blush, [255, 247, 236], 0.695 * sm(end - 0.135, end - 0.042, A))
    c = blend(c, polished, nailBed)
    const root = 0.191 * sm(tip - 5, tip - 16, z) + 0.193 * sm(13, 2, z)
    const sideShadow =
      sm(0.52, 1, abs(X)) * ((X < 0 && i === 0) || (X > 0 && i === 4) ? 0.026 : 0.146)
    const ao =
      1 -
      root -
      sideShadow -
      0.228 * sm(3.2, 0.05, y) -
      0.088 * folds -
      0.053 * crease -
      0.09 * tail
    const color = tint(c, ao)
    return point(s, x + (h * nx) / l, floor(s, x, z) + y + (h * ny) / l, z + (h * nz) / l, color)
  }
  const N = i === 0 ? 32 : 24,
    M = N / 2,
    nh = N / 4
  const umax = 1.26,
    amax = 1.41
  const us = Array.from({ length: N + 1 }, (_, k) => mix(-umax, umax, k / N))
  for (let k = 1; k <= nh; k++) {
    const u = mix(umax, PI / 2, k / nh)
    us.push(u)
    us.unshift(-u)
  }
  const as = Array.from({ length: M + 1 }, (_, k) => (amax * k) / M)
  for (let k = 1; k <= N; k++) as.push(mix(amax, PI, k / N))
  const last = us.length - 1
  const cap = as.map((a, j) =>
    us.map((u, k) => {
      if (j && j < M && k > nh && k < N + nh) return -1
      if (j && (k === 0 || k === last)) return -1
      return surface(sin(u), cos(u) * cos(a), len * cos(u) * sin(a))
    }),
  )
  for (let j = 1; j < cap.length; j++) {
    cap[j][0] = cap[0][0]
    cap[j][last] = cap[0][last]
    for (let k = 1; k <= last; k++) {
      if (j <= M && k > nh && k <= nh + N) continue
      let a = cap[j - 1][k - 1],
        b = cap[j - 1][k],
        c = cap[j][k],
        d = cap[j][k - 1]
      tri(s, skin, a, d, b)
      tri(s, skin, b, d, c)
    }
  }
  // Counterclockwise in (u,a). In 3D, tangent along a crossed with u points out.
  const rim = []
  for (let k = 0; k < N; k++) rim.push([k + nh, 0])
  for (let j = 0; j < M; j++) rim.push([N + nh, j])
  for (let k = N; k > 0; k--) rim.push([k + nh, M])
  for (let j = M; j > 0; j--) rim.push([nh, j])
  let A = rim.map(([k, j]) => cap[j][k])
  const centerU = slant
  const rays = rim.map(([k, j]) => {
    const u = us[k] - centerU,
      a = as[j] - arc,
      angle = atan(a / hl, u / hw)
    const n = a < 0 ? 2.75 : 3.85
    const scale = (abs(cos(angle)) ** n + abs(sin(angle)) ** n) ** (-1 / n)
    const da = hl * sin(angle) * scale
    const du = hw * cos(angle) * scale * (1 + (0.035 * da) / hl)
    return { u, a, du, da }
  })
  function atan(a, b) {
    return Math.atan2(a, b)
  }
  for (const d of [
    1.8, 1.65, 1.5, 1.36, 1.27, 1.2, 1.16, 1.13, 1.1, 1.075, 1.045, 1.025, 1.012, 1, 0.985, 0.96,
    0.93, 0.88, 0.82, 0.75, 0.67, 0.59, 0.5, 0.4, 0.3, 0.2, 0.1, 0,
  ]) {
    let center
    const B = rays.map(({ u, a, du, da }) => {
      if (d === 0 && center != null) return center
      const t = sat((d - 1.075) / 0.925)
      const U = centerU + mix(du * min(1.075, d), u, t),
        V = arc + mix(da * min(1.075, d), a, t)
      return (center = surface(sin(U), cos(U) * cos(V), len * cos(U) * sin(V), 0, d, V))
    })
    strip(1 - s, d < 1 ? nail : skin, A, B)
    A = B
  }
  let root = [...cap[0], ...cap.at(-1).slice(1, -1).reverse()]
  const angles = [
    ...us,
    ...us
      .slice(1, -1)
      .reverse()
      .map((u) => PI - u),
  ]
  const shape = angles.map((u) => [sin(u), cos(u)])
  // The lower pad lies flat on the insole and rises under the fur.
  for (let j = 1; j <= 44; j++) {
    const t = j / 44,
      back = (zc + 13) * t ** 1.55,
      f = sm(0.83, 1, t)
    let center
    const B = shape.map(([X, Y]) => {
      if (j === 44 && center != null) return center
      return (center = surface(X * (1 - f), Y * (1 - f), -back, 0, 4, 0, f))
    })
    strip(s, skin, root, B)
    root = B
  }
}
// Integrated fur backing. The strap narrows to a seam inside the welt.
function lining(s) {
  const polar = (a, t) => {
    const u = sin(a),
      v = max(0, cos(a)),
      medial = u < 0
    const q = sm(0, 0.46, v)
    const radius = mix(medial ? 21.85 : 26.65, medial ? 27.4 : 31.35, q)
    const width = mix(0.95, 6.12, q)
    const x = (radius + width * cos(t)) * u
    const y = 7.6 + (22.4 + 4.14 * cos(t) - 3.96 * u) * v ** 0.85
    const front = 3.75 + 13.5 * v + 1.76 * gauss(u + 0.55, 0.32) - 1.15 * u
    const z = front - (1 - sin(t)) * (11.4 - 0.9 * v) - 2.25 * (1 - q)
    return [x + shift(s) * sm(-25, 12, z), y, z]
  }
  let A
  for (let j = 0; j <= 156; j++) {
    const a = PI * (j / 156 - 0.5)
    const B = Array.from({ length: 64 }, (_, k) => {
      const t = (k * PI) / 32
      const [x, y, z] = polar(a, t)
      const c = tint(
        [243, 237, 235],
        0.969 - 0.153 * sm(0.3, -1, cos(t)) - 0.078 * sm(16, 5, y) - 0.105 * sm(7, -6, z),
      )
      return point(s, x, y, z, c)
    })
    if (A) strip(s, fur, A, B)
    if (j === 0 || j === 156) {
      const a = B.map(() => B[0])
      strip(j === 0 ? 1 - s : s, fur, B, a)
    }
    A = B
  }
  let seed = 342879 + s
  function rnd() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Edge tufts fan down and away from the band. Keep the leading ends short near the lining.
  const V = (...a) => new T.Vector3(...a)
  for (let j = 0; j < 13500; j++) {
    const a = (rnd() - 0.5) * 2.96,
      t = 0.095 + rnd() * 2.17,
      u = sin(a)
    const p = V(...polar(a, t))
    if (p.y < 10 || p.z < -8) continue
    const T1 = V(...polar(a + 0.0003, t))
        .sub(p)
        .normalize(),
      T2 = V(...polar(a, t + 0.0003))
        .sub(p)
        .normalize()
    const n = T2.clone().cross(T1).normalize()
    const side = T1.multiplyScalar(0.8 * u + 0.73 * (rnd() - 0.5))
    const dir = n
      .clone()
      .multiplyScalar(0.78)
      .add(side)
      .addScaledVector(T2, 0.63 + 0.45 * rnd())
    dir.y -= 0.5 + 0.15 * rnd()
    if (p.y < 15) dir.x += u * 0.68
    dir.normalize()
    const wide = V(0.84, rnd() - 0.5, rnd() - 0.5)
      .cross(dir)
      .normalize()
      .multiplyScalar(0.067 + 0.132 * rnd())
    const extent = (2.1 + 2.7 * rnd()) * sm(8, 16, p.y) * sm(2.4, 1.86, t)
    if (extent < 0.35) continue
    const root = p.clone().addScaledVector(n, -0.13)
    const tip = p.clone().addScaledVector(dir, extent)
    const shade = (0.755 + 0.117 * rnd()) * (1 - 0.07 * sm(15, 9, p.y))
    const col = [251, 241, 238]
    const x = point(s, ...root.clone().sub(wide).toArray(), tint(col, shade))
    const y = point(s, ...root.clone().add(wide).toArray(), tint(col, shade))
    const z = point(s, ...tip.toArray(), tint(col, shade + 0.15))
    tri(s, fur, x, y, z)
  }
}
// Continue the pads into the ball of the foot, behind the toe joints.
function ball(s) {
  const sq = (v, n) => Math.sign(v) * pow(abs(v), n)
  let A
  for (let j = 0; j <= 96; j++) {
    const a = PI * (j / 96 - 0.5)
    const u = sq(sin(a), 0.71),
      v = sq(cos(a), 0.71)
    let center
    const B = Array.from({ length: 72 }, (_, k) => {
      if ((j === 0 || j === 96) && center != null) return center
      const t = (PI * k) / 36,
        x = 1.82 + shift(s) + 20.55 * u
      const side = sm(-0.32, 1, u),
        forward = 10.5 - 6.85 * side
      const z = -4.8 + (4.8 + forward) * v * sq(sin(t), 0.81)
      const y =
        14.34 - 1.13 * side + v * (5.7 - 1.15 * side) * sq(cos(t), 0.89) + 1.12 * sm(5, -7, z)
      const light = 0.46 + 0.095 * sm(1, 12, z) + 0.068 * sm(14, 21, y) - 0.126 * sm(12, 9, y)
      return (center = point(s, x, y, z - 5.2 * sm(14, 20, y), tint([226, 162, 143], light)))
    })
    if (A) strip(s, instep, A, B)
    A = B
  }
}
function shoe(s) {
  const controls = [
    [-25.1, -14],
    [-23.65, 6],
    [-22.6, 19],
    [-18.7, 27.2],
    [-11.7, 30.3],
    [-3.55, 29.8],
    [6.85, 26.33],
    [16.8, 21.51],
    [23.7, 17.1],
    [27.25, 11.6],
    [27.9, 1.5],
    [26.1, -19.5],
    [21, -31],
    [10, -35.3],
    [-9, -35.8],
    [-20.8, -31.3],
  ]
  const curve = new T.CatmullRomCurve3(
    controls.map(([u, z]) => new T.Vector3(u + shift(s) * sm(-25, 12, z), 0, z)),
    true,
  )
  const n = 192,
    edge = Array.from({ length: n }, (_, i) => curve.getPointAt(i / n))
  function bottom(x, z) {
    return 0.24 + 0.92 * sm(21, -21, z) + 4.0 * sm(-24, -37, z) + 0.12 * (x / 27) ** 2
  }
  const leather = [235, 218, 204],
    cream = [244, 237, 231],
    welt = [222, 198, 178],
    taupe = [161, 119, 90]
  function shadow(x, z) {
    const a = max(
      ...centers.map((u, i) => {
        const g = u + shift(s)
        const cx =
          g +
          (0.094 - 0.007 * g) * (z - 19) * sm(0, 15, z) +
          0.24 * sm(-5, 3, z) -
          0.42 * sm(19, 27, z)
        const lateral = abs(x - cx) / radii[i],
          ahead = max(0, z - (tips[i] - lengths[i] * 0.686)) / (lengths[i] * 0.68)
        return (
          0.46 * gauss(Math.hypot(lateral, ahead), 0.912) +
          0.142 * gauss(Math.hypot(lateral, ahead), 1.27)
        )
      }),
    )
    return (1 - a) * (1 - 0.16 * sm(18, -5, z))
  }
  let A
  function band(f, v, color, ao = 0, mat = sole) {
    let center
    const B = edge.map((q) => {
      if (!f && center != null) return center
      const x = mix(0, q.x, f),
        z = mix(-3, q.z, f)
      const y = mix(bottom(x, z), floor(s, x, z), v)
      return (center = point(
        s,
        x,
        y,
        z,
        color.map((v, i) => v * mix(1, shadow(x, z), ao * [0.77, 0.94, 1][i])),
      ))
    })
    if (A) strip(s, mat, A, B)
    A = B
  }
  // Rim winds towards the front at the medial edge, then towards the right.
  for (let j = 0; j <= 36; j++) band((j * 0.95) / 36, 0, [143, 100, 74])
  band(0.968, 0.004, taupe)
  band(0.978, 0.02, taupe)
  band(0.983, 0.047, taupe)
  band(0.984, 0.107, [175, 144, 116])
  band(0.981, 0.136, taupe)
  band(0.977, 0.15, [134, 98, 80])
  band(0.979, 0.175, [178, 156, 139])
  band(0.991, 0.195, [224, 210, 199])
  band(0.998, 0.224, cream)
  band(1, 0.266, cream)
  band(1, 0.519, cream)
  band(0.997, 0.562, cream)
  band(0.99, 0.601, [225, 210, 200])
  band(0.987, 0.61, [189, 159, 139])
  band(0.989, 0.622, welt, 0, piping)
  band(0.994, 0.642, [242, 223, 199], 0, piping)
  band(0.995, 0.665, [244, 226, 204], 0, piping)
  band(0.992, 0.69, welt, 0, piping)
  band(0.985, 0.704, [183, 145, 119], 0, piping)
  band(0.984, 0.718, welt)
  band(0.988, 0.748, leather)
  band(0.989, 0.804, leather)
  band(0.986, 0.858, leather, 0.05)
  band(0.979, 0.924, leather, 0.2)
  band(0.972, 0.961, leather, 0.55)
  band(0.96, 0.985, leather, 0.85)
  for (let j = 46; j >= 0; j--) band((j * 0.94) / 46, 1, leather, 1)
}
for (let s = 0; s < 2; s++) {
  for (let i = 0; i < 5; i++) digit(s, i)
  shoe(s)
  lining(s)
  ball(s)
}
const pos = new Float32Array(vertices),
  colors = new Uint8Array(rgb)
const geom = new T.BufferGeometry()
geom.setAttribute('position', new T.BufferAttribute(pos, 3))
geom.setIndex([...indices.values()].flat())
geom.computeVertexNormals()
const normals = geom.getAttribute('normal').array
assert(normals.every(Number.isFinite) && pos.every(Number.isFinite))
const attributes = {
  POSITION: accessor(pos, 'VEC3', 3, bounds(pos)),
  NORMAL: accessor(normals, 'VEC3', 3),
  COLOR_0: accessor(colors, 'VEC4', 4, { normalized: true }),
}
for (let [mat, list] of indices) {
  const indices = accessor(new Uint32Array(list), 'SCALAR', 1)
  json.meshes[0].primitives.push({ attributes, indices, material: mat, mode: 4 })
}
json.nodes[0].name = 'Ivory - V3.8'
json.asset.generator = 'Ivory / V3.8 nail beds and slippers'
json.buffers[0].byteLength = offset
let meta = Buffer.from(JSON.stringify(json))
meta = Buffer.concat([meta, Buffer.alloc((4 - (meta.length % 4)) % 4, 32)])
const hdr = Buffer.alloc(20),
  chunk = Buffer.alloc(8)
hdr.write('glTF')
hdr.writeUInt32LE(2, 4)
hdr.writeUInt32LE(28 + meta.length + offset, 8)
hdr.writeUInt32LE(meta.length, 12)
hdr.write('JSON', 16)
chunk.writeUInt32LE(offset, 0)
chunk.write('BIN\0', 4)
fs.writeFileSync(output, Buffer.concat([hdr, meta, chunk, ...parts]))
console.log(
  output,
  'Moved',
  moved,
  'Added',
  vertices.length / 3,
  geom.index.count / 3,
  'triangles',
  bounds(pos),
)
