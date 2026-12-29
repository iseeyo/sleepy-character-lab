import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Ray,Vector3} from 'three'
import {form,N,H,at} from './form.js'
import {cuffHeight,hemHeight} from './leg.js'
import {digits,forefoot,rig,posePoint,followToes,ToeMotion,maxPoint,pointSegment} from './toes.js'
import {bendAnkle,padCenters,extendFoot,instepGain} from './sculpt.js'

const surface=form(),front=forefoot(surface),g=front.mesh.geometry
const pos=g.attributes.position.array

test('the toe tips and root-to-tip lengths descend from the hallux',()=>{
  const tips=digits.map(()=>-Infinity)
  front.owner.forEach((t,i)=>{
    if(t>=0)tips[t]=Math.max(tips[t],front.flat[3*i])
  })
  // The mesh is indexed from the little toe. Staggered roots alone
  // can create a descending outline even when two toes are equally long.
  const lengths=tips.map((x,t)=>x-digits[t][0])
  const steps=tips.slice(1).map((x,i)=>x-tips[i])
  for(const [i,step] of steps.entries()){
    assert.ok(lengths[i+1]-lengths[i]>.18,'insufficient length difference at toe '+(5-i))
    assert.ok(step>.6&&step<1.4,'tip spacing at toe '+(5-i)+' is '+step+' cm')
    if(i>0)assert.ok(step<steps[i-1],'spacing should widen toward the little toe')
  }
})

test('toe shadow centres are enclosed by their own pads',()=>{
  for(const [t,[x,y,z]] of padCenters.entries()){
    const ray=new Ray(new Vector3(x,y,z),new Vector3(0,1,0))
    const out=new Vector3(),p=[new Vector3(),new Vector3(),new Vector3()]
    let hits=0
    for(let k=0;k<g.index.count;k+=3){
      const ids=g.index.array.subarray(k,k+3)
      if(front.owner[ids[0]]!==t)continue
      for(let j=0;j<3;j++)p[j].fromArray(front.flat,3*ids[j])
      if(ray.intersectTriangle(...p,false,out))hits++
    }
    assert.equal(hits,1)
  }
})

test('the leg is continuous from the toes to a single boundary inside the skirt',()=>{
  const edges=new Map(),index=g.index.array
  for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
    const a=index[i+j],b=index[i+(j+1)%3]
    const key=Math.min(a,b)*pos.length+Math.max(a,b)
    const e=edges.get(key)??{n:0,sign:0}
    e.n++;e.sign+=Math.sign(a-b)
    edges.set(key,e)
  }
  let open=0
  for(const [key,{n,sign}] of edges){
    if(n===1){
      assert.ok(surface.cage.verts[key%pos.length][1]>hemHeight+5)
      open++
    }
    else {assert.equal(n,2);assert.equal(sign,0)}
  }
  assert.equal(open,4*22)
})

test('bending one toe leaves the other four tips stationary and returns to rest',()=>{
  const tips=Array(5).fill(-1)
  front.owner.forEach((t,i)=>{
    if(t>=0&&(tips[t]===-1||pos[3*i]>pos[tips[t]]))tips[t]=3*i
  })
  for(let t=0;t<5;t++){
    const angles=Array(5).fill(0)
    angles[t]=-.8
    front.pose(rig(angles))
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    tips.forEach((k,j)=>{
      if(j===t)assert.ok(pos[k+1]<front.flat[k+1]-1)
      else assert.deepEqual(pos.slice(k,k+3),front.flat.slice(k,k+3))
    })
  }
  front.pose(rig(Array(5).fill(0)))
  assert.deepEqual(pos,front.flat)
})

test('the covered toe box follows the wave without opening the closed seam',()=>{
  const m=new ToeMotion()
  m.wave=true
  for(let frame=0;frame<90;frame++){
    m.step(1/60,false)
    const p=surface.rest.slice()
    followToes(p,rig(m.values,m.spread),surface)
    assert.ok(m.values.every(v=>Math.abs(v)<.15))
    for(let i=0;i<N;i++)for(let a=0;a<3;a++)assert.ok(Math.abs(p[3*i+a]-p[3*at(-i,0)+a])<1e-5)
    assert.notDeepEqual(p.slice(0,3*N),surface.rest.slice(0,3*N))
  }
  m.wave=false
  m.hold={toe:4,angle:.72}
  for(let i=0;i<30;i++)m.step(1/60,true)
  assert.ok(m.values[4]>.71)
  m.hold=null
  for(let i=0;i<60;i++)m.step(1/60,true)
  assert.ok(m.values.every(a=>Math.abs(a)<.0001))
})

test('in the relaxed gesture the small toe curls first and the hallux leads extension',()=>{
  const m=new ToeMotion(),low=[],high=[]
  const samples=[]
  m.wave=true
  for(let i=0;i<330;i++){
    m.step(1/60,true)
    samples.push(m.values.slice())
  }
  for(let t=0;t<5;t++){
    const angles=samples.map(p=>p[t])
    low.push(angles.indexOf(Math.min(...angles)))
    high.push(angles.indexOf(Math.max(...angles)))
  }
  assert.ok(low[0]<low[4]&&high[4]<high[0])
  assert.ok(samples[300].every(a=>Math.abs(a)<.04))
})

// Cast along Y at the toes, or across Z for the full leg. Bin vertices
// to restrict the intersection tests to nearby triangles of the closed sock.
function checkEnvelope(cloth,whole=false,rows=23){
  const Y=whole?2:1,Z=whole?1:2
  const skip=k=>whole?surface.cage.verts[k/3][1]>cuffHeight-.25:pos[k]<12.6
  const low=new Float32Array(pos.length/3).fill(Infinity)
  const high=new Float32Array(pos.length/3).fill(-Infinity)
  const bins=new Map()
  const key=(x,z)=>Math.floor(x*4)*1000+Math.floor(z*4)
  for(let k=0;k<pos.length;k+=3){
    if(skip(k))continue
    const cell=key(pos[k],pos[k+Z])
    if(!bins.has(cell))bins.set(cell,[])
    bins.get(cell).push(k)
  }
  function face(a,b,c){
    const x=cloth[a],z=cloth[a+Z]
    const u=cloth[b]-x,v=cloth[b+Z]-z,s=cloth[c]-x,t=cloth[c+Z]-z
    const det=u*t-v*s
    if(Math.abs(det)<1e-10)return
    for(let i=Math.floor(4*(x+Math.min(u,s,0)));i<=4*(x+Math.max(u,s,0));i++)
    for(let j=Math.floor(4*(z+Math.min(v,t,0)));j<=4*(z+Math.max(v,t,0));j++){
      for(const k of bins.get(i*1000+j)??[]){
        const dx=pos[k]-x,dz=pos[k+Z]-z
        const m=(dx*t-dz*s)/det,n=(dz*u-dx*v)/det
        if(m<0||n<0||m+n>1)continue
        const y=cloth[a+Y]*(1-m-n)+cloth[b+Y]*m+cloth[c+Y]*n
        low[k/3]=Math.min(low[k/3],y)
        high[k/3]=Math.max(high[k/3],y)
      }
    }
  }
  for(let j=0;j<(whole?H-1:rows);j++)for(let i=0;i<N;i++){
    const a=3*at(i,j),b=3*at(i+1,j),c=a+3*N,d=b+3*N
    face(a,b,c);face(b,d,c)
  }
  for(let i=0;i<low.length;i++){
    if(skip(3*i))continue
    const y=pos[3*i+Y]
    if(y<low[i]-.001||y>high[i]+.001)assert.fail('Vertex '+i+' lies outside the stocking')
  }
}

test('the stocking wraps the ankle, heel and full foot at rest',()=>checkEnvelope(surface.rest,true))

test('the closed knit follows a full point and independently bent toes',()=>{
  for(const point of [0,.23,.47,.58,maxPoint]){
    for(const angles of [[0,0,0,0,0],[0,0,0,-.204,0],[.173,-.204,.173,-.204,.173]]){
      const cloth=surface.rest.slice(),bones=rig(angles,0,false,0,point)
      followToes(cloth,bones,surface)
      front.pose(bones,true)
      checkEnvelope(cloth,true)
      // At zero point a vertical ray through the midfoot exits the
      // underside farther back than in the solver's resting frame.
      checkEnvelope(cloth,false,36)
      for(let i=0;i<N;i++)for(let a=0;a<3;a++)
        assert.ok(Math.abs(cloth[3*i+a]-cloth[3*at(-i,0)+a])<1e-5)
    }
  }
  front.pose(rig(Array(5).fill(0)))
})

test('pointing fixes the shin, engages the arch and eases the pads back up',()=>{
  const probe=(x,y,z,frame)=>{
    const p=[x,y,z]
    pointSegment(p,0,frame)
    return new Vector3(...p)
  }
  const frame=rig(Array(5).fill(0),0,false,0,maxPoint).point
  const foot=x=>probe(x,1.5,0,frame)
  const slope=(a,b)=>{const d=foot(b).sub(foot(a));return Math.atan2(d.y,d.x)}
  assert.ok(slope(1,4)>slope(10,13))
  assert.ok(slope(16,21)>slope(10,13)+.04)
  const toe=padCenters[4]
  let height=Infinity
  for(let i=0;i<=14;i++){
    const bones=rig(Array(5).fill(0),0,false,0,maxPoint*i/14)
    const p=probe(...toe,bones.point)
    assert.ok(p.y<height)
    height=p.y
    front.pose(bones)
    for(let k=0;k<pos.length;k+=3){
      if(surface.cage.verts[k/3][1]<12)continue
      assert.ok(Math.abs(pos[k]-front.flat[k])<.00002&&Math.abs(pos[k+1]-front.flat[k+1])<.00002)
    }
  }
  front.pose(rig(Array(5).fill(0)))
  assert.deepEqual(pos,front.flat)
})

test('the stocking clears the loaded instep as the heel rises',()=>{
  for(const lift of [.25,.5,.75,1]){
    const bones=rig(Array(5).fill(0),0,true,lift)
    const cloth=surface.rest.slice()
    followToes(cloth,bones,surface)
    front.pose(bones,true)
    // Cast across the whole leg. At full lift the knee projects over
    // the same range of X as the ball of the foot.
    checkEnvelope(cloth,true)
  }
  front.pose(rig(Array(5).fill(0)))
})

test('standing loads the heel, ball and five pads and leaves room under the arch',()=>{
  const minimum=Array(8).fill(Infinity)
  const heelPatch=new Box3()
  const rest=rig(Array(5).fill(0),0,true)
  front.pose(rest)
  front.owner.forEach((t,i)=>{
    const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2]
    assert.ok(y>=0)
    if(t>=0)minimum[t]=Math.min(minimum[t],y)
    if(x<2)minimum[5]=Math.min(minimum[5],y)
    if(x<4&&y<.04)heelPatch.expandByPoint(new Vector3(x,y,z))
    if(x>12&&x<15)minimum[6]=Math.min(minimum[6],y)
    if(x>6&&x<8&&z>1.45)minimum[7]=Math.min(minimum[7],y)
  })
  assert.ok(minimum.slice(0,7).every(y=>y<.025))
  assert.ok(minimum[7]>1.02&&minimum[7]<1.24)
  // Within 0.4 mm of the floor the heel should support the shin on both
  // sides and extend forward, without flattening the entire pad.
  const patch=heelPatch.getSize(new Vector3())
  assert.ok(heelPatch.min.x< -1.25&&heelPatch.max.x>1.9)
  assert.ok(patch.x<4.1&&patch.z>2.7&&patch.z<3.5)
  front.pose(rig(Array(5).fill(0)))
  assert.deepEqual(pos,front.flat)
})

test('the heel rounds into the sole both under load and in the air',()=>{
  const heel=surface.cage.verts.flatMap(([x,y],i)=>x<2&&y<5?[3*i]:[])
  const step=Math.PI/12,c=Math.cos(step)
  for(const lift of [null,0,.5,1]){
    const bones=rig(Array(5).fill(0),0,lift!==null,lift??0)
    front.pose(bones)
    // Sample the side silhouette from the back to the sole in 15° steps.
    // Rotate the sampling directions with the heel as the foot rolls.
    const h=Array.from({length:7},(_,i)=>{
      const angle=i*step-.29*bones.lift
      const dx=-Math.cos(angle),dy=-Math.sin(angle)
      return Math.max(...heel.map(k=>dx*pos[k]+dy*pos[k+1]))
    })
    // The radius of a circle tangent to three consecutive support lines
    // shrinks at a sharp corner and grows across a flat spot.
    for(let i=1;i<h.length-1;i++){
      const radius=(h[i-1]+h[i+1]-2*c*h[i])/(2*(1-c))
      assert.ok(radius>1.5&&radius<4.6,`heel radius ${radius} cm at ${i*15}°, lift ${lift}`)
    }
  }
  front.pose(rig(Array(5).fill(0)))
})

test('the ankle bend meets the foot and shin without a kink',()=>{
  const h=.001
  for(const angle of [.29,.47])for(const x of [-2.9,4.8]){
    function at(y){
      const p=[]
      bendAnkle(x,y,angle,p,0)
      return p
    }
    for(const y of [4,12]){
      const a=at(y-h),b=at(y),c=at(y+h)
      const tilt=y===4?0:angle
      for(const [i,slope] of [-Math.sin(tilt),Math.cos(tilt)].entries()){
        assert.ok(Math.abs((b[i]-a[i])/h-slope)<.001)
        assert.ok(Math.abs((c[i]-b[i])/h-slope)<.001)
      }
    }
  }
})

test('standing curls roll onto the pads without going through the floor',()=>{
  const high=Array(5).fill(-Infinity),base=Array(5).fill(-Infinity)
  for(const angle of [0,-.85,.72]){
    front.pose(rig(Array(5).fill(angle),0,true))
    front.owner.forEach((t,i)=>{
      if(t<0)return
      const y=pos[3*i+1]
      assert.ok(y>=0)
      if(angle>0||Math.abs(g.attributes.digit.getX(i)-.41)>.05)return
      const heights=angle===0?base:high
      heights[t]=Math.max(heights[t],y)
    })
  }
  assert.ok(high.every((h,i)=>h>base[i]+.1))
  front.pose(rig(Array(5).fill(0)))
})

for(const standing of [false,true])test('sock encloses the forefoot through a full gesture '+(standing?'standing':'suspended'),()=>{
  const m=new ToeMotion()
  m.wave=true
  for(let frame=0;frame<=360;frame++){
    if(frame%18===0){
      const bones=rig(m.values,m.spread,standing),cloth=surface.rest.slice()
      followToes(cloth,bones,surface)
      front.pose(bones,true)
      if(standing&&frame===0)checkEnvelope(cloth,true)
      checkEnvelope(cloth)
    }
    m.step(1/60,false)
  }
  front.pose(rig(Array(5).fill(0)))
})

// A fold in the projected coordinates can cause a second patch of white
// to appear at the tip. Check the full boundary, including partial faces.
test('nail coordinates keep their orientation from cuticle to free edge',()=>{
  const {digit,nailMask}=g.attributes
  const spans=digits.map(()=>new Box3())
  for(let i=0;i<g.index.count;i+=3){
    const ids=g.index.array.subarray(i,i+3)
    if(!ids.some(k=>nailMask.getX(k)>.45))continue
    const t=front.owner[ids[0]]
    assert.ok(t>=0&&ids.every(k=>front.owner[k]===t))
    const [a,b,c]=Array.from(ids,k=>new Vector3(digit.getZ(k),digit.getW(k),0))
    spans[t].expandByPoint(a).expandByPoint(b).expandByPoint(c)
    // Longitudinal X crossed with medial Z points into the foot.
    assert.ok(b.sub(a).cross(c.sub(a)).z<0,'flipped nail triangle on toe '+t)
  }
  for(const {min,max} of spans){
    assert.ok(min.x<=-1&&max.x>=1&&min.y<=-1&&max.y>=1)
  }
})

test('five separate nail plates travel with the distal joints without stretching',()=>{
  const ids=Array.from({length:5},()=>[])
  front.owner.forEach((t,k)=>{
    if(g.attributes.nailMask.getX(k)>.5)ids[t].push(3*k)
  })
  const distance=(p,i,j)=>Math.hypot(p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2])
  for(const [standing,point] of [[false],[true],[false,0],[false,maxPoint]])for(const angle of [-.85,.72]){
    front.pose(rig(Array(5).fill(angle),.72,standing,0,point))
    for(const plate of ids){
      assert.ok(plate.length>0)
      const center=plate[0]
      if(!standing||angle>0)assert.ok(Math.abs(front.flat[center+1]-pos[center+1])>.45)
      for(const k of plate){
        const change=distance(front.flat,k,center)-distance(pos,k,center)
        assert.ok(Math.abs(change)<.00001,'nail distortion '+change)
      }
    }
  }
  front.pose(rig(Array(5).fill(0)))
})

// Sample the outline on cutting planes, independent of vertex density.
function toeSections(t){
  const {verts,faces}=surface.cage
  const cap=faces.filter(face=>face.every(i=>verts[i][3+t]>.99))
    .flatMap(([a,b,c,d])=>d===undefined?[[a,b,c]]:[[a,b,c],[a,c,d]])
  let end=-Infinity
  for(const face of cap)for(const i of face)end=Math.max(end,verts[i][0])
  function slice(x){
    let low=Infinity,high=-Infinity,top=-Infinity,bottom=Infinity,twiceArea=0
    for(const face of cap){
      // Orient each segment by triangle winding to sum its signed area.
      let y0,z0,y1,z1
      for(let i=0;i<3;i++){
        const a=verts[face[i]],b=verts[face[(i+1)%3]]
        if((a[0]<x)===(b[0]<x))continue
        const u=(x-a[0])/(b[0]-a[0])
        const z=a[2]+u*(b[2]-a[2]),y=a[1]+u*(b[1]-a[1])
        if(a[0]<x){y0=y;z0=z}
        else {y1=y;z1=z}
      }
      if(y0===undefined)continue
      twiceArea+=y0*z1-y1*z0
      low=Math.min(low,z0,z1)
      high=Math.max(high,z0,z1)
      top=Math.max(top,y0,y1)
      bottom=Math.min(bottom,y0,y1)
    }
    assert.ok(Number.isFinite(top),'empty section on toe '+t)
    return {width:high-low,top,thickness:top-bottom,center:(high+low)*.5,area:Math.abs(twiceArea)/2}
  }
  const root=digits[t][0]
  return {end,slice,at:f=>slice(root+(end-root)*f)}
}

const sections=digits.map((_,t)=>toeSections(t))

test('a modest instep extension carries all five toes without stretching them',()=>{
  // Tip X before any instep extension, measured on the finished skin.
  const previous=[18.069,19.368,20.284,21.033,21.707]
  assert.ok(instepGain>.4&&instepGain<.7)
  assert.equal(extendFoot(0),0)
  assert.ok(extendFoot(9)>9&&extendFoot(9)<9+instepGain)
  for(const [t,{end}] of sections.entries()){
    const root=digits[t][0]
    assert.ok(Math.abs(end-previous[t]-instepGain)<.02)
    assert.ok(Math.abs(extendFoot(root-instepGain)-root)<1e-6)
  }
})

test('longer shafts keep the rounded tips and nail plates in proportion',()=>{
  // Rest lengths and projected plate lengths in cm from the shorter mesh.
  // Measure the completed skin, since the pads extend past the rig tips.
  const previous=[[2.691,.338],[2.686,.530],[2.960,.779],[3.221,.916],[3.757,1.396]]
  for(const [t,{end,at}] of sections.entries()){
    const [length,nail]=previous[t]
    const reach=end-digits[t][0]
    const middle=t>0&&t<4
    assert.ok(reach/length>(middle?1.13:1.08)&&reach/length<(middle?1.21:1.16))
    if(middle)assert.ok(reach/at(.54).width>2.5&&reach/at(.54).width<2.9)
    let first=Infinity,last=-Infinity
    for(const v of surface.cage.verts)if(v[t+3]>.99&&v[10]>.5){
      first=Math.min(first,v[0])
      last=Math.max(last,v[0])
    }
    assert.ok(Math.abs((last-first)/nail-1)<.07,'stretched plate on toe '+(5-t))
  }
})

// First skin intersection from above the dorsum or below the sole, in cm.
function surfaceHeight(x,z,below=false,points=front.flat){
  const ray=new Ray(new Vector3(x,below?-1:6,z),new Vector3(0,below?1:-1,0))
  const hit=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3()
  let height=below?Infinity:-Infinity
  for(let k=0;k<g.index.count;k+=3){
    a.fromArray(points,3*g.index.getX(k))
    b.fromArray(points,3*g.index.getX(k+1))
    c.fromArray(points,3*g.index.getX(k+2))
    if(ray.intersectTriangle(a,b,c,false,hit))
      height=below?Math.min(height,hit.y):Math.max(height,hit.y)
  }
  return height
}

test('the loaded forefoot tapers in proportion to the toe pads',()=>{
  const foot=forefoot(surface)
  foot.pose(rig(Array(5).fill(0),0,true))
  const points=foot.mesh.geometry.attributes.position.array
  // Compare the same ray on the ball and its pad, from lateral to
  // medial. Bound both extremes so the instep cannot dwarf the toes.
  for(const [z,x,tip,low,high] of [[-3.45,14,17.2,1.85,2.05],[.75,15,19,1.6,1.74],[2.45,15,19,1.5,1.63]]){
    const height=u=>surfaceHeight(extendFoot(u),z,false,points)
    const ball=height(x),pad=height(tip)
    assert.ok(ball/pad>low&&ball/pad<high,`ball to pad ratio at ${z} is ${ball/pad}`)
    assert.ok(ball>pad+1.1)
    assert.ok(height(x-1)>ball&&ball>height(x+1)&&height(x+1)>pad)
  }
})

test('the four toe webs form shallow valleys without flattening the forefoot',()=>{
  // Cross sections just behind each cleft, from little toe to hallux.
  for(const [x,z] of [[15.70,-2.62],[16.75,-1.46],[16.83,-.04],[16.90,1.54]]){
    const height=dz=>surfaceHeight(extendFoot(x),z+dz)
    const web=height(0),left=height(-.52),right=height(.52)
    assert.ok(web<Math.min(left,right))
    const depth=(left+right)/2-web
    assert.ok(depth>.1&&depth<.46,`web at ${x}, ${z} has depth ${depth} cm`)
  }
})

test('the arch keeps a full midfoot and a shallow hollow on the inside',()=>{
  const {verts,faces}=surface.cage
  function section(x){
    let inside=-Infinity,outside=Infinity,sole=Infinity
    for(const face of faces)for(let i=0;i<face.length;i++){
      const a=verts[face[i]],b=verts[face[(i+1)%face.length]]
      if(a[0]>x||b[0]<=x)continue
      const f=(x-a[0])/(b[0]-a[0])
      const y=a[1]+f*(b[1]-a[1]),z=a[2]+f*(b[2]-a[2])
      if(y>7.2)continue // Exclude the shin.
      inside=Math.max(inside,z)
      outside=Math.min(outside,z)
      sole=Math.min(sole,y)
    }
    return {inside,width:inside-outside,sole}
  }
  const heel=section(1),rear=section(5),waist=section(7),forward=section(9),ball=section(extendFoot(15))
  const rise=waist.sole-(heel.sole+ball.sole)/2
  assert.ok(heel.width>5.7&&heel.width<6.05&&ball.width>7.5)
  // Keep the inner edge close to the heel line. A deep pinch can hide
  // behind a normal total width if the outer edge also flares.
  assert.ok(Math.abs(waist.inside-heel.inside)<.2)
  assert.ok(waist.width/ball.width>.72&&waist.width/ball.width<.78)
  assert.ok(rear.width<waist.width&&waist.width<forward.width)
  assert.ok(rise>.42&&rise<.64)
  // Probe the inside separately from the lower lateral edge. The pad
  // should carry forward before the medial arch reaches its crest.
  const pad=surfaceHeight(2,1.5,true),slope=surfaceHeight(4,1.5,true)
  const medial=surfaceHeight(7,1.5,true)
  assert.ok(pad>.35&&pad<.62&&slope>.90&&slope<1.15)
  assert.ok(medial>1.33&&medial<1.51)
})

test('the rounded fifth pad and its neighbours retain their volumes',()=>{
  // Distal length (cm) and volume (cm³). The fifth pad now carries
  // its fullness forward to the nail instead of bulging at the joint.
  const reference=[[.8,.503],[.96,.886],[1.04,1.115],[1.152,1.27],[1.6,3.658]]
  for(const [t,{end,slice}] of sections.entries()){
    const [depth,expected]=reference[t],step=depth/36
    let volume=0
    for(let i=0;i<36;i++)volume+=step*slice(end-(i+.5)*step).area
    assert.ok(Math.abs(volume/expected-1)<.08,'toe '+t+' pad volume '+volume+' cm³')
  }
})

test('the outside of the little toe rolls smoothly from the web onto its pad',()=>{
  const {end,slice}=sections[0]
  // Profile from the end of the shared web to just behind the nail.
  // Limit both the slope and the change in slope across each millimetre.
  const outline=Array.from({length:12},(_,i)=>slice(end-1.4+i*.1))
  const underside=outline.map(s=>s.top-s.thickness)
  for(const heights of [underside,outline.map(s=>s.top)]){
    const slopes=heights.slice(1).map((h,i)=>(h-heights[i])/.1)
    assert.ok(slopes.every(s=>Math.abs(s)<.6))
    assert.ok(slopes.slice(1).every((s,i)=>Math.abs(s-slopes[i])<.18))
  }
  const low=underside.indexOf(Math.min(...underside))
  assert.ok(low>=7&&low<=10,'pad should bear weight near the tip')
})

test('the four gaps narrow behind the tips while each pad keeps clearance',()=>{
  // Cut through both toes at the same X, locating the slice by the
  // shorter toe's length. Measure the projected opening in centimetres.
  for(let t=0;t<4;t++){
    const [root]=digits[t],a=sections[t],b=sections[t+1]
    for(const f of [.57,.62,.67,.72,.77,.82]){
      const x=root+(a.end-root)*f,left=a.slice(x),right=b.slice(x)
      const gap=right.center-left.center-(left.width+right.width)*.5
      assert.ok(gap>.005&&gap<.065,`gap ${t} at ${f} measures ${gap} cm`)
    }
  }
})

test('the relaxed dorsal arc stays shallow, with a flatter hallux',()=>{
  // Rise above a chord on the finished surface, including the underlying
  // cage. The shorter fifth toe crosses the outer shoulder of the foot.
  const limits=[[.19,.37],[.02,.075],[.035,.085],[.05,.105],[.012,.06]]
  for(const [t,{at}] of sections.entries()){
    const height=f=>at(f).top
    const rise=height(.44)-(height(.14)+height(.74))/2
    const [low,high]=limits[t]
    assert.ok(rise>low&&rise<high,'dorsal arc of toe '+t+' is '+rise+' cm')
    assert.ok(height(.74)>height(.91),'raised free edge on toe '+t)
  }
})

test('second and third toes bend gradually from the web to the nail bed',()=>{
  for(const t of [2,3]){
    const [root,tip]=digits[t]
    // Track the same cross sections through each pose, even when a
    // curled tip points backwards and a world-space cut crosses it twice.
    const crest=Array.from({length:21},(_,i)=>{
      const x=root+(tip-root)*(.16+.52*i/20)
      const {top,center}=sections[t].slice(x)
      return [x,top,center]
    })
    const width=f=>sections[t].at(f).width
    assert.ok(width(.5)<.97*width(.7),'straight shaft on toe '+(5-t))
    assert.ok(width(.4)>.96*(width(.23)+width(.57))/2,'pinched joint on toe '+(5-t))
    for(const angle of [0,-.42,-.85,.72]){
      const bones=rig(digits.map((_,i)=>i===t?angle:0))
      const points=crest.map(([x,y,z])=>{
        const p=[]
        posePoint(x,y,z,bones,t,p,0)
        return p
      })
      const slopes=points.slice(1).map(([x,y],i)=>Math.atan2(y-points[i][1],x-points[i][0]))
      // A bend should span several sections, without a sharp corner or
      // a reverse kink on the stretched side during flexion.
      const turns=slopes.slice(1).map((s,i)=>s-slopes[i])
      assert.ok(turns.every(d=>Math.abs(d)<(angle===0?.065:.11)),'sharp bend on toe '+(5-t)+' at '+angle)
      if(angle<0)assert.ok(Math.max(...turns)<.025,'reversed bend on toe '+(5-t))
    }
  }
})

test('the outer three toes curl inwards while the first two converge',()=>{
  const drifts=sections.map(({at})=>at(.91).center-at(.54).center)
  for(const [t,d] of drifts.entries()){
    assert.ok(t<3 ? d>.025 : d<0,'unexpected drift of toe '+t+' by '+d)
  }
  assert.ok(drifts[0]>drifts[1]&&drifts[1]>drifts[2])
})

test('the shafts taper to cushioned pads without a bulbous hallux',()=>{
  for(const [t,{at}] of sections.entries()){
    const mid=at(.54),pad=at(.82)
    assert.ok(mid.thickness<1.5*mid.width,'thick shaft on toe '+t)
    assert.ok(pad.thickness<mid.thickness&&pad.thickness>.66*pad.width)
    assert.ok(pad.thickness<(t===4 ? .8 : 1.2)*pad.width)
  }
})

test('each tip follows a rounded arc from the apex to the sides',()=>{
  for(const [t,controls] of digits.entries()){
    const {end,slice}=sections[t]
    const width=depth=>slice(end-depth*controls[3]).width
    const base=width(.95)
    let previous=0
    for(const depth of [.05,.08,.12,.22,.35,.5,.7]){
      const fraction=width(depth)/base
      // Relative chord width of an ellipse, independent of pad breadth.
      const target=Math.sqrt(1-(1-depth)**2)
      assert.ok(fraction>previous&&Math.abs(fraction-target)<.037,'profile of toe '+t+' at '+depth)
      previous=fraction
    }
  }
})

test('the soft pad extends past the free edge of every nail',()=>{
  const pads=Array(5).fill(-Infinity),nails=pads.slice()
  front.owner.forEach((t,i)=>{
    if(t<0)return
    pads[t]=Math.max(pads[t],front.flat[3*i])
    if(g.attributes.nailMask.getX(i)>.5)nails[t]=Math.max(nails[t],front.flat[3*i])
  })
  for(let t=0;t<5;t++)assert.ok(pads[t]-nails[t]>.03&&pads[t]-nails[t]<.4)
})

test('each plate follows its own pad centreline and leaves skin on both sides',()=>{
  for(const [t,{end,slice}] of sections.entries()){
    const plate=surface.cage.verts.filter(v=>v[3+t]>.99&&v[10]>.5)
    const start=Math.min(...plate.map(v=>v[0])),tip=Math.max(...plate.map(v=>v[0]))
    // Use local cross sections, since the outer digits curve inward.
    // Sample a narrow strip to account for irregular vertex spacing.
    for(const f of [.28,.5,.72]){
      const x=start+(tip-start)*f
      const {width,center}=slice(x)
      const z=plate.filter(v=>Math.abs(v[0]-x)<.073*(tip-start)).map(v=>v[2])
      const low=Math.min(...z),high=Math.max(...z)
      const offset=(low+high)*.5-center
      assert.ok(Math.abs(offset)<.035*width,'off-centre nail on toe '+(5-t))
      assert.ok(high-low>.49*width&&high-low<.88*width,'plate width on toe '+(5-t))
      if(f===.5)assert.ok(end-tip<.12*width,'free edge too far back on toe '+(5-t))
    }
  }
})

test('adjacent faces do not fold back at the web or pad in extreme poses',()=>{
  const index=g.index.array,edges=new Map(),pairs=[]
  for(let k=0;k<index.length;k+=3){
    if(front.flat[3*index[k]]<12)continue
    for(let j=0;j<3;j++){
      const a=index[k+j],b=index[k+(j+1)%3]
      const reverse=edges.get(b*pos.length+a)
      if(reverse===undefined)edges.set(a*pos.length+b,k)
      else pairs.push([k,reverse])
    }
  }
  const normals=new Float32Array(index.length)
  for(const standing of [false,true])for(const angle of [-.85,.72])for(let t=-1;t<5;t++){
    front.pose(rig(Array.from({length:5},(_,i)=>t===-1||i===t?angle:0),0,standing))
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3
      if(front.flat[a]<12)continue
      for(let j=0;j<3;j++){
        const u=(j+1)%3,v=(j+2)%3
        normals[i+j]=(pos[b+u]-pos[a+u])*(pos[c+v]-pos[a+v])-(pos[b+v]-pos[a+v])*(pos[c+u]-pos[a+u])
      }
    }
    for(const [i,j] of pairs){
      const dot=normals[i]*normals[j]+normals[i+1]*normals[j+1]+normals[i+2]*normals[j+2]
      assert.ok(dot>0,'fold between faces '+i/3+' and '+j/3)
    }
  }
  front.pose(rig(Array(5).fill(0)))
})

// Check the separated pads, excluding the web where two toes share skin.
// Sort across the foot to reject most pairs before testing triangles.
test('neighbouring pads stay separate in individual and shared bends, loaded or free',()=>{
  const positions=Array.from(front.owner,()=>new Vector3())
  const pads=Array.from({length:5},()=>[])
  const indices=g.index.array
  for(let i=0;i<indices.length;i+=3){
    const ids=indices.subarray(i,i+3),t=front.owner[ids[0]]
    if(t<0||!ids.every(id=>front.owner[id]===t))continue
    pads[t].push({points:Array.from(ids,id=>positions[id]),bounds:new Box3()})
  }
  const ray=new Ray(),hit=new Vector3()
  function pierces(a,b){
    return a.some((start,k)=>{
      ray.origin.copy(start)
      ray.direction.subVectors(a[(k+1)%3],start)
      const length=ray.direction.length()
      ray.direction.normalize()
      return ray.intersectTriangle(...b,false,hit)&&hit.distanceTo(start)<length
    })
  }
  function check(angles,standing){
    front.pose(rig(angles,0,standing))
    positions.forEach((v,i)=>v.fromArray(pos,3*i))
    for(const pad of pads){
      for(const {bounds,points} of pad)bounds.setFromPoints(points)
      pad.sort((a,b)=>a.bounds.min.z-b.bounds.min.z)
    }
    for(let i=1;i<pads.length;i++)for(const a of pads[i-1]){
      if(a.bounds.max.z<pads[i][0].bounds.min.z)continue
      for(const b of pads[i]){
        if(b.bounds.min.z>a.bounds.max.z)break
        if(!a.bounds.intersectsBox(b.bounds))continue
        assert.ok(!pierces(a.points,b.points)&&!pierces(b.points,a.points),
          `contact at toe pair ${i}, angles ${angles}, standing ${standing}`)
      }
    }
  }
  for(const standing of [false,true]){
    check(Array(5).fill(0),standing)
    for(const angle of [-.85,-.42,.28,.72]){
      check(Array(5).fill(angle),standing)
      for(let t=0;t<5;t++)check(digits.map((_,i)=>i===t?angle:0),standing)
    }
  }
  front.pose(rig(Array(5).fill(0)))
})
