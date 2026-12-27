import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Fabric,splitHoodie} from './garment.js'
import {printSweatshirt} from './style.js'
import {Puppet} from './motion.js'

const $=s=>document.querySelector(s)
const all=s=>document.querySelectorAll(s)
const V=(...a)=>new T.Vector3(...a)
const {sin,cos,min,max,abs,hypot,PI}=Math
const {clamp,smoothstep}=T.MathUtils
const canvas=$('canvas'),hint=$('#hint'),thread=$('#thread')
const defaultHint=hint.textContent

async function init(){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,20)
  const model=$('#model')
  const bytes=Uint8Array.from(atob(model.textContent),c=>c.charCodeAt(0))
  model.remove()
  const {scene:character,animations}=await new GLTFLoader().parseAsync(bytes.buffer,'')
  scene.add(character)
  let body
  character.traverse(o=>{if(o.isSkinnedMesh)body=o})
  character.updateMatrixWorld(true)
  body.frustumCulled=false
  const cloth=new Fabric(splitHoodie(body))
  scene.add(cloth.mesh)
  printSweatshirt(cloth)
  cloth.tint($('[data-color][aria-pressed=true]').dataset.color)
  const rig=new Puppet(character,animations[0])

  const light=(x,y,z,c,k)=>{
    const l=new T.DirectionalLight(c,k)
    l.position.set(x,y,z);scene.add(l)
  }
  scene.add(new T.HemisphereLight(0xfffaff,0xffe2cf,1.55))
  light(-3,5,4,0xfff0de,2.05)
  light(4,1,3,0xd5e3ff,.85)
  light(2,3,-4,0xf5fbff,2.65)
  const shadow=document.createElement('canvas');shadow.width=shadow.height=128
  const ctx=shadow.getContext('2d'),fade=ctx.createRadialGradient(64,64,0,64,64,64)
  fade.addColorStop(0,'#24212c');fade.addColorStop(.37,'#24212c92');fade.addColorStop(1,'#24212c00')
  ctx.fillStyle=fade;ctx.fillRect(0,0,128,128)
  const map=new T.CanvasTexture(shadow)
  for(const [x,z,w,h,opacity] of [[.05,-.08,1.5,1,.22],[-.1,.07,.29,.57,.52],[.1,.07,.29,.57,.52]]){
    const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({transparent:true,depthWrite:false,map,opacity}))
    plane.rotation.x=-PI/2;plane.position.set(x,-.004,z);scene.add(plane)
  }

  const nearest=pt=>cloth.nodes.reduce((k,n,i)=>n.rest.distanceToSquared(pt)<cloth.nodes[k].rest.distanceToSquared(pt)?i:k,0)
  const tags=[
    {el:$('#sleeve'),id:nearest(V(-.495,1.144,.106))},
    {el:$('#hem'),id:nearest(V(.102,.923,.128))}
  ]
  let mode='pull',view='full',yaw=.12,pitch=.085,zoom=1,scale=1
  let drag=null,demo=null,showTags=true,pinch=null
  const pointers=new Map()
  const screen=v=>{const p=v.clone().project(camera);return {x:(1+p.x)*innerWidth/2,y:(1-p.y)*innerHeight/2}}
  function frameCamera(){
    const w=innerWidth,h=innerHeight,compact=w<=840,land=h<=540&&w>570
    const near=view==='near',top=land?53:w<=570?110:compact?72:82
    const bottom=land?62:compact?170:138
    const area=max(h*.48,h-top-bottom)
    scale=min(area/(near?1.12:1.91),w/(near?1.1:1.31))*zoom
    const center=V(0,near?1.26:.89,0)
    const dir=V(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch))
    camera.position.copy(center).addScaledVector(dir,5)
    camera.lookAt(center)
    const offset=(top-bottom)/(2*scale)
    camera.top=h/(2*scale)+offset;camera.bottom=-h/(2*scale)+offset
    camera.left=-w/(2*scale);camera.right=-camera.left
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    $('#zoom').textContent=Math.round(zoom*100)+'%'
  }
  function resize(){
    renderer.setPixelRatio(min(devicePixelRatio,2,2400/max(innerWidth,innerHeight)))
    renderer.setSize(innerWidth,innerHeight,false);frameCamera()
  }
  addEventListener('resize',resize);resize()
  const cast=new T.Raycaster()
  function hit(x,y){
    cast.setFromCamera(new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),camera)
    body.computeBoundingSphere()
    const h=cast.intersectObjects([cloth.mesh,body],false)[0]
    if(!h||h.object!==cloth.mesh)return null
    return [h.face.a,h.face.b,h.face.c].map(i=>cloth.renderMap[i]).reduce((a,b)=>
      cloth.nodes[a].base.distanceToSquared(h.point)<cloth.nodes[b].base.distanceToSquared(h.point)?a:b)
  }
  function mark(){
    for(const {el,id} of tags){
      const p=screen(cloth.nodes[id].visible)
      const left=el.id==='sleeve',space=left?p.x:innerWidth-p.x
      const lead=min(innerWidth>840?98:58,space-(innerWidth>840?116:79))
      el.style.setProperty('--lead',max(6,lead)+'px')
      el.hidden=!!drag||!!demo||mode!=='pull'||!showTags||space<(innerWidth<=840?81:136)||p.y<100||p.y>innerHeight-120
      if(!el.hidden){el.style.left=p.x+'px';el.style.top=p.y+'px'}
    }
    thread.toggleAttribute('hidden',!cloth.pin)
    if(cloth.pin){
      const p=screen(cloth.pin.visible)
      const q=screen(drag.origin.clone().add(drag.delta))
      const [line,grip,end]=thread.children
      for(const [k,v] of Object.entries({x1:p.x,y1:p.y,x2:q.x,y2:q.y}))line.setAttribute(k,v)
      for(const [e,v] of [[grip,p],[end,q]]){e.setAttribute('cx',v.x);e.setAttribute('cy',v.y)}
    }
  }
  function press(id,x,y){
    cloth.pick(id);rig.grab(cloth.pin)
    drag={x,y,origin:cloth.pin.visible.clone(),delta:V()}
    canvas.style.cursor='grabbing'
    hint.textContent=rig.sleeve>.5?'牵动袖子 · 松手回弹':'牵动衣身 · 松手回弹'
  }
  function pull(dx,dy){
    const r=hypot(dx,dy)/scale
    const depth=min(.155,r*.38)
    drag.delta.set(dx/scale,-dy/scale,depth).clampLength(0,.48).applyQuaternion(camera.quaternion)
    rig.aim.copy(drag.delta).multiplyScalar(Number($('#gain').value)/100)
  }
  function release(){
    drag=null;cloth.release();rig.aim.set(0,0,0)
    canvas.style.cursor='grab'
    hint.textContent=mode==='pull'?defaultHint:'拖动画面旋转 · 滚轮或双指缩放'
  }
  function setZoom(v){zoom=clamp(v,.65,2.2);frameCamera()}
  function selected(list,active){for(const el of all(list))el.setAttribute('aria-pressed',String(el===active))}
  function setMode(v){
    mode=v;selected('[data-mode]',$('[data-mode='+v+']'));release()
  }
  function setView(v){
    view=v;selected('[data-view]',$('[data-view='+v+']'));setZoom(1)
  }
  function stop(){
    demo=null;release()
    $('#play').setAttribute('aria-pressed','false')
    $('#play span').textContent='自动演示'
  }
  function restore(){
    stop();cloth.reset();rig.reset();yaw=.12;pitch=.085;showTags=true
    setView('full');setMode('pull')
  }
  function startDemo(only=null){
    restore();demo={time:0,phase:-1,only}
    $('#play').setAttribute('aria-pressed','true');$('#play span').textContent='停止演示'
  }
  function play(dt){
    demo.time+=dt
    const slot=demo.only??Math.floor(demo.time/3.2),t=demo.time%3.2
    if(slot>=2||(demo.only!==null&&demo.time>=3.2)){stop();return}
    if(slot!==demo.phase){demo.phase=slot;press(tags[slot].id,0,0)}
    if(t<2.02){
      const factor=smoothstep(t,.12,1.36)
      pull((slot ? .35 : -.36)*scale*factor,(slot ? -.055 : -.225)*scale*factor)
    }else if(cloth.pin){release();hint.textContent='松开 · 自然回稳'}
  }
  const span=()=>{const [a,b]=pointers.values();return hypot(a.x-b.x,a.y-b.y)}
  function down(e,id){
    if(e.button!==0)return
    if(demo)stop()
    const {clientX:x,clientY:y,pointerId:key}=e
    canvas.setPointerCapture(key)
    pointers.set(key,{x,y})
    if(pointers.size>1){release();pinch={initial:zoom,d:max(5,span())};return}
    const k=mode==='pull'?(id??hit(x,y)):null
    if(k!==null)press(k,x,y)
    else{drag={orbit:true,x,y,yaw,pitch};canvas.style.cursor='grabbing'}
  }
  canvas.onpointerdown=e=>down(e)
  for(const {el,id} of tags){
    el.onpointerdown=e=>down(e,id)
    el.onclick=e=>{if(!e.detail)startDemo(tags.findIndex(tag=>tag.id===id))}
  }
  canvas.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return
    const x=e.clientX,y=e.clientY
    pointers.set(e.pointerId,{x,y})
    if(pinch&&pointers.size>=2){setZoom(pinch.initial*span()/pinch.d);return}
    if(!drag)return
    const dx=x-drag.x,dy=y-drag.y
    if(drag.orbit){yaw=drag.yaw-dx*.009;pitch=clamp(drag.pitch+dy*.005,-.49,.57);showTags=false;frameCamera()}
    else pull(dx,dy)
  }
  function up(e){
    if(!pointers.delete(e.pointerId))return
    pinch=null;release()
  }
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=up
  addEventListener('blur',()=>{pointers.clear();pinch=null;stop()})
  canvas.onwheel=e=>{e.preventDefault();if(!drag)setZoom(zoom*Math.exp(-e.deltaY*.0014))}
  $('#plus').onclick=()=>setZoom(zoom+.15)
  $('#minus').onclick=()=>setZoom(zoom-.15)
  $('#zoom').onclick=()=>setZoom(1)
  $('#reset').onclick=restore
  $('#play').onclick=()=>demo?stop():startDemo()
  for(const el of all('[data-view]'))el.onclick=()=>{stop();setView(el.dataset.view)}
  for(const el of all('[data-mode]'))el.onclick=()=>{stop();setMode(el.dataset.mode)}
  for(const el of all('[data-color]'))el.onclick=()=>{
    selected('[data-color]',el);cloth.tint(el.dataset.color)
  }
  $('#gain').oninput=e=>{
    $('#strength').textContent=e.target.value+'%'
    if(cloth.pin)rig.aim.copy(drag.delta).multiplyScalar(Number(e.target.value)/100)
  }
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(e.key.toLowerCase()==='r')restore()
    if(e.key==='Escape')stop()
  })
  const diff=V()
  let last=performance.now()
  function loop(now){
    const dt=clamp((now-last)*.001,.001,.05);last=now
    if(demo)play(dt)
    rig.step(dt)
    character.updateMatrixWorld(true)
    cloth.updateBase()
    if(cloth.pin){
      diff.copy(drag.origin).add(drag.delta).sub(cloth.pin.base)
      diff.clampLength(0,.23-.12*rig.sleeve)
    }
    cloth.step(dt,diff);cloth.draw();mark()
    renderer.render(scene,camera)
    requestAnimationFrame(loop)
  }
  loop(last)
  document.body.classList.add('ready')
}
init().catch(err=>{
  console.error(err)
  $('#loading').textContent='加载失败，请用支持 WebGL 2 的浏览器重新打开。'
})
