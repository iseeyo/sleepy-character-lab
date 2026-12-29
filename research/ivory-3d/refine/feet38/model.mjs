import { open, output as base, group } from '../profile37/model.mjs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
export { open, base, group }
export const output = 'Ivory-Refined-V3.8.glb'
export function source() {
  assert.equal(
    createHash('sha256').update(fs.readFileSync(base)).digest('hex'),
    '4033ccf7c5991a84a230cdb7dc7df66e9110b1981ec6959e1259c2a038473f04',
  )
  return open(base)
}
export const feet = [
  { x: -20, z: 0, yaw: 0, dir: 1 },
  { x: 91, z: 92, yaw: 0.31, dir: -1 },
]
export function frame(foot) {
  const { x, z, yaw, dir } = feet[foot]
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return {
    dir,
    s,
    c,
    to(X, Y, Z) {
      return [dir * ((X - x) * c - (Z - z) * s), Y, (X - x) * s + (Z - z) * c]
    },
    from(u, v, t) {
      return [x + u * dir * c + t * s, v, z - u * dir * s + t * c]
    },
  }
}
