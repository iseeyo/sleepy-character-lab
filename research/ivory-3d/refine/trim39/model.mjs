import { open, frame, group, output as base } from '../feet38/model.mjs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
export { open, base, group, frame }
export const output = 'Ivory-Refined-V3.9.glb'
export function source() {
  assert.equal(
    createHash('sha256').update(fs.readFileSync(base)).digest('hex'),
    '0316df21831a630876c9bdf701ff964ca99b97799ac7bd18d68d0fda1c82ac7d',
  )
  return open(base)
}
export const centers = [
  [-108, 696, 40],
  [94, 786, 63],
]
