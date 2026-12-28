import * as T from 'three'
import {hemHeight} from './leg.js'
import {Drape,panels,columns,rows,spacing,section} from './drape.js'

// One continuous knife-pleated skirt around both legs. Each pleat folds
// back underneath its neighbour, with a rounded return at the outer edge.
// Columns specify angular travel, pleat depth and occlusion.
const crease=[
  [0,.53,.52],[.049,.87,.82],[.113,1,1],[.175,.988,.99],
  [.282,.91,.983],[.39,.83,.976],[.496,.76,.96],[.603,.7,.944],
  [.71,.64,.928],[.815,.57,.894],[.92,.49,.86],[1.008,.37,.7],
  [1.027,.264,.48],[.981,.155,.34],[.917,0,.29],[.937,.11,.34]
]
const levels=[0,.055,.14,.29,1,1.55,2.1,3,4.5,6,7.5,9,10.5,12,13.5,15,16.5,18,19.5,21,22.5,24,30,40,70,200]
const ring=panels*crease.length
const lining=[0,.12,.32,.6]
export function skirt(){
  const positions=[],uv=[],indices=[]
  for(const h of levels){
    const {rx,rz,twist}=section(h),t=Math.min(1,h/27)
    const inset=h===0?.132:h<.1?.037:0
    for(let i=0;i<ring;i++){
      const panel=Math.floor(i/crease.length)
      const [u,depth,ao]=crease[i%crease.length]
      const a=(panel+u+twist)*2*Math.PI/panels
      const ripple=.34*Math.sin(3*a+.37)+.14*Math.cos(7*a-.8)+.17*Math.sin(a)
      const fold=(depth-.5)*(2.32-.89*t)+.17*Math.cos(5*a)-inset
      const x=-1.1+(rx+fold)*Math.cos(a)
      const y=hemHeight+h+ripple*(1-t)+.106*(1-depth)
      const z=(rz+fold)*Math.sin(a)
      const k=positions.length/3,next=k-i+(i+1)%ring
      positions.push(x,y,z)
      uv.push(ao,h)
      if(h)indices.push(k-ring,k,next-ring,next-ring,k,next)
    }
  }
  // The lining has its own normals along the sewn edge. Turn it up
  // gradually before closing it, rather than stretching a flat fan.
  for(const t of lining)for(let i=0;i<ring;i++){
    const k=positions.length/3,next=k-i+(i+1)%ring
    positions.push(...inside(positions[3*i],positions[3*i+1],positions[3*i+2],t))
    uv.push(-1,t)
    if(t)indices.push(k-ring,k,next-ring,next-ring,k,next)
  }
  const centre=positions.length/3
  positions.push(...inside(0,0,0,1))
  uv.push(-1,1)
  for(let i=0;i<ring;i++)indices.push(centre,centre-ring+i,centre-ring+(i+1)%ring)
  const geo=new T.BufferGeometry()
  geo.setAttribute('bind',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const fabric=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      attribute vec3 bind;
      varying vec3 n,p;
      varying vec2 st;
      void main(){
        st=uv;p=bind;n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n,p;
      varying vec2 st;
      float stripe(float y,float w){
        float aa=max(.005,.53*fwidth(st.y));
        return 1.-smoothstep(w-aa,w+aa,abs(st.y-y));
      }
      void main(){
        vec3 N=normalize(n);
        float key=.5+.5*dot(N,normalize(vec3(-.67,.37,.83)));
        float edge=pow(max(0.,dot(N,normalize(vec3(.78,.25,.64)))),13.);
        float warp=fract(sin(dot(floor(36.*p),vec3(64.45,31.77,91.3)))*3743.4)-.5;
        float trim=stripe(1.37,.112)+.65*stripe(1.93,.049);
        vec3 cloth=vec3(.11,.107,.159)+vec3(.171,.161,.18)*pow(key,2.8);
        cloth+=vec3(.076,.077,.107)*edge+.022*warp;
        cloth=mix(cloth,vec3(.82,.765,.86)*(.58+.33*key),trim);
        cloth+=stripe(.15,.031)*.059;
        vec3 ink=vec3(.057,.047,.085);
        if(st.x<0.){
          gl_FragColor=vec4(ink+(.035+.034*key)*exp(-7.*st.y)+.016*warp,1.);
          return;
        }
        gl_FragColor=vec4(gl_FrontFacing?mix(ink,cloth,st.x):ink,1.);
      }`
  })
  return new T.Mesh(geo,fabric)
}

function inside(x,y,z,t){
  return [x-(x+1.1)*t,y+(hemHeight+6.6-y)*(1-(1-t)**3),z*(1-t)]
}

// Cache a cross section of the actual posed mesh. Use the foot's local
// transform only, so orbiting and zooming cannot disturb the cloth.
class Thigh{
  constructor(foot,hemOffset){
    this.foot=foot
    this.hemOffset=hemOffset
    this.side=foot.side==='right'?1:-1
    this.samples=[]
    foot.surface.cage.verts.forEach(([,y],i)=>{
      if(Math.abs(y-hemHeight-hemOffset-1.5)<1.6)this.samples.push(i)
    })
  }
  update(){
    const {model,front,solo}=this.foot
    model.updateMatrix()
    const m=model.matrix.elements,p=front.mesh.geometry.attributes.position
    if(this.version===p.version&&this.origin===m[12]&&this.angle===m[8]&&this.solo===solo)return false
    this.version=p.version;this.origin=m[12];this.angle=m[8];this.solo=solo
    let left=Infinity,right=-Infinity,back=Infinity,forward=-Infinity
    for(const i of this.samples){
      const x=p.getX(i),z=p.getZ(i)
      left=Math.min(left,z);right=Math.max(right,z)
      back=Math.min(back,x);forward=Math.max(forward,x)
    }
    const cx=(forward+back)/2,cz=(left+right)/2
    const x=m[12]+cx*m[0]+cz*m[8],z=m[14]+cx*m[2]+cz*m[10]
    const moved=this.x!==x||this.z!==z
    this.x=x;this.z=z
    this.neutralZ=this.side*(solo?4.3:10.15)
    // Allow for the depth of the underfold and the wider upper thigh.
    this.rx=(forward-back)/2+2.1
    this.rz=(right-left)/2+2.1
    return moved
  }
  shade(p){
    const lift=i=>p[3*((i+columns)%columns)+1]-hemHeight+this.hemOffset
    const index=this.side*(this.solo?2:5)
    this.foot.front.mesh.material.uniforms.hemLift.value.set(
      lift(index),lift(columns/2-index),lift(this.side*Math.round(columns/4)))
  }
}

// Evaluate a periodic cubic B-spline across the envelope. The folded-back
// edge and the panel above it sample the same displacement field.
export class SkirtMotion extends Drape{
  constructor(mesh,feet){
    super()
    this.mesh=mesh
    // The solver and pointer hits are skirt-local. Thighs and cast
    // shadows instead use the hem's height on the standing mannequin.
    this.thighs=feet.map(f=>new Thigh(f,mesh.position.y))
    for(const leg of this.thighs)leg.shade(this.p)
    this.legs=[]
    this.bindings=[]
    for(let i=0;i<ring;i++){
      const u=(Math.floor(i/crease.length)+crease[i%crease.length][0])*columns/panels
      this.bindings.push(spline(u,k=>3*((k+columns)%columns)))
    }
    this.vertical=levels.filter(h=>h<rows*spacing).map(h=>
      spline(h/spacing,k=>3*columns*Math.max(0,Math.min(k,rows))))
    this.strip=new Float32Array(3*columns)
    this.delta=new Float32Array(this.p.length)
  }
  update(elapsed){
    let moved=false
    for(const leg of this.thighs){
      if(leg.foot.model.visible!==this.legs.includes(leg))moved=true
      if(leg.foot.model.visible&&leg.update())moved=true
    }
    if(moved){
      this.legs=this.thighs.filter(leg=>leg.foot.model.visible)
      this.drive(this.legs)
    }
    if(!this.advance(elapsed,this.legs))return false
    this.deform()
    return true
  }
  restore(){
    this.reset()
    const {geometry}=this.mesh
    geometry.attributes.position.copyArray(geometry.attributes.bind.array)
    geometry.attributes.position.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.boundingSphere=null
    for(const leg of this.legs)leg.shade(this.p)
    this.legs=[]
  }
  deform(){
    const {p,rest,delta,bindings,mesh,strip}=this
    const {position,bind}=mesh.geometry.attributes
    for(let i=0;i<p.length;i++)delta[i]=p[i]-rest[i]
    let k=0
    for(const vertical of this.vertical){
      strip.fill(0)
      for(const {i,w} of vertical){
        for(let n=0;n<strip.length;n++)strip[n]+=w*delta[i+n]
      }
      for(const taps of bindings){
        let x=0,y=0,z=0
        for(const {i,w} of taps){
          x+=w*strip[i];y+=w*strip[i+1];z+=w*strip[i+2]
        }
        position.setXYZ(k,bind.getX(k)+x,bind.getY(k)+y,bind.getZ(k)+z)
        k++
      }
    }
    k=ring*levels.length
    for(const t of lining)for(let i=0;i<ring;i++){
      position.setXYZ(k++,...inside(position.getX(i),position.getY(i),position.getZ(i),t))
    }
    position.needsUpdate=true
    mesh.geometry.computeVertexNormals()
    mesh.geometry.boundingSphere=null
    for(const leg of this.legs)leg.shade(p)
  }
}

function spline(u,index){
  const k=Math.floor(u),v=u-k
  const weights=[(1-v)**3,4-6*v*v+3*v**3,1+3*v+3*v*v-3*v**3,v**3]
  return weights.map((w,j)=>({i:index(k+j-1),w:w/6}))
}
