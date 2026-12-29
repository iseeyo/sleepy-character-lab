export { base, open, local, atlas, decode, size } from '../mesh.mjs'
export const output = 'Ivory-Refined-V3.7.glb'
export function group(m, id) {
  const g = m.json.meshes[0].primitives[id]
  function a(k, C = Float32Array) {
    const idx = k === 'indices' ? g.indices : g.attributes[k]
    if (idx == null) return
    return m.get(m.json.accessors[idx].bufferView, C)
  }
  return {
    p: a('POSITION'),
    norm: a('NORMAL'),
    color: a('COLOR_0', Uint8Array),
    index: a('indices', Uint32Array),
  }
}
