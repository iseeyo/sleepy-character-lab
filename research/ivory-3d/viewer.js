import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
const $ = (s) => document.querySelector(s),
  all = (s) => document.querySelectorAll(s)
const stage = $('#stage'),
  canvas = $('canvas'),
  loading = $('#loading')
const shotDefs = {
  all: [0.583, 1.29, 0.41],
  portrait: [0.9, 0.61, 0.394],
  face: [1.071, 0.208, 0.193],
  eyes: [1.077, 0.077, 0.102],
  mouth: [1.041, 0.064, 0.081],
  nose: [1.057, 0.064, 0.078],
  detail: [1.061, 0.131, 0.143],
  feet: [0.082, 0.196, 0.277],
  cuff: [0.755, 0.325, 0.383],
  back: [0.584, 1.29, 0.41],
}
let shot = 'face',
  yaw = 0,
  pitch = 0,
  zoom = 1,
  pan = 0,
  spin = false,
  frame = 0,
  last = 0,
  ready = false
let W, H, gl, camera, scene
const loader = new GLTFLoader()
const lights = []
let angled = false
$('#light').onclick = () => {
  if (!ready) return
  angled = !angled
  lights.forEach(
    (l, i) => (l.intensity = angled ? [1.22, 2.46, 0.31, 2.04][i] : [2.02, 1.24, 0.72, 1.32][i]),
  )
  lights[1].position.set(...(angled ? [-5, 3.5, 3.8] : [-3.5, 5.4, 5.5]))
  $('#light span').textContent = angled ? '侧光' : '柔光'
  draw()
}
const tick = () => new Promise((r) => requestAnimationFrame(() => r()))
function unpack(s) {
  const el = $('#' + s),
    data = el.textContent.trim()
  const buf = new Uint8Array((data.length / 4) * 3)
  let off = 0
  for (let start = 0; start < data.length; start += 262144) {
    let chunk = atob(data.slice(start, start + 262144))
    for (let k = 0; k < chunk.length; k++) buf[off++] = chunk.charCodeAt(k)
  }
  el.remove()
  return buf.subarray(0, off)
}
async function inflate(name) {
  const payload = unpack(name)
  return new Uint8Array(
    await new Response(
      new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer(),
  )
}
function lamp(color, intensity, x, y, z) {
  const l = new T.DirectionalLight(color, intensity)
  l.position.set(x, y, z)
  scene.add(l)
  lights.push(l)
}
async function start() {
  gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  gl.setClearColor(0, 0)
  gl.outputColorSpace = T.SRGBColorSpace
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  lights.push(new T.HemisphereLight(0xfffcfa, 0xf7ebef, 2.02))
  scene.add(lights[0])
  lamp(0xfff5ec, 1.24, -3.5, 5.4, 5.5)
  lamp(0xeef4ff, 0.72, 4, 2, 4.3)
  lamp(0xfff7ed, 1.32, 3.5, 5, -4)
  await tick()
  const data = await inflate('model')
  const save = $('#save')
  save.onclick = () => {
    const link = document.createElement('a')
    link.download = 'Ivory-Refined-V3.3.glb'
    link.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  save.disabled = false
  $('#loading span').textContent = '正在准备材质与灯光'
  await tick()
  const model = await loader.parseAsync(data.buffer, '')
  scene.add(model.scene)
  model.scene.traverse((item) => {
    if (item.material)
      for (let key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'])
        if (item.material[key])
          item.material[key].anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 4)
  })
  ready = true
  resize()
  refresh()
  loading.hidden = true
}
function refresh() {
  for (const b of all('[data-shot]')) b.setAttribute('aria-pressed', b.dataset.shot === shot)
  $('#play').setAttribute('aria-pressed', spin)
  $('#play span').textContent = spin ? '暂停旋转' : '自动旋转'
  $('#play').setAttribute('aria-label', $('#play span').textContent)
  $('#playIcon').setAttribute('d', spin ? 'M8 4v16M16 4v16' : 'M6 4l14 8-14 8z')
  draw()
}
function draw() {
  if (ready && !frame) frame = requestAnimationFrame(paint)
}
function paint(time = performance.now()) {
  frame = 0
  if (spin && last) yaw += Math.max(0, Math.min(115, time - last)) * 0.000385
  last = time
  const [cy, h, w] = shotDefs[shot]
  const deg = Math.round((yaw * 180) / Math.PI),
    angle = ((deg % 360) + 360) % 360
  for (const button of all('[data-dir]')) {
    const active = angle === (+button.dataset.dir + 360) % 360
    if (button.getAttribute('aria-pressed') !== String(active))
      button.setAttribute('aria-pressed', active)
  }
  $('#angle').textContent =
    angle === 0 ? '0°' : angle === 180 ? '180°' : angle > 180 ? 360 - angle + '° →' : '← ' + angle + '°'
  $('#needle').setAttribute('transform', 'rotate(' + angle + ' 14 14)')
  const height = Math.max(h, (w * H) / W) / zoom
  const y = cy + pan,
    tx = shot === 'eyes' ? -0.009 : shot === 'nose' ? -0.0048 : shot === 'detail' ? -0.006 : 0,
    tz =
      shot === 'eyes'
        ? 0.035
        : shot === 'mouth'
          ? 0.041
          : shot === 'nose'
            ? 0.0465
            : shot === 'detail'
              ? 0.027
              : 0
  camera.position.set(
    tx + Math.sin(yaw) * Math.cos(pitch) * 2,
    y + Math.sin(pitch) * 2,
    tz + Math.cos(yaw) * Math.cos(pitch) * 2,
  )
  camera.lookAt(tx, y, tz)
  camera.top = height / 2
  camera.bottom = -camera.top
  camera.left = (-height * W) / H / 2
  camera.right = -camera.left
  camera.updateProjectionMatrix()
  gl.render(scene, camera)
  if (spin) draw()
}
function resize() {
  if (ready) {
    W = stage.clientWidth
    H = stage.clientHeight
    gl.setPixelRatio(Math.min(1.8, Math.max(1.25, devicePixelRatio || 1)))
    gl.setSize(W, H)
    draw()
  }
}
function stop() {
  if (spin) {
    spin = false
    refresh()
  }
}
function change(s) {
  stop()
  const keep =
    s !== shot &&
    ['face', 'detail', 'nose', 'mouth', 'eyes'].includes(shot) &&
    ['face', 'detail', 'nose', 'mouth', 'eyes'].includes(s)
  shot = s
  zoom = 1
  pan = 0
  if (!keep) yaw = s === 'back' ? Math.PI : 0
  pitch = s === 'feet' ? 0.105 : 0
  refresh()
}
for (const b of all('[data-dir]'))
  b.onclick = () => {
    stop()
    if (shot === 'back') {
      shot = 'all'
      pitch = 0
    }
    yaw = (Number(b.dataset.dir) * Math.PI) / 180
    refresh()
  }
for (const b of all('[data-shot]')) b.onclick = () => change(b.dataset.shot)
$('#reset').onclick = () => change(shot)
$('#play').onclick = () => {
  spin = !spin
  last = 0
  refresh()
}
addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) $('#play').click()
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    stop()
    yaw += e.key === 'ArrowLeft' ? Math.PI / 36 : -Math.PI / 36
    draw()
  }
})
const pts = new Map(),
  distance = () => {
    const [a, b] = pts.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
function mag(f) {
  zoom = Math.max(0.57, Math.min(5, zoom * f))
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
  stop()
  $('.hint').style.opacity = 0
}
canvas.onpointermove = (e) => {
  let pt = pts.get(e.pointerId)
  if (!pt) return
  const old = pts.size === 2 ? distance() : 0,
    dx = e.clientX - pt.x,
    dy = e.clientY - pt.y
  pt.x = e.clientX
  pt.y = e.clientY
  if (pts.size === 2 && old) mag(distance() / old)
  else if (e.shiftKey || e.buttons === 2) pan += ((dy / H) * shotDefs[shot][1]) / zoom
  else {
    yaw -= dx * 0.009
    pitch = Math.min(1.18, Math.max(-1.18, pitch + dy * 0.006))
  }
  draw()
}
canvas.onpointercancel =
  canvas.onpointerup =
  canvas.onlostpointercapture =
    (e) => pts.delete(e.pointerId)
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    mag(Math.exp(-e.deltaY * 0.0015))
    draw()
  },
  { passive: false },
)
addEventListener('resize', resize)
refresh()
start().catch((e) => {
  console.error(e)
  $('#loading i').hidden = true
  $('#loading span').textContent = '无法载入，请用支持 WebGL 2 的桌面浏览器打开。 ' + e.message
})
