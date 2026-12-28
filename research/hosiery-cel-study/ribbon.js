import {N,at} from '../hosiery-study/form.js'

// One small, reusable mesh in centimetres. Local +Z points out of the hosiery.
// UV.x is distance across the ribbon. UV.y selects cloth, metal or garnet.
function ribbonMesh({BufferGeometry,Float32BufferAttribute}){
  const positions=[],uv=[],indices=[]
  function grid(steps,lanes,fn){
    const start=positions.length/3
    for(let i=0;i<=steps;i++)for(let j=0;j<=lanes;j++){
      const [x,y,z,u,material]=fn(i/steps,2*j/lanes-1)
      positions.push(x,y,z);uv.push(u,material)
      if(i&&j){
        const k=start+i*(lanes+1)+j
        indices.push(k-lanes-2,k-1,k,k,k-lanes-1,k-lanes-2)
      }
    }
  }
  const {sin,cos,PI,abs}=Math
  for(const side of [-1,1]){
    // Each loop folds back under itself. The gathered centre has two
    // creases which fan out towards the rounded selvage.
    grid(52,20,(t,u)=>{
      const angle=PI*t,s=sin(angle),fold=cos(angle)
      const gather=sin(5.45*u+.35*side)*(1-s)
      const x=(.08+2.19*s-.25*s*u*u+.13*u*s)*side
      const y=s*(.33+.18*side)+u*(.33+.64*s)+.075*fold
      const z=.19+.48*s*fold+.083*gather+.22*s*(1-u*u)+.18*fold
      return [x,y,z,u,0]
    })
    // A bias-cut tail with a half twist and a notched tip.
    grid(34,18,(t,u)=>{
      const v=t-(1-abs(u))*.108*t**6
      const a=sin(5*v+.41*side)
      const x=.17+1.43*v+.21*sin(6*v)+u*(.23+.24*v)*(.79+.21*a)
      const y=-(3.08+.59*side)*v+.22*u
      const z=.27+.53*v+.16*sin(8*v)+.13*a*u+.049*sin(4.3*u)
      return [side*x,y,z,u,0]
    })
  }
  // Gathered band binds the returning loops underneath the setting.
  grid(20,6,(t,u)=>{
    const a=t*2*PI
    return [.34*cos(a),u*.404,.29+.365*sin(a),u,0]
  })
  // Raised gold setting, cabochon and hanging four-point star.
  function setting(cy,depth,rx,ry,points,indent,kind){
    grid(points,3,(t,u)=>{
      const a=t*2*PI
      const r=(Math.round(t*points)%2===0?1:indent)*(.5-.49*u)
      return [sin(a)*rx*r,cy+cos(a)*ry*r,depth+(.5+.5*u)*rx*.63,u,kind]
    })
  }
  setting(0,.54,.52,.61,12,.73,1)
  setting(0,.73,.335,.412,12,.96,2)
  grid(16,2,(t,u)=>[.034*u,-.36-1.16*t,.51-.17*t,u,1])
  setting(-1.1,.45,.097,.1,10,1,1)
  setting(-1.6,.39,.255,.44,8,.36,1)
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const vs=`
varying vec3 n;
varying vec2 st;
void main(){
  n=normalMatrix*normal;st=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fs=`
varying vec3 n;
varying vec2 st;
float cut(float t,float v){
  float aa=.009+.57*fwidth(v);
  return smoothstep(t-aa,t+aa,v);
}
void main(){
  vec3 N=normalize(n);
  if(N.z<0.)N=-N;
  float light=dot(N,normalize(vec3(-.51,.63,.7)));
  float e=abs(st.x);
  vec3 gold=mix(vec3(.76,.387,.189),vec3(1.,.799,.409),cut(.18,light));
  gold+=vec3(.14,.21,.51)*cut(.73,light);
  vec3 c=mix(vec3(.254,.061,.174),vec3(.56,.09,.211),cut(.11,light));
  c=mix(c,vec3(.849,.193,.318),cut(.52,light));
  c+=vec3(.21,.142,.159)*cut(.81,light);
  c=mix(c,gold,1.-cut(.047,abs(e-.805)));
  c=mix(c,vec3(.193,.078,.185),cut(.939,e));
  c*=.86+.14*cut(.22,abs(st.x));
  if(st.y>.5)c=gold*(.65+.35*cut(-.82,st.x));
  if(st.y>1.5){
    c=mix(vec3(.454,.048,.169),vec3(1.,.429,.525),cut(.57,light));
    c+=vec3(.14,.58,.44)*cut(.81,light);
  }
  gl_FragColor=vec4(c,1.);
}`

export const knot=at(45,55)
export const knotUV=[(knot%N)/N,Math.floor(knot/N)]
export function ribbons(T,feet){
  const geometry=ribbonMesh(T)
  const material=new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,side:T.DoubleSide})
  const pins=feet.map(f=>{
    const bow=new T.Mesh(geometry,material)
    bow.visible=false
    f.model.add(bow)
    return {f,bow}
  })
  const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3()
  return function attach(enabled){
    for(const {f,bow} of pins){
      bow.visible=enabled&&f.sock.visible&&f.model.visible&&!!f.cloth.active[knot]&&!f.cloth.edges[knot]
      const pin=f.sock.material.uniforms.pin
      if(pin)pin.value=bow.visible
      if(!bow.visible)continue
      const i=knot+Math.floor(knot/N)
      const {position,normal,wale}=f.sock.geometry.attributes
      z.fromBufferAttribute(normal,i).normalize()
      y.fromBufferAttribute(wale,i)
      x.crossVectors(y,z).normalize()
      y.crossVectors(z,x).normalize()
      bow.matrixAutoUpdate=false
      bow.position.fromBufferAttribute(position,i).addScaledVector(z,.055)
      bow.matrix.makeBasis(x,y,z).setPosition(bow.position)
      bow.matrixWorldNeedsUpdate=true
    }
  }
}
