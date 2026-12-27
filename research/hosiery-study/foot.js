import * as T from 'three'
import {N,H,at} from './form.js'
import {forefoot,rig,followToes,ToeMotion,posePoint,digits,supportHeight,liftHeel} from './toes.js'
import {padCenters} from './sculpt.js'
import {Stocking} from './stocking.js'
import {mannequin,textile} from './textile.js'

const {min,max,sin,cos}=Math
const vec=(...args)=>new T.Vector3(...args)
export const defaults=Object.freeze({color:'#181621',denier:20,strength:50,stretch:65,polish:'natural'})

// Share only the rest surface. Every moving buffer, solver, clock and
// material belongs to one foot, even when both receive the same command.
export class Foot{
  constructor(side,surface,map,projection){
    this.side=side
    this.label=side==='left'?'左脚':'右脚'
    this.surface=surface
    this.settings={...defaults}
    const stocking=new Stocking(surface,this.settings)
    this.standing=false
    this.model=new T.Group()
    this.front=forefoot(surface,mannequin(map,projection))
    const {fabric,shade,uniforms}=textile(this.settings)
    this.fabric=fabric
    this.shade=shade
    this.uniforms=uniforms
    this.fitted=stocking.p.slice()
    this.sock=mesh(surface.rest,fabric,stocking)
    this.geo=this.sock.geometry
    this.geo.setAttribute('original',this.geo.attributes.position.clone())
    this.front.mesh.layers.enable(2)
    this.sock.layers.enable(2)
    this.lines=new T.BufferGeometry()
    this.fibers=attr(60000,3)
    this.lines.setAttribute('position',this.fibers)
    this.silk=new T.LineSegments(this.lines,new T.LineBasicMaterial({
      color:this.settings.color,transparent:true,opacity:.56,depthWrite:false
    }))
    this.silk.frustumCulled=false
    this.silk.renderOrder=2
    this.threadSegments=[]
    this.model.add(this.front.mesh,this.sock,this.silk)
    this.solo=false
    this.reset(stocking)
  }
  place(solo=this.solo){
    // The source foot is anatomical left (+Z is medial). Reflect the
    // parent transform so rig coordinates, toe indices and UVs stay local.
    this.solo=solo
    const sign=this.side==='left'?1:-1
    const turn=this.standing?this.turn*Math.PI/180:0
    const step=this.standing?this.stride:0
    this.model.scale.z=sign
    this.model.rotation.y=sign*(turn-(solo?0:.067))
    this.model.position.set(step+(solo?0:sign*.38),0,solo?0:-sign*5.84)
  }
  reset(cloth=new Stocking(this.surface,this.settings)){
    this.drag=null
    this.motion=new ToeMotion()
    this.stride=this.turn=0
    this.cloth=cloth
    this.acc=this.awake=0
    this.version=-1
    this.showForm(false)
  }
  showForm(bare){
    this.bare=bare
    this.sock.visible=this.silk.visible=!bare
    this.pose()
  }
  material(patch){
    const s=Object.assign(this.settings,patch)
    this.front.mesh.material.uniforms.polish.value=s.polish==='wine'
    this.uniforms.dye.value.setStyle(s.color).convertLinearToSRGB()
    this.uniforms.denier.value=s.denier
    this.silk.material.color.setStyle(s.color)
  }
  pose(){
    const {motion,standing}=this
    this.place()
    this.bones=rig(motion.values,motion.spread,standing,motion.lift)
    this.front.mesh.material.uniforms.standing.value=standing
    this.front.pose(this.bones,!this.bare)
    this.changed=true
  }
  prepare(){
    if(this.changed&&!this.bare)updateMesh(this)
    updateContact(this)
    this.changed=false
  }
  wake(){
    this.awake=1.8
    this.changed=true
  }
  release(){
    if(this.cloth.grab||this.drag?.thread)this.wake()
    this.motion.hold=null
    this.cloth.release()
    this.drag=null
  }
  advance(elapsed){
    const {cloth,motion}=this,peeling=!!cloth.peel
    if(cloth.grab||this.drag?.thread||cloth.runs.length||peeling)this.wake()
    if(this.awake>0){
      if(cloth.runs.length||peeling)cloth.propagate(elapsed)
      if(peeling&&cloth.open)motion.wave=true
      this.acc+=min(.042,elapsed)
      while(this.acc>=1/120){cloth.step();this.acc-=1/120}
      this.awake-=min(.042,elapsed)
      this.changed=true
    }
    if(motion.step(elapsed,cloth.open||this.bare))this.pose()
    return peeling&&cloth.open
  }
}

const attr=(n,size)=>new T.BufferAttribute(new Float32Array(n*size),size)
function copyRings(buffer,src){
  for(let j=0;j<H;j++){
    const begin=3*j*N
    buffer.array.set(src.subarray(begin,begin+3*N),3*j*(N+1))
    buffer.array.set(src.subarray(begin,begin+3),3*(j*(N+1)+N))
  }
  buffer.needsUpdate=true
}
function smoothSeam(g){
  g.computeVertexNormals()
  const normal=g.attributes.normal
  for(let j=0;j<H;j++){
    const a=j*(N+1),b=a+N
    for(let k=0;k<3;k++){
      const v=(normal.array[a*3+k]+normal.array[b*3+k])*.5
      normal.array[a*3+k]=normal.array[b*3+k]=v
    }
  }
}
function mesh(source,material,cloth){
  const g=new T.BufferGeometry()
  const count=(N+1)*H,uv=attr(count,2),p=attr(count,3)
  for(let j=0;j<H;j++)for(let i=0;i<=N;i++)uv.setXY(j*(N+1)+i,i/N,j)
  copyRings(p,source)
  g.setAttribute('position',p);g.setAttribute('uv',uv)
  g.setIndex(new T.BufferAttribute(cloth.tri.slice(0,cloth.count),1))
  smoothSeam(g)
  const m=new T.Mesh(g,material)
  m.frustumCulled=false
  return m
}

function updateMesh(foot){
  const {fitted,cloth,bones,surface,geo,lines,fibers,threadSegments,drag}=foot
  fitted.set(cloth.p)
  followToes(fitted,bones,surface)
  copyRings(geo.attributes.position,fitted)
  if(foot.version!==cloth.version){
    copyRings(geo.attributes.original,cloth.rest)
    geo.index.array.fill(0);geo.index.array.set(cloth.tri.subarray(0,cloth.count))
    geo.index.needsUpdate=true;geo.setDrawRange(0,cloth.count)
    foot.version=cloth.version
  }
  smoothSeam(geo);geo.boundingSphere=null
  let count=0
  function line(a,b){
    if(count>=fibers.count)return
    fibers.setXYZ(count++,a.x,a.y,a.z)
    fibers.setXYZ(count++,b.x,b.y,b.z)
  }
  const point=(id,p=fitted)=>vec().fromArray(p,3*id)
  for(const [a,b] of cloth.boundary){
    const u=point(a),v=point(b)
    line(u,v)
    const w=u.clone().lerp(v,.48)
    w.x+=.092*sin(a*37);w.y+=.085*cos(b*71);w.z+=.067*sin(a*11)
    line(u,w);line(v,w)
    if((cloth.open||cloth.peel)&&a<15*N&&b<15*N){
      // Short loops and broken ends caught along the newly opened rim.
      for(let i=0;i<6;i++){
        const start=u.clone().lerp(v,i/6),end=u.clone().lerp(v,(i+1)/6)
        const seed=a*8+i,length=.08+.14*(.5+.5*sin(seed*39))**4
        const loop=start.clone().lerp(end,.5)
        loop.x+=length;loop.y+=.055*sin(31*seed);loop.z+=.084*cos(17*seed)
        line(start,loop)
        if(sin(41*seed)>.04)line(loop,end)
      }
    }
  }
  threadSegments.length=0
  const byStart=new Map(cloth.threads.map(t=>[t.a,t]))
  for(const thread of cloth.threads){
    const {a,b,snap}=thread
    const span=(b-a+N)%N
    const A=point(a),B=point(b),restA=point(a,cloth.rest),restB=point(b,cloth.rest)
    // Between adjacent rungs, finer filaments share the endpoint motion.
    const next=byStart.get(a+N)
    if(!snap&&next&&!next.snap&&next.b===b+N&&drag?.thread!==thread){
      const count=span<=2?4:2
      for(let k=1;k<count;k++){
        const f=(k+.06*sin(a*19+k))/count
        const u=A.clone().lerp(point(next.a),f)
        const v=B.clone().lerp(point(next.b),f+.047*sin(b*11+k))
        const m=u.clone().lerp(v,.52)
        m.y-=.03+.024*sin(17*a+k)
        line(u,m);line(m,v)
      }
    }
    const lift=min(1,(A.distanceTo(restA)+B.distanceTo(restB))*.72)
    for(let side=0;side<2;side++){
      let last=side?B:A
      for(let i=1;i<=9;i++){
        const t=i/18*(1-snap*(.68+.16*sin(a))),f=side?1-t:t
        const w=A.clone().lerp(B,f)
        const u=span*f,l=Math.floor(u),j=Math.floor(a/N)
        const arc=point(at(a%N+l,j),surface.rest).lerp(point(at(a%N+l+1,j),surface.rest),u-l)
        w.addScaledVector(arc.sub(point(a,surface.rest).lerp(point(b,surface.rest),f)),1-lift)
        if(drag?.thread===thread&&!snap)w.addScaledVector(drag.offset,min(f/drag.at,(1-f)/(1-drag.at)))
        w.y-=t*snap*(1+.43*sin(a*13))
        w.x+=.52*t*snap*sin(a+i*.39)
        if(!snap)threadSegments.push({thread,a:last,b:w,at:side?1-(i-.5)/18:(i-.5)/18})
        line(last,w);last=w
      }
    }
  }
  lines.setDrawRange(0,count);fibers.needsUpdate=true
}


const reference=new Float32Array(3),jointPoint=vec()
function updateContact({model,front,motion,bones}){
  model.updateWorldMatrix(true,false)
  const {start,end,flex}=front.mesh.material.uniforms
  flex.value.set(motion.values)
  digits.forEach(([root,tip,axis,r,h],i)=>{
    for(const dst of [start,end]){
      const distal=dst===end
      const [x,y,z]=distal?padCenters[i]:[root+(tip-root)*.112,h+.14,axis]
      posePoint(x,y,z,bones,i,reference,0)
      if(bones.standing)reference[1]=supportHeight(...reference)
      liftHeel(reference,0,bones.lift)
      jointPoint.fromArray(reference).applyMatrix4(model.matrixWorld).toArray(dst.value,4*i)
      dst.value[4*i+3]=r*(distal ? .876:.956)
    }
  })
}
