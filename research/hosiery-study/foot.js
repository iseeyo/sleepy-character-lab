import {filaments} from './filaments.js'
import * as T from 'three'
import {N,H} from './form.js'
import {forefoot,rig,followToes,ToeMotion,posePoint,digits,supportHeight,liftHeel,pointSegment} from './toes.js'
import {padCenters} from './sculpt.js'
import {Stocking} from './stocking.js'
import {mannequin,textile} from './textile.js'

const {min}=Math
const vec=(...args)=>new T.Vector3(...args)
export const defaults=Object.freeze({color:'#181621',denier:20,gloss:50,strength:50,stretch:65,polish:'natural'})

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
    this.geo.setAttribute('deformation',attr((N+1)*H,3))
    this.geo.setAttribute('wale',attr((N+1)*H,3))
    this.front.mesh.layers.enable(2)
    this.sock.layers.enable(2)
    this.lines=new T.BufferGeometry()
    this.fibers=attr(60000,3)
    this.lines.setAttribute('position',this.fibers)
    this.lines.setAttribute('color',attr(this.fibers.count,4))
    this.silk=new T.LineSegments(this.lines,new T.LineBasicMaterial({
      color:this.settings.color,transparent:true,vertexColors:true,depthWrite:false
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
    this.pulse=0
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
    this.uniforms.gloss.value=s.gloss/50
    this.silk.material.color.setStyle(s.color)
    if('denier' in patch&&this.cloth.boundary.length)this.changed=true
  }
  pose(repeat=false){
    const {motion,standing}=this
    this.place()
    this.bones=rig(motion.values,motion.spread,standing,motion.lift+(1-motion.lift)*this.pulse,motion.point)
    this.front.mesh.material.uniforms.standing.value=standing
    this.front.pose(this.bones,!this.bare,repeat)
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
  advance(elapsed,pulse=this.pulse){
    const {cloth,motion}=this,peeling=!!cloth.peel
    if(cloth.grab||this.drag?.thread||cloth.runs.length||cloth.tears.length||peeling)this.wake()
    if(this.awake>0){
      if(cloth.runs.length||cloth.tears.length||peeling)cloth.propagate(elapsed)
      if(peeling&&cloth.open)motion.wave=true
      this.acc+=min(.042,elapsed)
      while(this.acc>=1/120){cloth.step();this.acc-=1/120}
      this.awake-=min(.042,elapsed)
      this.changed=true
    }
    const flex=motion.step(elapsed,cloth.open||this.bare,this.standing)
    if(flex||pulse!==this.pulse){
      this.pulse=pulse
      this.pose(!flex&&this.standing)
    }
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
  const {fitted,cloth,bones,surface,geo}=foot
  fitted.set(cloth.p)
  followToes(fitted,bones,surface)
  copyRings(geo.attributes.position,fitted)
  copyRings(geo.attributes.deformation,cloth.deformation())
  // Interpolate the yarn direction across triangles. Do not sample the
  // opposite side of a cut when computing the tangent on its lip.
  const wale=geo.attributes.wale
  for(let j=0;j<H;j++)for(let i=0;i<=N;i++){
    const k=j*N+i%N,l=j*N+(i+N-1)%N
    const a=3*(j&&(!cloth.holes[k-N]||!cloth.holes[l-N])?k-N:k)
    const b=3*(j<H-1&&(!cloth.holes[k]||!cloth.holes[l])?k+N:k)
    wale.setXYZ(j*(N+1)+i,fitted[b]-fitted[a],fitted[b+1]-fitted[a+1],fitted[b+2]-fitted[a+2])
  }
  wale.needsUpdate=true
  if(foot.version!==cloth.version){
    geo.index.array.fill(0);geo.index.array.set(cloth.tri.subarray(0,cloth.count))
    geo.index.needsUpdate=true;geo.setDrawRange(0,cloth.count)
    foot.version=cloth.version
  }
  smoothSeam(geo);geo.boundingSphere=null
  filaments(foot)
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
      pointSegment(reference,0,bones.point)
      if(bones.standing)reference[1]=supportHeight(...reference)
      liftHeel(reference,0,bones.lift)
      jointPoint.fromArray(reference).applyMatrix4(model.matrixWorld).toArray(dst.value,4*i)
      dst.value[4*i+3]=r*(distal ? .876:.956)
    }
  })
}
