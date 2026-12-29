import * as T from 'three'
import {form,N,H,at} from './form.js'
import {instepGain,ankleAngle} from './sculpt.js'
import {Foot,defaults} from './foot.js'
import {pullAngle,maxPoint,pointSegment} from './toes.js'
import {ground} from './ground.js'
import {skirt,SkirtMotion} from './skirt.js'

const $=s=>document.querySelector(s)
const canvas=$('canvas'),tip=$('#tip'),loading=$('#loading')
const {sin,cos,PI,min,max}=Math
const clamp=(v,l,h)=>min(h,max(l,v))
const demoPull=[.295,1.213,-.45]
const vec=(...args)=>new T.Vector3(...args)
const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
if(!context){
  loading.textContent='请使用支持 WebGL 2 且已开启硬件加速的浏览器。'
  throw Error('WebGL 2 unavailable')
}
const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true})
renderer.setClearColor(0,0)
// A low side view on a portrait screen sees far across the ground plane.
const scene=new T.Scene(),camera=new T.OrthographicCamera(-20,20,20,-20,.1,1024)
camera.position.z=500
const stage=new T.Group(),model=new T.Group()
scene.add(stage);stage.add(model)
const shadow=new T.WebGLRenderTarget(1536,1536)
const sun=new T.OrthographicCamera(-31,31,31,-31,1,181)
sun.position.set(-39,45,65);sun.lookAt(0,0,0);sun.updateMatrixWorld();sun.layers.set(1)
const project=new T.Matrix4().multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)

const surface=form()
const feet=['right','left'].map(side=>new Foot(side,surface,shadow.texture,project))
for(const foot of feet)model.add(foot.model)
const pleats=skirt()
const drape=new SkirtMotion(pleats,feet)
model.add(pleats)
const longView=()=>viewName==='all'||viewName==='cuff'
const upright=()=>longView()||viewName==='stand'
const singles={
  all:{yaw:-1.04,pitch:.155,roll:0,focus:[2,42,-1],width:47,height:115},
  cuff:{yaw:-1.06,pitch:.109,roll:0,focus:[-.7,69.5,-2.8],width:32,height:41},
  foot:{yaw:-.882,pitch:.85,roll:.115,focus:[9.8+instepGain*.58,2.14,0],width:25.5,height:25.6},
  toes:{yaw:-1.119,pitch:.913,roll:.06,focus:[17.06+instepGain,1.48,0],width:12.25,height:13.2},
  stand:{yaw:-1.048,pitch:.665,roll:0,focus:[10.48+instepGain*.58,2.29,0],width:20.2,height:22.3},
  heel:{yaw:1.02,pitch:-.14,roll:-.19,focus:[1,5,0],width:19,height:18}
}
const pairs={
  all:{yaw:-.965,pitch:.226,roll:0,focus:[2,42,0],width:56,height:115},
  cuff:{yaw:-1.161,pitch:.103,roll:0,focus:[-.7,69,0],width:55,height:47},
  foot:{yaw:-1.31,pitch:.90,roll:0,focus:[10.15+instepGain*.58,1.96,0],width:26,height:29.4},
  toes:{yaw:-1.49,pitch:.925,roll:.015,focus:[17.1+instepGain,1.45,0],width:22.1,height:15.2},
  stand:{yaw:-1.34,pitch:.615,roll:0,focus:[10.5+instepGain*.58,2.4,0],width:29,height:24.6},
  heel:{yaw:1.395,pitch:-.08,roll:0,focus:[1,5,0],width:25.4,height:20.8}
}
// Single-foot links keep enough horizontal room for a side profile on phones.
const profiles={
  point:{...singles.foot,view:'foot',side:'left',yaw:-.46,pitch:.34,roll:-.33,focus:[6.95,3.1,0],width:30,height:32.5},
  knit:{...singles.foot,view:'foot',side:'left',covered:true,zoom:1.15},
  front:{...singles.toes,view:'toes',side:'left',yaw:-1.57,pitch:.496,width:15,zoom:1.55},
  high:{...singles.toes,view:'toes',side:'left',yaw:-1.57,pitch:1.063,width:14.5,zoom:1.43},
  arch:{...singles.stand,view:'stand',side:'left',yaw:-.256,pitch:.227,width:28.9,zoom:.965},
  achilles:{...singles.heel,view:'heel',side:'left',yaw:-.003,pitch:.085,zoom:.981},
  lateral:{...singles.stand,view:'stand',side:'right',yaw:-.421,pitch:.269,width:29.6},
  fifth:{...singles.toes,view:'toes',side:'right',yaw:-.041,pitch:.202,width:16.6,zoom:1.48}
}
let framing=pairs.all
let angle,tilt,roll,scale,zoom=1,viewName='all'
let dirty=true,footprintDirty=true,floor
let side='both',solo=false,mode='pull',playback=null
let swaying=false,phase=0
const selected=()=>feet.filter(f=>side==='both'||f.side===side)
const displayed=()=>feet.filter(f=>f.model.visible)
const panelSpace=()=>innerWidth<=900||innerHeight<=600?0:
  (innerWidth<=1130?220:254)+clamp(innerWidth*.033,22,66)
function render(){
  stage.rotation.set(tilt,angle,roll,'ZXY')
  model.position.set(...framing.focus).multiplyScalar(-1)
  const visible=displayed()
  // Keep the close-up centred on the moving pads when the ankle turns.
  if(viewName==='toes'){
    model.position.set(0,0,0)
    for(const f of visible){
      const focus=framing.focus.slice()
      pointSegment(focus,0,f.bones.point)
      model.position.sub(vec(...focus))
    }
    model.position.divideScalar(visible.length)
  }
  const portrait=innerWidth/innerHeight<.79
  stage.position.x=-panelSpace()*.5/scale
  let y=portrait?-innerHeight*.075:40
  if(longView()){
    y=innerWidth<=740&&innerHeight>510?-16:innerHeight*.058+max(0,820-innerHeight)*.05
  }else if(!solo&&innerWidth<=740&&innerHeight>510){
    // Keep the toe tips above the phone toolbar at the default zoom.
    const extent={all:11.1,foot:10.3,toes:4.5,stand:9.9,heel:5.8}
    const bottom=innerHeight>740?180:140
    y=max(y,extent[viewName]*scale/zoom+bottom-innerHeight/2)
  }
  stage.position.y=y/scale
  for(const f of visible){
    footprintDirty||=f.changed
    f.prepare()
  }
  if(upright()&&footprintDirty){
    floor.update(renderer,scene)
    footprintDirty=false
  }
  renderer.setRenderTarget(shadow)
  for(const f of visible){f.sock.layers.enable(1);f.sock.material=f.shade}
  renderer.render(scene,sun)
  for(const f of visible){f.sock.layers.disable(1);f.sock.material=f.fabric}
  renderer.setRenderTarget(null);renderer.render(scene,camera)
  dirty=false
}
function resize(){
  const w=innerWidth,h=innerHeight
  const ratio=min(devicePixelRatio,2,2560/max(w,h))
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio)
  if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))renderer.setSize(w,h,false)
  const v=framing
  let usable=h<650?h-65:h
  if(longView()){
    if(w<=740&&h>510)usable=max(h*.52,h-274)
    else if(w<=1120&&h>510)usable=h-125
    else if(h<780)usable=h-78
  }
  scale=min((w-panelSpace())/v.width,usable/v.height)*zoom
  camera.left=-w/(2*scale);camera.right=-camera.left
  camera.top=h/(2*scale);camera.bottom=-camera.top
  camera.updateProjectionMatrix()
  $('#scale').textContent=Math.round(zoom*100)+'%'
  dirty=true
}
function view(name=viewName,frame=(solo?singles:pairs)[name]){
  releaseSkirt()
  viewName=name
  framing=frame
  const standing=upright()
  if(standing&&!floor){
    floor=ground()
    model.add(floor.plane)
  }
  if(floor){
    floor.plane.visible=standing
    floor.plane.material.uniforms.studio.value=longView()
  }
  pleats.visible=longView()
  if(!pleats.visible){
    setSway(false,true)
    drape.restore()
  }
  const extent=longView()?72:31
  sun.left=sun.bottom=-extent
  sun.right=sun.top=extent
  sun.updateProjectionMatrix()
  project.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)
  document.body.classList.toggle('standing',name==='stand')
  document.body.classList.toggle('suspended',!standing)
  document.body.classList.toggle('studio',longView())
  document.body.classList.toggle('detail',name==='cuff')
  for(const f of feet){
    f.model.visible=!solo||side===f.side
    f.place(solo)
    if(f.standing!==standing){f.standing=standing;f.pose()}
  }
  footprintDirty=true
  angle=frame.yaw;tilt=frame.pitch;roll=frame.roll;zoom=frame.zoom??1
  for(const el of document.querySelectorAll('[data-view]'))el.setAttribute('aria-pressed',String(el.dataset.view===name))
  hint()
  resize()
}
addEventListener('resize',resize)
const instructions={pull:'轻拖拉起 · 用力拉破 · 拖动背景旋转',cut:'点按勾破一针 · 沿织物划动剪开',orbit:'拖动旋转 · 滚轮或双指缩放'}
function hint(){
  if(drape.grab){tip.textContent='已抓住裙摆 · 横拖展开 · 松手回落';return}
  if(mode==='pull'&&longView()){
    tip.textContent='拖动裙摆或丝袜 · 拖动背景旋转'
    return
  }
  const open=selected().some(f=>f.cloth.open||f.bare)
  tip.textContent=mode==='pull'&&open?'上下拖动单根脚趾 · 拖动空白处旋转':instructions[mode]
}
function setMode(m){
  releaseSkirt()
  mode=m
  for(const el of document.querySelectorAll('[data-mode]'))el.setAttribute('aria-pressed',String(m===el.dataset.mode))
  hint()
  canvas.style.cursor=m==='cut'?'crosshair':'grab'
}
function select(target,only=solo&&target!=='both'){
  const reframe=only!==solo||only&&side!==target
  solo=only
  side=target
  if(reframe)view()
  syncControls()
}
function reset(){
  setSway(false,true)
  drape.restore()
  for(const f of selected())f.reset()
  syncControls()
}
function demo(on,clothOnly=false){
  if(!on&&playback===null)return
  playback=on?{time:0,broken:false,tip:false,clothOnly}:null
  for(const f of selected())f.release()
  $('#auto').setAttribute('aria-pressed',String(on))
  $('#auto span').textContent=on?'停止':'演示'
  if(on){
    reset()
    view('foot',solo?profiles.knit:pairs.foot)
    setMode('pull')
    tip.textContent='轻拉回弹 · 再拉开脚背织物'
  }else hint()
}
function animateDemo(elapsed){
  const demoState=playback
  demoState.time+=elapsed
  const t=demoState.time
  if(t<5.4){
    angle=framing.yaw+(solo?.09:.055)*sin(t*PI*2/5.4)
    for(const {cloth} of selected()){
      const id=at(37,23)
      if(t>.23&&t<2.75){
        if(!cloth.grab)cloth.pick(id)
        const {start,target}=cloth.grab
        const load=t<1.3?.47*sin((t-.23)*PI/1.07):.5-.5*cos((t-1.3)*PI/1.45)
        const d=min(6.2,cloth.resistance)*load
        for(let k=0;k<3;k++)target[k]=start[k]+demoPull[k]*d
      }else if(t>=2.75&&!demoState.broken){
        cloth.rupture(id,demoPull)
      }
    }
    if(t>=2.75&&!demoState.broken){
      demoState.broken=true
      tip.textContent='横丝断开 · 沿针列抽丝'
    }else if(t>2.14&&t<2.75){
      tip.textContent='拉紧织物 · 针圈撑开'
    }
    dirty=true
    return
  }
  if(demoState.clothOnly){demo(false);return}
  if(!demoState.tip){
    demoState.tip=true
    view('toes')
    tip.textContent='拉起袜尖 · 沿接缝撕开'
  }
  animateTip(t-5.4)
}
function animateTip(t){
  if(t>=6.5){demo(false);view('toes');return}
  angle=framing.yaw+(solo?.24:.1)*sin(t*PI*2/6.5)
  for(const {cloth} of selected()){
    if(t>.35&&t<1.88){
      if(!cloth.grab)cloth.pick(at(41,5))
      const d=min(3.4,cloth.threshold)*(.5-.5*cos((t-.35)*PI/1.53))
      const {start,target}=cloth.grab
      target.set([start[0]+d*.68,start[1]+d*.77,start[2]+d*.2])
    }else if(t>=1.88&&!cloth.open)cloth.splitTip()
  }
  dirty=true
}

// Resolve visibility across both feet before locking a gesture to one.
// Raycasting a hidden sock would otherwise block the exposed toe behind it.
const ray=new T.Raycaster()
function pick(x,y){
  ray.setFromCamera(new T.Vector2(2*x/innerWidth-1,1-2*y/innerHeight),camera)
  if(pleats.visible){
    const hit=ray.intersectObject(pleats,false)[0]
    if(hit)return mode==='pull'?{skirtPoint:pleats.worldToLocal(hit.point)}:null
  }
  let nearest=Infinity,result=null
  for(const foot of displayed()){
    const {front,sock,bare}=foot
    const a=ray.intersectObjects(bare?[front.mesh]:[front.mesh,sock],false)[0]
    if(a&&a.distance<nearest){
      result={foot,a}
      nearest=a.distance
    }
  }
  let distance=(6/scale)**2
  for(const foot of displayed()){
    if(foot.bare||!foot.threadSegments.length)continue
    const r=ray.ray.clone().applyMatrix4(foot.model.matrixWorld.clone().invert())
    for(const yarn of foot.threadSegments){
      if(yarn.thread.snap||r.origin.distanceTo(yarn.a)>nearest+.14)continue
      const d=r.distanceSqToSegment(yarn.a,yarn.b)
      if(d<distance){distance=d;result={foot,yarn}}
    }
  }
  return result
}
function stitch({foot,a}){
  const {sock,model,cloth,fitted}=foot
  if(foot.bare)return null
  if(a.object!==sock){
    if(mode!=='pull')return null
    let nearest=null,distance=1.7**2
    const point=vec()
    for(const edge of cloth.boundary)for(const k of edge){
      model.localToWorld(point.fromArray(fitted,k*3))
      if(ray.ray.origin.distanceTo(point)>a.distance+.7)continue
      const d=ray.ray.distanceSqToPoint(point)
      if(d<distance){distance=d;nearest=k}
    }
    return nearest
  }
  const local=model.worldToLocal(a.point.clone())
  let best=Infinity,id=null
  for(const i of [a.face.a,a.face.b,a.face.c]){
    const j=at(i%(N+1),clamp(Math.floor(i/(N+1)),1,H-2))
    const d=local.distanceToSquared(vec().fromArray(fitted,j*3))
    if(d<best){id=j;best=d}
  }
  return id
}

const pointers=new Map()
function releaseSkirt(){
  if(!drape.grab)return
  drape.release()
  for(const pointer of pointers.values())if(pointer.drag?.type==='skirt')pointer.drag=null
  canvas.style.cursor='grab'
}
let pinch=null
const span=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
function cut(foot,id,run=false){
  if(id!=null&&foot.cloth.damage(id,2,run))foot.wake()
}
// A drag on each foot can proceed simultaneously. Two fingers on the
// same foot or a second finger on the background switch to pinch zoom.
canvas.onpointerdown=e=>{
  demo(false)
  const x=e.clientX,y=e.clientY
  const hit=e.button===0&&mode!=='orbit'?pick(x,y):null
  const {foot,a,yarn}=hit??{}
  const pointer={x,y,foot,drag:null}
  pointers.set(e.pointerId,pointer)
  canvas.setPointerCapture(e.pointerId)
  if(pointers.size>1&&(pinch||!foot||[...pointers.values()].some(p=>p!==pointer&&(!p.foot||p.foot===foot)))){
    releaseSkirt()
    for(const p of pointers.values()){p.foot?.release();p.drag=null}
    pinch={start:max(span(),5),zoom}
    hint()
    return
  }
  const drag={x,y,angle,tilt,type:'orbit'}
  pointer.drag=drag
  if(hit?.skirtPoint){
    drag.type='skirt'
    drape.pick(hit.skirtPoint)
    canvas.style.cursor='grabbing'
    hint()
    return
  }
  if(!foot)return
  const {bare,cloth,front,motion,label}=foot
  if(yarn){
    if(mode==='cut'){
      cloth.breakThread(yarn.thread);Object.assign(drag,{type:'cut',last:null})
    }else{
      Object.assign(drag,{type:'yarn',thread:yarn.thread,at:yarn.at,offset:vec()})
    }
    foot.wake()
  }else{
    const toe=mode==='pull'&&(bare||cloth.open)&&a.object===front.mesh?front.owner[a.face.a]:-1
    if(toe>=0){
      motion.wave=false
      motion.hold={toe,angle:motion.values[toe]}
      Object.assign(drag,{type:'toe',toe,start:motion.hold.angle})
    }else{
      const id=stitch(hit)
      if(id==null){pointer.foot=null;return}
      Object.assign(drag,{type:mode,id,last:id})
      if(mode==='pull'){cloth.pick(id);foot.wake()}
      if(mode==='cut')cut(foot,id,true)
    }
  }
  foot.drag=drag
  select(foot.side)
  if(drag.type==='toe')tip.textContent=label+' · '+toeNames[drag.toe]+' · 上拖抬起，下拖蜷曲'
  if(drag.type==='yarn')tip.textContent=label+' · 轻拉细丝，继续拉伸可扯断'
  canvas.style.cursor=mode==='cut'?'crosshair':'grabbing'
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointermove=e=>{
  const p=pointers.get(e.pointerId)
  if(!p)return
  const x=p.x=e.clientX,y=p.y=e.clientY
  if(pinch&&pointers.size>=2){setZoom(pinch.zoom*span()/pinch.start);return}
  const {foot,drag}=p
  if(!drag)return
  const dx=x-drag.x,dy=y-drag.y
  if(drag.type==='orbit'){
    angle=drag.angle+dx*.011
    const next=drag.tilt+dy*.003
    tilt=longView()?clamp(next,.028,.49):clamp(next,viewName==='stand'?.135:-.92,1.1);dirty=true
    return
  }
  if(drag.type==='skirt'){
    // Draw the pinch slightly toward the viewer as the hand lifts it.
    const local=new T.Matrix3().setFromMatrix4(pleats.matrixWorld).transpose()
    const depth=.36*Math.abs(dx)+.78*max(0,-dy)
    drape.pull(vec(dx,-dy,depth).multiplyScalar(1/scale).applyMatrix3(local))
    return
  }
  const {cloth,motion}=foot
  // Orthogonal inverse includes the reflection. A quaternion alone would
  // reverse the apparent pull direction on the mirrored side.
  const toLocal=new T.Matrix3().setFromMatrix4(foot.model.matrixWorld).transpose()
  if(drag.type==='toe'&&motion.hold){
    motion.hold.angle=clamp(drag.start-dy/scale*.38,-.85,.72)
  }else if(drag.type==='yarn'){
    const {thread,offset}=drag
    offset.set(dx/scale,-dy/scale,Math.hypot(dx,dy)*.76/scale).applyMatrix3(toLocal)
    if(!cloth.pluck(thread,drag.at,offset.toArray())){
      p.drag=foot.drag=null;tip.textContent=foot.label+' · 细丝已断开'
    }
    foot.wake()
  }else if(drag.type==='cut'){
    const hit=pick(x,y)
    if(hit?.foot!==foot){drag.last=null;return}
    if(hit.yarn){cloth.breakThread(hit.yarn.thread);foot.wake();return}
    const id=stitch(hit),last=drag.last
    if(id!==null&&last!==null){
      const di=((id%N-last%N+1.5*N)%N)-N/2,dj=Math.floor(id/N)-Math.floor(last/N)
      const n=max(Math.abs(di),Math.abs(dj))
      for(let k=1;k<n&&n<14;k++)cut(foot,at(last%N+Math.round(di*k/n),Math.floor(last/N)+Math.round(dj*k/n)))
    }
    cut(foot,id);drag.last=id
  }else if(cloth.grab){
    const {start,target}=cloth.grab
    const v=vec(dx/scale,-dy/scale,0)
    const amount=v.length()
    const ratio=amount/cloth.resistance
    tip.textContent=foot.label+' · '+(ratio>.82?'即将断裂 ':'拉伸进度 ')+Math.round(min(1,ratio)*100)+'%'
    v.z=min(6,.12+amount*.95)
    v.clampLength(0,12).applyMatrix3(toLocal)
    const k=3*drag.id
    v.applyAxisAngle(vec(0,0,1),pullAngle(surface.upright[k],surface.upright[k+1],foot.bones))
    vec().fromArray(start).add(v).toArray(target)
    if(ratio>=1){
      cloth.rupture(drag.id,v.toArray());p.drag=foot.drag=null
      tip.textContent=foot.label+' · 丝袜已撕破'
    }
    foot.wake()
  }
}
function releasePointer(id){
  const p=pointers.get(id)
  if(p?.drag?.type==='skirt')drape.release()
  p?.foot?.release()
  pointers.delete(id)
  if(pointers.size<2)pinch=null
  if(!pointers.size){hint();canvas.style.cursor=mode==='cut'?'crosshair':'grab'}
}
canvas.onpointercancel=canvas.onlostpointercapture=e=>releasePointer(e.pointerId)
addEventListener('blur',()=>{
  for(const id of pointers.keys())releasePointer(id)
})
function setZoom(v){zoom=clamp(v,longView()?.89:.69,2.6);resize()}
canvas.onwheel=e=>{e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.0015))}
$('#in').onclick=()=>setZoom(zoom+.15)
$('#out').onclick=()=>setZoom(zoom-.15)
$('#scale').onclick=()=>{demo(false);view()}

// Toolbar commands act on the selected set. Reading a mixed selection
// never writes the first foot's values back into the second foot.
const toeNames=['小趾','第四趾','第三趾','第二趾','大脚趾']
const posePanel=$('#posture')
const joints=[
  ...[4,3,2,1,0].map(id=>[id,toeNames[id],-49,41]),
  ['splay','张开',0,100],['point','绷脚',0,Math.round(maxPoint*180/PI)],['lift','抬跟',0,100],
  ['stride','前后移位',-2.5,2.5,.1],['turn','脚尖外转',0,10]
]
for(const [id,label,low,high,step=1] of joints){
  const row=document.createElement('label')
  row.innerHTML='<span class="row">'+label+'<output for="pose-'+id+'"></output></span>'+
    '<input id="pose-'+id+'" data-joint="'+id+'" type="range" min="'+low+'" max="'+high+'" step="'+step+'" value="0">'
  posePanel.append(row)
}
const common=get=>{
  const [first,...rest]=selected(),v=get(first)
  return rest.every(f=>get(f)===v)?v:null
}
function toggle(id,value){
  $(id).setAttribute('aria-pressed',value===null?'mixed':String(value))
}
function updateRange(input,get,unit){
  const value=common(get)
  input.value=value??(get(feet[0])+get(feet[1]))/2
  input.style.setProperty('--v',100*(input.value-input.min)/(input.max-input.min)+'%')
  input.previousElementSibling.querySelector('output').textContent=value===null?'不同':value+unit
}
const pointInput=$('#pose-point')
const pointDegrees=f=>Math.round(f.motion.point*180/PI)
function syncControls(){
  swayLabel()
  for(const el of document.querySelectorAll('[data-side]'))el.setAttribute('aria-pressed',String(el.dataset.side===side))
  toggle('#solo',solo)
  $('#solo').textContent=solo?'同框':'单看'
  const wave=common(f=>f.motion.wave),bare=common(f=>f.bare)
  const pointing=common(f=>f.motion.pointing)
  toggle('#pointing',pointing)
  $('#pointing').textContent=pointing?'停止绷脚':'连续绷脚'
  toggle('#wave',wave);toggle('#bare',bare)
  $('#wave span').textContent=wave===true?'停止屈伸':'活动脚趾'
  $('#bare').textContent=bare===true?'显示丝袜':'隐藏丝袜'
  const done=selected().every(f=>f.cloth.open||f.cloth.peel)
  $('#rip').disabled=done
  $('#rip').textContent=done?(selected().every(f=>f.cloth.open)?'袜尖已开':'撕开中…'):'撕开袜尖'
  const color=common(f=>f.settings.color)
  $('#swatch').textContent='不同'
  for(const el of document.querySelectorAll('.samples button')){
    const active=el.style.getPropertyValue('--c')===color
    el.setAttribute('aria-pressed',String(active))
    if(active)$('#swatch').textContent=el.title
  }
  for(const el of document.querySelectorAll('[data-polish]'))
    el.setAttribute('aria-pressed',String(el.dataset.polish===common(f=>f.settings.polish)))
  for(const el of document.querySelectorAll('#fabric input'))
    updateRange(el,f=>f.settings[el.id],el.id==='denier'?' D':'%')
  for(const el of document.querySelectorAll('[data-joint]')){
    const key=el.dataset.joint
    if(key==='splay'||key==='lift')updateRange(el,f=>Math.round(100*f.motion[key]),'%')
    else if(key==='point')updateRange(el,pointDegrees,'°')
    else if(key==='stride'||key==='turn')updateRange(el,f=>f[key],key==='turn'?'°':' cm')
    else updateRange(el,f=>Math.round(180*f.motion.rest[key]/PI),'°')
  }
  $('#scope').textContent=side==='both'?'双脚':selected()[0].label
  hint()
}
function command(fn){
  demo(false)
  for(const f of selected())fn(f)
  syncControls()
  dirty=true
}
for(const el of document.querySelectorAll('[data-side]'))el.onclick=()=>{
  demo(false);select(el.dataset.side)
}
$('#solo').onclick=()=>{
  demo(false);select(side==='both'?'left':side,!solo)
}
$('#reset').onclick=()=>{demo(false);reset();setMode('pull');view()}
function swayLabel(){
  $('#sway').textContent=swaying?'停止抬跟':solo?'连续抬跟':'交替抬跟'
}
function setSway(on,immediate=false){
  swaying=on
  if(on)phase=0
  toggle('#sway',on)
  swayLabel()
  if(immediate)for(const f of feet)if(f.pulse){
    f.pulse=0;f.pose()
  }
}
$('#sway').onclick=()=>setSway(!swaying)
$('#pointing').onclick=()=>{
  const start=common(f=>f.motion.pointing)!==true
  if(start&&viewName==='toes')view('foot',solo?profiles.point:pairs.foot)
  command(f=>f.motion.cyclePoint(start))
}
$('#bare').onclick=()=>{
  const hide=common(f=>f.bare)!==true
  command(f=>f.showForm(hide));setMode('pull')
}
$('#rip').onclick=()=>{
  command(f=>{f.showForm(false);f.cloth.splitTip()})
  if(viewName!=='stand')view('toes')
  setMode('pull')
}
$('#wave').onclick=()=>{
  const start=common(f=>f.motion.wave)!==true
  if(longView()||viewName==='heel')view('toes')
  command(f=>{
    if(start)f.motion.time=0
    f.motion.wave=start
  })
}
$('#auto').onclick=()=>demo(playback===null,location.hash==='#tear'&&viewName==='foot')
for(const el of document.querySelectorAll('[data-mode]'))el.onclick=()=>{
  demo(false)
  if(el.dataset.mode==='cut')command(f=>f.showForm(false))
  setMode(el.dataset.mode)
}
for(const el of document.querySelectorAll('[data-view]'))el.onclick=()=>{demo(false);view(el.dataset.view)}
for(const el of document.querySelectorAll('[data-polish]'))el.onclick=()=>command(f=>f.material({polish:el.dataset.polish}))
function applyFabric(patch){
  command(f=>{
    f.material(patch)
    if(f.bare)f.showForm(false)
  })
}
for(const el of document.querySelectorAll('.samples button'))el.onclick=()=>applyFabric({color:el.style.getPropertyValue('--c')})
for(const el of document.querySelectorAll('#fabric input'))el.oninput=()=>applyFabric({[el.id]:Number(el.value)})
for(const tab of document.querySelectorAll('[data-tab]'))tab.onclick=()=>{
  for(const opt of document.querySelectorAll('[data-tab]')){
    opt.setAttribute('aria-pressed',String(opt===tab))
    $('#'+opt.dataset.tab).hidden=opt!==tab
  }
  $('#defaults').textContent=tab.dataset.tab==='posture'?'放松':'重置参数'
}
for(const el of document.querySelectorAll('[data-joint]'))el.oninput=()=>{
  const key=el.dataset.joint,value=Number(el.value)
  if(key==='point'){
    if(upright()||viewName==='toes')view('foot',solo?profiles.point:pairs.foot)
    command(f=>{
      f.motion.cyclePoint(false)
      f.motion.point=value===Math.round(ankleAngle*180/PI)?ankleAngle:value*PI/180
      f.pose()
    })
    return
  }
  if(key==='lift')setSway(false,true)
  const standing=['lift','stride','turn'].includes(key)
  if(standing&&!upright())view('stand')
  if(!standing&&(longView()||viewName==='heel'))view('toes')
  command(f=>{
    const m=f.motion
    if(key==='stride'||key==='turn'){f[key]=value;f.place();footprintDirty=true;return}
    if(key==='lift'){m.lift=value/100;f.pose();return}
    m.wave=false
    if(key==='splay')m.splay=value/100
    else m.rest[key]=clamp(value*PI/180,-.85,.72)
  })
}
$('#defaults').onclick=()=>{
  if(!posePanel.hidden)setSway(false,true)
  if(posePanel.hidden)applyFabric(defaults)
  else command(f=>{
    f.motion.rest.fill(0)
    f.motion.cyclePoint(false)
    f.motion.point=ankleAngle
    f.motion.wave=false
    f.motion.splay=f.motion.lift=0
    f.stride=f.turn=0
    f.pose()
  })
}
const panel=$('#panel')
function showPanel(on){
  panel.classList.toggle('open',on)
  $('#material').setAttribute('aria-expanded',String(on))
}
$('#material').onclick=()=>showPanel(!panel.classList.contains('open'))
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#panel,#material,.sides'))showPanel(false)})
$('#full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{tip.textContent='当前浏览器不支持全屏'}
}
if(!document.fullscreenEnabled)$('#full').style.display='none'
document.onfullscreenchange=()=>$('#full').title=document.fullscreenElement?'退出全屏':'全屏'
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='INPUT')return
  if(e.key.toLowerCase()==='r')$('#reset').click()
  if(e.key==='Escape'){demo(false);setSway(false);releaseSkirt();hint();showPanel(false)}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){angle+=e.key==='ArrowLeft'?-.1:.1;dirty=true}
})

let last=0
canvas.addEventListener('webglcontextrestored',()=>{footprintDirty=dirty=true})
function frame(now){
  // Advance the demonstration and dropped stitches by wall time even
  // on throttled tabs. Foot.advance caps work in the fixed-step solver.
  const elapsed=last?clamp((now-last)/1000,0,1):0
  last=now
  if(playback!==null)animateDemo(elapsed)
  // Keep both heels and the skirt on the same clock after a slow frame.
  if(swaying)phase+=min(elapsed,.06)*PI/1.04
  for(const f of feet){
    const wave=sin(phase)*(solo||f.side==='right'?1:-1)
    const pulse=swaying&&f.model.visible ? .9*max(0,wave)**2 : max(0,f.pulse-elapsed*3)
    if(f.advance(elapsed,pulse)&&selected().includes(f))syncControls()
    if(f.model.visible&&f.changed)dirty=true
  }
  if(pleats.visible&&drape.update(elapsed))dirty=true
  if(!upright()&&!posePanel.hidden&&feet.some(f=>f.motion.pointing&&f.model.visible))
    updateRange(pointInput,pointDegrees,'°')
  if(dirty)render()
  requestAnimationFrame(frame)
}
function linkedView(){
  const name=location.hash.slice(1)
  demo(false)
  setSway(false,true)
  const key=name==='instep'?'arch':name==='tear'?'knit':name
  const profile=Object.hasOwn(profiles,key)?profiles[key]:undefined
  solo=!!profile
  side=profile?.side??'both'
  const sceneName=profile?.view??(name==='natural'?'stand':name)
  const bare=!profile?.covered&&(!!profile||['toes','foot','stand'].includes(sceneName))
  // Pose the opening full-length shot once. Subsequent view changes
  // preserve the user's controls and the individual damage on each side.
  if(loading.isConnected&&(!name||name==='all')){
    const [right,left]=feet
    right.turn=4
    right.stride=2
    left.stride=-2
    left.motion.lift=.37
  }
  view(bare||profile||sceneName==='cuff'?sceneName:'all',profile)
  if(name==='point'){
    for(const f of selected()){
      f.motion.cyclePoint(false)
      f.motion.point=maxPoint
    }
    $('[data-tab=posture]').click()
  }
  for(const f of feet){
    f.showForm(bare)
    if(viewName==='stand'||profile)f.material({polish:name==='stand'||name==='arch'?'wine':'natural'})
  }
  setMode('pull');syncControls()
  if(name==='sway')setSway(true)
  if(name==='tear')demo(true,true)
}
addEventListener('hashchange',linkedView)
linkedView()
render();loading.remove();requestAnimationFrame(frame)
