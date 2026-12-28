import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {at,N,H} from '../hosiery-study/form.js'
import {CelFoot as Foot,CelMotion,cycle} from './toe-motion.js'
import {skirt,SkirtMotion} from '../hosiery-study/skirt.js'
import {hemHeight} from '../hosiery-study/leg.js'
import {illustration} from './cel.js'
import {celForm,hemRise,reshape,silhouette,soleShift} from './silhouette.js'
import {ribbons,knot} from './ribbon.js'

const T=createRequire(new URL('../hosiery-study/package.json',import.meta.url))('three')
const surface=celForm()
function setup(){
  const feet=['right','left'].map(s=>new Foot(s,surface,null,new T.Matrix4()))
  const pleats=skirt()
  pleats.position.y=hemRise
  const cel=illustration(T,feet,pleats)
  cel.resize(900,640,1.6)
  return {feet,pleats,cel}
}

test('raised hem, thigh collisions and cast shadows stay together through a pull and reset',()=>{
  const {feet,pleats,cel}=setup()
  for(const f of feet){f.standing=true;f.pose()}
  const drape=new SkirtMotion(pleats,feet)
  const height=hemHeight+pleats.position.y
  assert.equal(height,81.8)
  for(const thigh of drape.thighs){
    assert.ok(thigh.samples.length>0)
    assert.ok(thigh.samples.every(i=>Math.abs(surface.cage.verts[i][1]-height-1.5)<1.6))
  }
  const shadow=feet[0].front.mesh.material.uniforms.hemLift
  cel.set(true)
  for(let i=0;i<70;i++)drape.update(.03)
  drape.pick(new T.Vector3().fromArray(drape.p,3*5))
  drape.pull(new T.Vector3(5,30,0))
  for(let i=0;i<30;i++)drape.update(.02)
  assert.ok(shadow.value.x>hemRise+2)
  const leg=feet[0].front.mesh.geometry
  leg.computeBoundingBox()
  assert.ok(leg.boundingBox.max.y>hemHeight+shadow.value.x+1)
  drape.release()
  for(let i=0;i<70;i++)drape.update(.03)
  assert.ok(Math.abs(shadow.value.x-hemRise)<1)
  cel.set(false)
  drape.restore()
  assert.deepEqual(shadow.value.toArray(),[hemRise,hemRise,hemRise])
})

test('switching materials preserves reference uniforms, pose, tears and the mirrored foot',()=>{
  const {feet:[a,b],cel,pleats}=setup()
  const ref=[a.front.mesh.material,a.sock.material,pleats.material]
  a.standing=true
  a.motion.lift=.42
  a.pose()
  a.cloth.damage(at(38,23))
  a.prepare();b.prepare()
  const posed=a.fitted.slice(),holes=a.cloth.holes.slice()
  assert.ok(holes.some(Boolean))
  cel.set(true)
  assert.notEqual(a.front.mesh.material,ref[0])
  assert.notEqual(a.sock.material,ref[1])
  assert.notEqual(pleats.material,ref[2])
  assert.equal(a.sock.material.uniforms.denier,ref[1].uniforms.denier)
  assert.equal(a.front.mesh.material.uniforms.hemLift,ref[0].uniforms.hemLift)
  a.material({denier:45})
  cel.set(false)
  assert.equal(a.front.mesh.material,ref[0])
  assert.equal(a.sock.material,ref[1])
  assert.equal(pleats.material,ref[2])
  assert.equal(a.sock.material.uniforms.denier.value,45)
  assert.equal(b.sock.material.uniforms.denier.value,20)
  assert.deepEqual(a.fitted,posed)
  assert.deepEqual(a.cloth.holes,holes)
  assert.ok(!b.cloth.holes.some(Boolean))
})

test('ink follows the torn mesh and vanishes in the original view or at zero width',()=>{
  const {feet:[foot],pleats,cel}=setup()
  const meshes=[foot.front.mesh,foot.sock,pleats]
  cel.set(true)
  for(const mesh of meshes){
    const [line]=mesh.children
    assert.equal(line.geometry,mesh.geometry)
    assert.equal(line.visible,true)
    assert.equal(line.material.side,T.BackSide)
  }
  foot.cloth.splitTip()
  for(let i=0;i<60;i++)foot.advance(1/60)
  foot.prepare()
  assert.ok(foot.cloth.open)
  assert.equal(foot.sock.children[0].geometry.drawRange.count,foot.cloth.count)
  cel.set(false)
  assert.ok(meshes.every(m=>!m.children[0].visible))
  cel.resize(390,844,0)
  cel.set(true)
  assert.ok(meshes.every(m=>!m.children[0].visible))
})

test('compare fragment source for one leg, stocking and skirt, including cel lines',t=>{
  const {feet:[foot],pleats,cel}=setup()
  const meshes=[foot.front.mesh,foot.sock,pleats]
  const measure=enabled=>{
    cel.set(enabled)
    const materials=meshes.flatMap(m=>[m,...m.children.filter(c=>c.visible)])
    const sizes=materials.map(m=>m.material.fragmentShader.replace(/\/\/[^\n]*|\s+/g,'').length)
    return {characters:sizes.reduce((a,b)=>a+b,0),materials:materials.length}
  }
  const original=measure(false),anime=measure(true)
  t.diagnostic(JSON.stringify({original,anime}))
  for(const mesh of meshes)assert.doesNotMatch(mesh.material.fragmentShader,/grainMap|sampler2D yarn/)
  assert.ok(anime.characters<original.characters)
})

test('the shape slider is reversible, continuous and preserves planted contact',t=>{
  const {feet:[,f]}=setup()
  f.standing=true
  f.pose()
  f.prepare()
  const shape=silhouette(f,T.BufferGeometry)
  const skin=f.front.mesh.geometry,source=skin.attributes.position.array.slice()
  const fitted=f.fitted.slice()
  const width=g=>{
    const z=Array.from({length:N},(_,i)=>g.attributes.position.getZ(60*(N+1)+i))
    return Math.max(...z)-Math.min(...z)
  }
  const before=width(f.geo)
  shape.update(1)
  const after=width(f.sock.geometry)
  t.diagnostic(JSON.stringify({ankleRow:60,before,after}))
  assert.ok(after<.91*before&&after>.85*before)
  const full=f.front.mesh.geometry.attributes.position.array.slice()
  assert.ok(full.every(Number.isFinite))
  let heel=0,ball=0,archRise=0
  for(let i=1;i<full.length;i+=3)if(source[i]<=.05){
    const x=source[i-1]
    if(x<=.85||x>=13.65){
      assert.equal(full[i],source[i])
      if(x<=.85)heel++
      else ball++
    }else archRise=Math.max(archRise,full[i]-source[i])
  }
  assert.ok(heel&&ball&&archRise>.2)
  f.prepare();shape.update(.5)
  const half=f.front.mesh.geometry.attributes.position.array
  assert.ok(half.every((v,i)=>Math.abs(v-(source[i]+full[i])*.5)<.00001))
  f.prepare();shape.update(0)
  assert.equal(f.front.mesh.geometry,skin)
  assert.equal(f.sock.geometry,f.geo)
  assert.deepEqual(skin.attributes.position.array,source)
  assert.deepEqual(f.fitted,fitted)
  for(const lift of [0,.76,1]){
    const point=[]
    reshape(-4,39.999,4,lift,1,point,0)
    assert.ok(Math.hypot(point[0]+4,point[1]-40,point[2]-4)<.0011)
    reshape(-4,40,4,lift,1,point,0)
    assert.deepEqual(point,[-4,40,4])
  }
})

test('the cloth seam, ink and frays stay attached while lifting a damaged foot',()=>{
  const {feet:[f],cel}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  f.cloth.damage(at(37,23))
  f.wake()
  for(const lift of [0,.76,1]){
    f.motion.lift=lift
    f.pose();f.advance(1/60);f.prepare()
    shape.update(1)
    cel.set(true)
    const g=f.sock.geometry
    assert.equal(g,f.sock.children[0].geometry)
    assert.equal(g.drawRange.count,f.cloth.count*4)
    for(let j=0;j<f.cloth.count;j+=3){
      assert.equal(g.index.getX(4*j),f.geo.index.getX(j))
      assert.equal(g.index.getX(4*j+4),f.geo.index.getX(j+1))
      assert.equal(g.index.getX(4*j+8),f.geo.index.getX(j+2))
    }
    for(const attr of ['position','normal','brush','wale']){
      const data=g.attributes[attr].array
      assert.ok(data.every(Number.isFinite))
      for(let j=0;j<H;j++){
        const a=3*j*(N+1),b=a+3*N
        assert.deepEqual(data.subarray(a,a+3),data.subarray(b,b+3))
      }
    }
    const ends=f.silk.geometry,expected=new Float32Array(3)
    assert.ok(ends.drawRange.count>0)
    assert.equal(ends.drawRange.count,f.lines.drawRange.count)
    for(let i=0;i<ends.drawRange.count*3;i+=3){
      const p=f.fibers.array
      reshape(p[i],p[i+1],p[i+2],f.bones.lift,1,expected,0)
      assert.deepEqual(ends.attributes.position.array.subarray(i,i+3),expected)
    }
    const contact=f.front.mesh.material.uniforms.start.value.slice()
    f.prepare();shape.update(1)
    assert.deepEqual(f.front.mesh.material.uniforms.start.value,contact)
  }
})

test('the ribbon follows each ankle and disappears only at a missing anchor',()=>{
  const {feet,cel}=setup()
  const shapes=feet.map(f=>silhouette(f,T.BufferGeometry))
  const attach=ribbons(T,feet)
  const bows=feet.map(f=>f.model.children.at(-1))
  function draw(expected){
    feet.forEach((f,i)=>{f.prepare();shapes[i].update(1)})
    cel.set(true);attach(true)
    assert.deepEqual(bows.map(b=>b.visible),expected)
    assert.deepEqual(feet.map(f=>f.sock.material.uniforms.pin.value),expected)
    for(const [i,bow] of bows.entries())if(bow.visible){
      const p=new T.Vector3().fromBufferAttribute(feet[i].sock.geometry.attributes.position,knot+Math.floor(knot/N))
      assert.ok(Math.abs(bow.position.distanceTo(p)-.055)<1e-5)
      assert.ok(Math.abs(bow.matrix.determinant()-1)<1e-5)
    }
  }
  const [right,left]=feet
  for(const f of feet){f.standing=true;f.pose()}
  draw([true,true])
  const rest=bows[1].position.clone()
  left.motion.lift=.76;left.pose()
  draw([true,true])
  assert.ok(rest.distanceTo(bows[1].position)>1)
  left.cloth.damage(knot);left.wake()
  draw([true,false])
  left.reset()
  draw([true,true])
  right.showForm(true)
  draw([false,true])
  attach(false)
  assert.ok(bows.every(b=>!b.visible))
})

// One-sided ray crossing test in local centimetres. Bin the projected faces
// in 1 cm cells before checking the much denser skin. Ignore the compressed
// contact patch and everything above the ankle study.
function checkCoverage(f){
  const skin=f.front.mesh.geometry.attributes.position
  const g=f.sock.geometry,p=g.attributes.position.array,id=g.index.array
  const bins=new Map()
  const key=(x,y)=>x+y*128
  for(let i=0;i<g.drawRange.count;i+=3){
    const a=3*id[i],b=3*id[i+1],c=3*id[i+2]
    const y0=Math.floor(Math.min(p[a+1],p[b+1],p[c+1]))
    if(y0>22)continue
    const y1=Math.floor(Math.max(p[a+1],p[b+1],p[c+1]))
    const x0=Math.floor(Math.min(p[a],p[b],p[c]))
    const x1=Math.floor(Math.max(p[a],p[b],p[c]))
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const j=key(x,y)
      if(!bins.has(j))bins.set(j,[])
      bins.get(j).push(i)
    }
  }
  let sampled=0
  for(let k=0;k<skin.count;k++){
    const x=skin.getX(k),y=skin.getY(k),z=skin.getZ(k)
    if(y>22||y<.021)continue
    let count=0
    for(const i of bins.get(key(Math.floor(x),Math.floor(y)))??[]){
      const a=id[i]*3,b=id[i+1]*3,c=id[i+2]*3
      const dx=x-p[a],dy=y-p[a+1]
      const xb=p[b]-p[a],yb=p[b+1]-p[a+1],xc=p[c]-p[a],yc=p[c+1]-p[a+1]
      const area=xb*yc-xc*yb
      if(!area)continue
      const u=(dx*yc-dy*xc)/area,v=(xb*dy-yb*dx)/area
      if(u<0||v<0||u+v>1)continue
      if((1-u-v)*p[a+2]+u*p[b+2]+v*p[c+2]>z)count++
    }
    if(count%2!==1)assert.fail('Uncovered skin vertex '+k+' at '+[x,y,z])
    sampled++
  }
  assert.ok(sampled>10000)
  return sampled
}

test('the closed knit covers the ankle and foot through the shape and lift ranges',t=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  let samples=0
  for(const lift of [0,.4,.76,1]){
    f.motion.lift=lift;f.pose()
    for(const amount of [0,.5,1]){
      f.prepare();shape.update(amount)
      samples+=checkCoverage(f)
    }
  }
  f.motion.strength=1
  for(const t of [.39,.87,1.13,1.24,1.55,1.95,2.22,2.46,2.62,2.93,3.32,4.14,4.85]){
    f.motion.seek(t/cycle,false)
    f.pose();f.prepare();shape.update(1)
    samples+=checkCoverage(f)
  }
  t.diagnostic('Checked skin samples '+samples)
})

test('both planted feet are seven percent shorter without narrowing the forefoot',t=>{
  const {feet}=setup()
  for(const f of feet){
    f.standing=true;f.pose();f.prepare()
    const shape=silhouette(f,T.BufferGeometry)
    shape.update(1)
    const p=f.sock.geometry.attributes.position
    let heel=Infinity,tip=-Infinity,outer=Infinity,inner=-Infinity
    for(let i=0;i<p.count;i++)if(p.getY(i)<=7){
      heel=Math.min(heel,p.getX(i));tip=Math.max(tip,p.getX(i))
      if(p.getX(i)>12){
        outer=Math.min(outer,p.getZ(i));inner=Math.max(inner,p.getZ(i))
      }
    }
    const length=tip-heel,width=inner-outer
    t.diagnostic(JSON.stringify({side:f.side,length,width}))
    assert.ok(Math.abs(length-25.562*.93)<.01)
    assert.ok(Math.abs(width-7.425)<.01)
    assert.ok(Math.abs(heel+3.42)<.02)
  }
})

test('the inner arch stays shallow and retains its width as the heel rolls up',t=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  // Measure the actual knit in a frame aligned with the sole. A ground-
  // relative height would include the entire lift of the heel.
  const ray=new T.Raycaster()
  for(const lift of [0,.4,.76,1]){
    f.motion.lift=lift;f.pose();f.prepare();shape.update(1)
    const sock=new T.Mesh(f.sock.geometry,f.sock.material)
    const c=Math.cos(.29*lift),s=Math.sin(.29*lift)
    function measure(x,y,z,direction){
      // Follow the same anatomical stations through the length adjustment.
      ray.set(new T.Vector3(15.15+(x-15.15)*c+y*s-soleShift(x),y*c-(x-15.15)*s,z),direction)
      return ray.intersectObject(sock,false)[0].distance
    }
    const sole=x=>measure(x,-3,1.4,new T.Vector3(s,c,0))-3
    const inside=x=>6-measure(x,2.75,6,new T.Vector3(0,0,-1))
    // Compare the midfoot to the chord between heel and ball, in cm.
    const gap=sample=>sample(7)-(8*sample(1)+6*sample(15))/14
    const rise=gap(sole),inset=-gap(inside)
    t.diagnostic(JSON.stringify({lift,rise,inset}))
    assert.ok(rise>.9&&rise<1.4)
    assert.ok(inset>.025&&inset<.21)
  }
})

test('the instep turns gradually across the toe cap under load',t=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  for(const lift of [0,.4,.76,1]){
    f.motion.lift=lift;f.pose();f.prepare();shape.update(1)
    const p=f.sock.geometry.attributes.position,angles=[]
    for(let row=7;row<=24;row++){
      const i=(N+1)*row+3*N/4,j=i-N-1
      angles.push(180/Math.PI*Math.atan2(p.getY(i)-p.getY(j),p.getX(j)-p.getX(i)))
    }
    const turn=Math.max(...angles.slice(1).map((a,i)=>Math.abs(a-angles[i])))
    assert.ok(turn<4.5)
    t.diagnostic(JSON.stringify({lift,turn}))
    for(let i=1;i<N/2;i++){
      for(const read of ['getX','getY','getZ']){
        assert.ok(Math.abs(p[read](i)-p[read](N-i))<.0001)
      }
    }
  }
})

function axis(f,t,level){
  const {position:p,digit}=f.front.mesh.geometry.attributes
  let left=Infinity,right=-Infinity
  for(let i=0;i<p.count;i++)if(f.front.owner[i]===t&&Math.abs(digit.getX(i)-level)<.045){
    const z=p.getZ(i)
    left=Math.min(z,left)
    right=Math.max(z,right)
  }
  return (left+right)/2
}

test('all five toe shafts point forward and stay in order',t=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true;f.showForm(true)
  f.prepare();shape.update(1)
  let previous=-Infinity
  const drift=[]
  for(let i=0;i<5;i++){
    const z=axis(f,i,.78)
    const delta=Math.abs(z-axis(f,i,.2))
    assert.ok(z>previous+.85)
    assert.ok(delta<(i===4?.05:.12))
    drift.push(+delta.toFixed(3))
    previous=z
  }
  t.diagnostic('Lateral drift, fifth to first toe, cm '+drift.join(' / '))
})

test('tips fold after the knuckles, extend in sequence, pause and loop without a snap',()=>{
  const m=new CelMotion()
  m.seek(0,false)
  const rest=m.values.slice()
  m.seek(.84/cycle,false)
  assert.ok(m.values[0]<m.values[4]&&m.values[2]<m.distal[2])
  m.seek(2.19/cycle,false)
  assert.ok(m.values[4]>m.values[3]&&m.values[3]>m.values[0])
  const frozen=m.values.slice()
  assert.equal(m.step(.1,false),false)
  assert.deepEqual(m.values,frozen)
  m.seek(2.19/cycle,true)
  assert.ok(m.values[4]>frozen[4])
  m.seek(1,false)
  assert.deepEqual(m.values,rest)
  m.speed=.5
  m.paused=false
  m.step(.1,false)
  assert.ok(Math.abs(m.time-.05)<1e-6)
  m.strength=0
  m.seek(.2,true)
  assert.ok(m.values.every(v=>v===0))
})

test('the reinforced toe and gathered rows stay continuous at maximum fold strength',()=>{
  const {feet:[,f]}=setup()
  f.standing=true
  const shape=silhouette(f,T.BufferGeometry)
  f.motion.lift=.76;f.motion.strength=1
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),n=a.clone()
  let low=Infinity,high=-Infinity
  for(let frame=0;frame<=54;frame++){
    f.motion.seek(frame/54,false);f.pose();f.prepare();shape.update(1,1.4)
    const g=f.sock.geometry,{position:p,normal,relief,knit}=g.attributes
    const stitch=3*(N+1)+35
    low=Math.min(low,p.getY(stitch));high=Math.max(high,p.getY(stitch))
    let crest=0,hollow=0
    for(let j=0;j<9*(N+1);j++){
      crest=Math.max(crest,relief.getX(j));hollow=Math.min(hollow,relief.getX(j))
    }
    assert.ok(crest>.12&&hollow<-.075)
    for(let j=0;j<18*(N+1);j++){
      const gap=1+knit.getY(j+N+1)-knit.getY(j)
      assert.ok(gap>.6&&gap<1.4,'sliding stitch order')
    }
    for(let j=0;j<18*N*24;j+=3){
      const i0=g.index.getX(j),i1=g.index.getX(j+1),i2=g.index.getX(j+2)
      a.fromBufferAttribute(p,i0);b.fromBufferAttribute(p,i1);c.fromBufferAttribute(p,i2)
      b.sub(a).cross(c.sub(a))
      n.fromBufferAttribute(normal,i0)
      n.add(a.fromBufferAttribute(normal,i1)).add(a.fromBufferAttribute(normal,i2))
      if(b.dot(n)<=0)assert.fail('Inside-out toe face '+j/3+' at frame '+frame)
    }
  }
  assert.ok(high-low>.45)
})

test('the sliding knit follows local strain, changes sides and relaxes on a seek',t=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  function frame(time,folds=1,lift=.76){
    f.motion.lift=lift
    f.motion.seek(time/cycle,false)
    f.pose();f.prepare();shape.update(1,folds)
    const {position,uv,knit,crease,gather}=f.sock.geometry.attributes
    for(const a of [knit,crease,gather])assert.ok(a.array.every(Number.isFinite))
    let extension=0,compression=0,mass=0,moment=0,slip=0
    for(let i=0;i<knit.count;i++){
      const h=knit.getZ(i)
      extension=Math.max(extension,knit.getX(i))
      compression=Math.min(compression,knit.getX(i))
      slip=Math.max(slip,Math.abs(knit.getY(i)))
      moment+=h*(uv.getX(i)-.75)*N
      mass+=h
      if(uv.getX(i)<=.5||uv.getY(i)>=18)assert.equal(h,0)
    }
    return {extension,compression,slip,mass,center:moment/(mass||1),p:position.array.slice()}
  }
  // First frame is already bent. The comparison mesh must still be neutral.
  const curl=frame(1.13),extend=frame(2.62),flat=frame(1.13,0)
  assert.ok(curl.extension>.18&&curl.compression<-.13&&extend.compression<-.13)
  assert.ok(curl.mass>25&&extend.mass>25&&curl.center>extend.center+1)
  assert.ok(frame(.6).center>1&&frame(2.3).center<-1)
  assert.equal(flat.mass,0)
  assert.ok(flat.slip>.15&&flat.slip===curl.slip)
  let height=0
  for(let i=0;i<curl.p.length;i+=3){
    const delta=Math.hypot(curl.p[i]-flat.p[i],curl.p[i+1]-flat.p[i+1],curl.p[i+2]-flat.p[i+2])
    height=Math.max(height,delta)
  }
  assert.ok(height>.03&&height<.1)
  t.diagnostic('Maximum fold displacement at 1.13 s, mm '+(10*height).toFixed(3))
  for(const lift of [0,.4,.76,1]){
    const rest=frame(0,1,lift)
    assert.equal(rest.mass,0)
    assert.ok(rest.slip<1e-5)
  }
  assert.deepEqual(frame(1.13).p,curl.p)
})

test('damaged toe stitches stay attached to the unfiltered fray positions',()=>{
  const {feet:[,f]}=setup()
  const shape=silhouette(f,T.BufferGeometry)
  f.standing=true
  f.cloth.damage(at(41,5))
  f.wake()
  for(let i=0;i<6;i++)f.advance(1/60)
  f.motion.seek(.47,false);f.pose();f.prepare();shape.update(1)
  const p=f.sock.geometry.attributes.position
  const answer=new Float32Array(3)
  let checked=0
  for(const [i] of f.cloth.boundary){
    const k=i+Math.floor(i/N)
    const source=f.geo.attributes.position
    reshape(source.getX(k),source.getY(k),source.getZ(k),f.bones.lift,1,answer,0)
    assert.deepEqual(p.array.subarray(k*3,k*3+3),answer)
    const {knit,gather}=f.sock.geometry.attributes
    assert.equal(Math.abs(knit.getY(k)),0)
    assert.equal(knit.getZ(k),0)
    assert.equal(gather.getX(k)+gather.getY(k)+gather.getZ(k),0)
    checked++
  }
  assert.ok(checked>0)
})
