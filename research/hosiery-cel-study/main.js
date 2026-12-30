import {
  DoubleSide,Float32BufferAttribute,BufferGeometry,Vector2,Vector3,Matrix3,Matrix4,MathUtils,Mesh,BackSide,ShaderMaterial,Raycaster,
  Scene,Group,OrthographicCamera,WebGLRenderTarget,WebGLRenderer
} from 'three'
import {N,H,at} from '../hosiery-study/form.js'
import {defaults} from '../hosiery-study/foot.js'
import {pullAngle} from '../hosiery-study/toes.js'
import {Stocking} from '../hosiery-study/stocking.js'
import {ground} from '../hosiery-study/ground.js'
import {skirt,SkirtMotion} from '../hosiery-study/skirt.js'
import {ribbons} from './ribbon.js'
import {celForm,hemRise,silhouette,lengthReduction} from './silhouette.js'
import {CelFoot,cycle} from './toe-motion.js'
import {illustration,celFloor} from './cel.js'

const $=s=>document.querySelector(s)
const canvas=$('canvas'),hint=$('#hint'),loading=$('#loading')
const clamp=MathUtils.clamp
const context=canvas.getContext('webgl2',{antialias:true,alpha:true})
if(!context){
  loading.textContent='请使用支持 WebGL 2 且开启硬件加速的浏览器。'
  throw Error('WebGL 2 unavailable')
}
const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true})
renderer.setClearColor(0,0)
const scene=new Scene(),stage=new Group(),model=new Group()
const camera=new OrthographicCamera(-20,20,20,-20,.1,1024)
camera.position.z=500
scene.add(stage);stage.add(model)
const shadow=new WebGLRenderTarget(1536,1536)
const sun=new OrthographicCamera(-31,31,31,-31,1,181)
sun.position.set(-39,45,65);sun.lookAt(0,0,0);sun.updateMatrixWorld();sun.layers.set(1)
const projection=new Matrix4()
const surface=celForm()
const feet=['right','left'].map(side=>new CelFoot(side,surface,shadow.texture,projection))
const floor=ground(),skirtMesh=skirt()
skirtMesh.position.y=hemRise
const drape=new SkirtMotion(skirtMesh,feet)
floor.plane.material.uniforms.studio.value=true
model.add(floor.plane,skirtMesh,...feet.map(f=>f.model))
const cel=illustration({Vector2,Vector3,Mesh,BackSide,ShaderMaterial},feet,skirtMesh)
const shadeFloor=celFloor({ShaderMaterial},floor.plane)
const shapes=new Map(feet.map(f=>[f,silhouette(f,BufferGeometry)]))
const attach=ribbons({Mesh,BufferGeometry,Float32BufferAttribute,Vector3,ShaderMaterial,DoubleSide},feet)
let trim,shapeAmount=1,foldAmount=1
function accessory(name){
  trim=name
  cel.embroidery.value=name==='sakura'
  mark('trim',name)
}
function appearance(isCel){
  cel.set(isCel)
  shadeFloor(isCel)
  attach(isCel&&trim==='bow')
}
const shots={
  pair:{focus:[7.4,6.3,1.25],yaw:-.91,pitch:.408,w:36,h:29.1},
  arch:{focus:[7.4,5.6,0],yaw:-.24,pitch:.23,w:32,h:19,single:true},
  ankle:{focus:[1.24,13.65,0],yaw:-2.22,pitch:.19,w:14.8,h:14,single:true},
  toes:{focus:[15.25,1.8,-1.42],yaw:-1.04,pitch:.77,w:13.65,h:11.15,single:true},
  all:{focus:[2,43,0],yaw:-.96,pitch:.189,w:53,h:111,long:true},
  cuff:{focus:[-.7,67,0],yaw:-1.13,pitch:.12,w:48,h:41,long:true}
}
let shot,style,tool,motion,yaw,pitch,scale,zoom,width,height,phase=0,split=.5
let dirty=true,footprint=true
const visible=()=>feet.filter(f=>f.model.visible)
function resize(){
  width=canvas.clientWidth;height=canvas.clientHeight
  const ratio=Math.min(devicePixelRatio,2,2880/Math.max(width,height))
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio)
  if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio))renderer.setSize(width,height,false)
  const mobile=innerWidth<=640&&innerHeight>540
  const usable=height-(mobile?232:height<=540?62:80)
  scale=Math.min(width/shots[shot].w,usable/shots[shot].h)*zoom
  camera.right=width/(2*scale);camera.left=-camera.right
  camera.top=height/(2*scale);camera.bottom=-camera.top
  camera.updateProjectionMatrix()
  const offset=shot==='toes'&&mobile?15:mobile&&!shots[shot].long? -Math.max(0,(usable-shots[shot].h*scale/zoom)*.25):mobile?10:height<=540?23:38
  stage.position.y=offset/scale
  cel.resize(width,height,Number($('#ink').value)*(mobile?.75:1))
  $('#scale').textContent=Math.round(zoom*100)+'%'
  if(!__CEL_ONLY__)setSplit(split)
  dirty=true
}
function render(){
  if(shot==='toes')model.position.x=-shots.toes.focus[0]+lengthReduction*shapeAmount
  stage.rotation.set(pitch,yaw,0,'ZXY')
  const active=visible()
  for(const f of active){
    footprint ||= f.changed
    f.prepare()
    shapes.get(f).update(shapeAmount,foldAmount)
  }
  if(footprint){
    floor.update(renderer,scene)
    footprint=false
  }
  // Both halves use the very same pose, floor contact and garment shadow.
  renderer.setRenderTarget(shadow)
  for(const f of active){f.sock.layers.enable(1);f.sock.material=f.shade}
  renderer.render(scene,sun)
  for(const f of active)f.sock.layers.disable(1)
  renderer.setRenderTarget(null)
  if(!__CEL_ONLY__&&style==='split'){
    const x=Math.round(width*split)
    renderer.setScissorTest(true)
    for(const isCel of [false,true]){
      renderer.setScissor(isCel?x:0,0,isCel?width-x:x,height)
      appearance(isCel)
      renderer.render(scene,camera)
    }
    renderer.setScissorTest(false)
  }else{
    appearance(__CEL_ONLY__||style==='cel')
    renderer.render(scene,camera)
  }
  dirty=false
}
function mark(group,value){
  for(const b of document.querySelectorAll('[data-'+group+']')){
    b.setAttribute('aria-pressed',String(b.dataset[group]===value))
  }
  dirty=true
}
function view(name){
  cancelGesture()
  shot=name
  topView=false
  const v=shots[name]
  model.position.set(...v.focus).multiplyScalar(-1)
  yaw=v.yaw;pitch=v.pitch;zoom=1
  skirtMesh.visible=!!v.long
  drape.restore()
  for(const f of feet){
    f.model.visible=!v.single||f.side==='left'
    f.place(!!v.single)
  }
  sun.right=sun.top=v.long?72:31
  sun.left=sun.bottom=-sun.right
  sun.updateProjectionMatrix()
  projection.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)
  footprint=true
  mark('shot',name);refreshTip();toeControls();resize()
}
function setStyle(value){
  style=value
  $('#compare').hidden=value!=='split'
  $('#ink').disabled=value==='original'
  for(const b of document.querySelectorAll('[data-trim]'))b.disabled=value==='original'
  mark('style',value)
}
function setSplit(x){
  split=clamp(x,.02,.98)
  $('#compare span:first-child').hidden=width*split<84
  $('#compare span:nth-child(2)').hidden=width*(1-split)<84
  $('#compare').style.setProperty('--split',100*split+'%')
  $('#divider').setAttribute('aria-valuenow',Math.round(100*split))
  dirty=true
}
if(!__CEL_ONLY__){
  for(const b of document.querySelectorAll('[data-style]'))b.onclick=()=>setStyle(b.dataset.style)
  const divider=$('#divider')
  divider.onpointerdown=e=>divider.setPointerCapture(e.pointerId)
  divider.onpointermove=e=>{
    if(divider.hasPointerCapture(e.pointerId))setSplit(e.clientX/width)
  }
  divider.ondblclick=()=>setSplit(.5)
  divider.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.stopPropagation()
      setSplit(split+(e.key==='ArrowLeft'?-.02:.02))
    }
  }
}
function refreshTip(){
  $('#openTip').disabled=visible().every(f=>f.cloth.open||f.cloth.peel)
  hint.textContent={
    orbit:'拖动旋转 · 滚轮或双指缩放',
    pull:$('#covered').checked&&!visible().some(f=>f.cloth.open)?'轻拉回弹 · 继续拉动可撕开':'上下拖动单根脚趾 · 拖动背景旋转',
    cut:'轻点勾丝 · 沿袜面划开'
  }[tool]
}
function cover(on){
  $('#covered').checked=on
  for(const f of feet){
    if(f.motion.paused)f.motion.seek(f.motion.time/cycle,!on||f.cloth.open)
    f.showForm(!on)
  }
  if(!on&&tool==='cut')setTool('pull')
  refreshTip();toeControls()
}
function setTool(mode){
  tool=mode
  if(tool==='cut'&&!$('#covered').checked)cover(true)
  canvas.style.cursor=tool==='cut'?'crosshair':'grab'
  mark('tool',mode);refreshTip();toeControls()
}
function pose(){
  feet.forEach((f,i)=>{
    f.standing=true
    f.stride=i?-2.45:2.45
    f.turn=i?5:6
    f.pulse=0
    f.motion.lift=i&&motion!=='walk'?$('#lift').value/100:0
    f.motion.wave=motion==='wave'
    f.pose()
  })
}
function animate(name){
  motion=name;phase=0
  for(const f of feet)f.motion.start(f.bare||f.cloth.open)
  if(name==='wave'&&shots[shot].long)view('toes')
  if(name==='walk'&&['cuff','toes'].includes(shot))view('pair')
  mark('motion',name);pose();toeControls()
}
let topView=false
const timeInput=$('#toeTime')
function track(){
  const t=motion==='wave'?feet[1].motion.time:0
  timeInput.value=Math.round(1000*t/cycle)
  timeInput.style.setProperty('--p',timeInput.value/10+'%')
  const label=t<.3?'放松':t<1.53?'蜷曲':t<1.95?'放松':t<2.87?'舒展':t<3.55?'回落':t<4.34?'轻蜷':t<5.13?'轻伸':'放松'
  if($('#phaseName').textContent!==label)$('#phaseName').textContent=label
}
function toeControls(){
  $('#toeStrip').hidden=shot!=='toes'||tool!=='orbit'
  $('#toeSettings').hidden=shot!=='toes'&&motion!=='wave'
  $('#folds').disabled=!shapeAmount||feet[1].bare
  $('#toeCover').textContent=feet[1].bare?'穿袜':'脱袜'
  $('#toeAngle').textContent=topView?'斜视':'俯视'
  $('#toePlay').textContent=motion!=='wave'?'屈伸':feet[1].motion.paused?'继续':'暂停'
  track()
}
function scrub(fraction){
  motion='wave'
  for(const f of feet)f.motion.seek(fraction,f.bare||f.cloth.open)
  mark('motion',motion);pose();toeControls()
}
$('#toeAngle').onclick=()=>{
  topView=!topView
  yaw=topView?-Math.PI/2-MathUtils.degToRad(feet[1].turn):shots.toes.yaw
  pitch=topView?1.34:shots.toes.pitch
  toeControls();dirty=true
}
$('#toeCover').onclick=()=>cover(feet[1].bare)
$('#toePlay').onclick=()=>{
  if(motion!=='wave')animate('wave')
  else{
    for(const f of feet)f.motion.paused=!f.motion.paused
    toeControls()
  }
}
timeInput.oninput=()=>scrub(timeInput.valueAsNumber/1000)
function repair(){
  cancelGesture()
  for(const f of feet){
    f.cloth=new Stocking(surface,f.settings)
    f.version=-1
    f.awake=f.acc=0
  }
  cover(true)
}
function color(value){
  for(const f of feet)f.material({color:value})
  $('#colorName').textContent=$('[data-color="'+value+'"]').title
  mark('color',value)
}
function range(input,initial=false){
  const {id,valueAsNumber:v}=input
  input.style.setProperty('--p',(v-input.min)/(input.max-input.min)*100+'%')
  $('output[for="'+id+'"]').textContent=v+({ink:' px',denier:' D'}[id]??'%')
  if(id==='shape'){shapeAmount=v/100;footprint=true;toeControls()}
  else if(id==='folds'){foldAmount=v/100;footprint=true}
  else if(id==='strength'||id==='speed'){
    for(const f of feet)f.motion[id]=v/100
    if(!initial&&motion==='wave'&&feet[1].motion.paused)scrub(feet[1].motion.time/cycle)
  }
  else if(id==='ink')resize()
  else if(id==='lift'){
    if(!initial&&motion!=='walk'){
      if(shot==='cuff')view('pair')
      pose()
    }
  }else for(const f of feet)f.material({[id]:v})
  dirty=true
}
const sliders=document.querySelectorAll('#panel input[type=range]')
function init(){
  const [name,mode,detail,action]=location.hash.slice(1).split('/')
  const original=!__CEL_ONLY__&&mode==='original'
  motion='rest';tool='orbit'
  for(const f of feet){f.reset();f.material(defaults)}
  for(const input of document.querySelectorAll('input')){
    input.value=input.defaultValue
    input.checked=input.defaultChecked
  }
  if(original)$('#shape').value=0
  view(Object.hasOwn(shots,name)?name:'pair')
  for(const input of sliders)range(input,true)
  accessory(['plain','bow'].includes(detail)?detail:'sakura')
  if(detail==='bare')cover(false)
  color(detail==='bow'||original?defaults.color:'#f2eaf3')
  animate(action==='wave'?'wave':'rest');setTool('orbit')
  if(action==='curl'||action==='extend')scrub((action==='curl'?1.13:2.62)/cycle)
  if(!__CEL_ONLY__){
    setSplit(.5);setStyle(original||mode==='split'?mode:'cel')
  }
}
for(const [group,fn] of Object.entries({shot:view,tool:setTool,color,motion:animate,trim:accessory})){
  for(const b of document.querySelectorAll('[data-'+group+']'))b.onclick=()=>fn(b.dataset[group])
}
for(const input of sliders)input.oninput=()=>range(input)
$('#covered').onchange=e=>cover(e.target.checked)
$('#restore').onclick=repair
$('#reset').onclick=init
$('#openTip').onclick=()=>{
  if(shot!=='pair'&&shot!=='toes')view('toes')
  cover(true)
  for(const f of visible())f.cloth.splitTip()
  setTool('pull')
}
function clean(on){
  showPanel(false)
  document.body.classList.toggle('clean',on)
  if(on)$('#clean').blur()
}
$('#clean').onclick=()=>clean(true)
// Touch browsers do not consistently emit dblclick when zoom gestures are disabled.
let tap=null,touchStart=null
canvas.onclick=e=>{
  if(!document.body.classList.contains('clean')||!touchStart)return
  if(tap&&e.timeStamp-tap.timeStamp<420&&Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)<25){
    tap=null;clean(false)
  }else tap=e
}
function showPanel(on){
  $('#panel').classList.toggle('open',on)
  $('#control').setAttribute('aria-expanded',String(on))
}
$('#control').onclick=()=>showPanel(!$('#panel').classList.contains('open'))
$('#close').onclick=()=>showPanel(false)
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#panel,#control'))showPanel(false)
})
function magnify(v){zoom=clamp(v,.68,2.5);resize()}
$('#minus').onclick=()=>magnify(zoom-.15)
$('#plus').onclick=()=>magnify(zoom+.15)
$('#scale').onclick=()=>view(shot)
canvas.onwheel=e=>{e.preventDefault();magnify(zoom*Math.exp(-e.deltaY*.0015))}
addEventListener('keydown',e=>{
  if(e.key==='Escape')clean(false)
  if(e.target.tagName==='INPUT'||e.metaKey||e.ctrlKey||e.altKey)return
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){yaw+=e.key==='ArrowLeft'?-.1:.1;dirty=true}
  if(e.key.toLowerCase()==='r')repair()
  if(e.key.toLowerCase()==='h')clean(!document.body.classList.contains('clean'))
})

// Only the actual cloth/skin meshes participate in picking, never the ink shells.
const ray=new Raycaster(),points=new Map()
let drag=null
function pick(x,y){
  ray.setFromCamera(new Vector2(2*x/width-1,1-2*y/height),camera)
  const targets=visible().flatMap(f=>f.bare?[f.front.mesh]:[f.front.mesh,f.sock])
  if(skirtMesh.visible)targets.push(skirtMesh)
  const hit=ray.intersectObjects(targets,false)[0]
  if(!hit)return
  if(hit.object===skirtMesh)return tool==='pull'?{type:'skirt',point:skirtMesh.worldToLocal(hit.point)}:null
  const f=feet.find(f=>hit.object.parent===f.model)
  if(hit.object!==f.sock){
    const toe=f.front.owner[hit.face.a]
    if(toe>=0&&tool==='pull')return {type:'toe',f,toe,start:f.motion.values[toe]}
    return
  }
  const point=f.model.worldToLocal(hit.point)
  const distance=i=>new Vector3().fromBufferAttribute(hit.object.geometry.attributes.position,i+Math.floor(i/N)).distanceToSquared(point)
  // Map a hit on any child triangle back to the live solver triangle.
  const divisions=hit.object.geometry.userData.facesPerTriangle??1
  const first=Math.floor(hit.faceIndex/divisions)*3
  const id=[0,1,2].map(offset=>f.geo.index.getX(first+offset)).map(i=>
    at(i%(N+1),clamp(Math.floor(i/(N+1)),1,H-2))
  ).sort((a,b)=>distance(a)-distance(b))[0]
  return {type:tool,f,id}
}
function release(){
  drag?.f?.release()
  if(drape.grab)drape.release()
  drag=null
}
function cancelGesture(){
  release();points.clear()
}
function span(){
  const [a,b]=points.values()
  return Math.max(4,Math.hypot(a.x-b.x,a.y-b.y))
}
canvas.onpointerdown=e=>{
  const {pointerId,clientX:x,clientY:y}=e
  touchStart=points.size?null:{x,y}
  canvas.setPointerCapture(pointerId)
  points.set(pointerId,{x,y})
  if(points.size>=2){
    release();drag={type:'pinch',span:span(),zoom};return
  }
  const hit=tool!=='orbit'&&pick(x,y)
  drag={x,y,yaw,pitch,type:'orbit',...hit}
  const {f,id,type,toe,start}=drag
  if(type==='cut'){f.cloth.damage(id);f.wake();refreshTip()}
  if(type==='pull'){f.cloth.pick(id);f.wake()}
  if(type==='toe'){
    animate('rest')
    f.motion.hold={toe,angle:start}
  }
  if(type==='skirt')drape.pick(hit.point)
  if(tool!=='cut')canvas.style.cursor='grabbing'
}
const zAxis=new Vector3(0,0,1)
canvas.onpointermove=e=>{
  if(!points.has(e.pointerId)||!drag)return
  const x=e.clientX,y=e.clientY
  if(touchStart&&Math.hypot(x-touchStart.x,y-touchStart.y)>6)touchStart=tap=null
  points.set(e.pointerId,{x,y})
  if(drag.type==='pinch'){magnify(drag.zoom*span()/drag.span);return}
  const dx=x-drag.x,dy=y-drag.y,{type,f}=drag
  if(type==='orbit'){
    yaw=drag.yaw+dx*.01
    pitch=clamp(drag.pitch+dy*.004,.045,shots[shot].long?.44:shot==='toes'?1.38:1.32)
    dirty=true
  }else if(type==='toe'){
    f.motion.hold.angle=clamp(drag.start-dy*.38/scale,-.85,.72)
  }else if(type==='cut'){
    const hit=pick(x,y)
    if(hit?.f!==f||hit.type!=='cut'){drag.id=null;return}
    // Fill gaps between pointer samples along the shortest route across the UV seam.
    const a=drag.id??hit.id,b=hit.id
    const di=(b%N-a%N+1.5*N)%N-N/2,dj=Math.floor(b/N)-Math.floor(a/N)
    const steps=Math.max(Math.abs(di),Math.abs(dj))
    for(let i=1;i<steps&&steps<14;i++){
      f.cloth.damage(at(a%N+Math.round(di*i/steps),Math.floor(a/N)+Math.round(dj*i/steps)),2,false)
    }
    f.cloth.damage(b,2,false)
    drag.id=b;f.wake();refreshTip()
  }else{
    const local=new Matrix3().setFromMatrix4((f?.model??skirtMesh).matrixWorld).transpose()
    const offset=new Vector3(dx/scale,-dy/scale,0)
    const distance=offset.length()
    offset.z=Math.min(6,.12+distance*.95)
    offset.clampLength(0,12).applyMatrix3(local)
    if(type==='skirt'){drape.pull(offset);return}
    const {cloth}=f
    if(!cloth.grab)return
    const k=3*drag.id
    offset.applyAxisAngle(zAxis,pullAngle(surface.upright[k],surface.upright[k+1],f.bones))
    new Vector3().fromArray(cloth.grab.start).add(offset).toArray(cloth.grab.target)
    const amount=distance/cloth.resistance
    hint.textContent=f.label+' · 拉伸 '+Math.round(Math.min(1,amount)*100)+'%'
    if(amount>=1){
      cloth.rupture(drag.id,offset.toArray())
      hint.textContent='织物已撕开 · 按 R 修复'
    }
  }
}
canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  points.delete(e.pointerId)
  if(points.size<2)release()
  if(!points.size)setTool(tool)
}
addEventListener('blur',cancelGesture)
new ResizeObserver(resize).observe(canvas)
addEventListener('hashchange',init)
canvas.addEventListener('webglcontextrestored',()=>{footprint=dirty=true})
let last=0
function frame(now){
  const dt=Math.min(.08,(now-last)/1000)
  last=now
  if(motion==='walk')phase+=dt*3
  for(const f of feet){
    const wave=Math.sin(phase)*(f.side==='left'?1:-1)
    const pulse=motion==='walk'?Number($('#lift').value)/100*Math.max(0,wave)**2:0
    if(f.advance(dt,pulse)){
      animate('wave')
      refreshTip()
    }
    if(f.changed&&f.model.visible)dirty=true
  }
  if(skirtMesh.visible&&drape.update(dt))dirty=true
  if(shot==='toes'&&motion==='wave'&&!feet[1].motion.paused)track()
  if(dirty)render()
  requestAnimationFrame(frame)
}
init();render();loading.remove()
requestAnimationFrame(frame)
