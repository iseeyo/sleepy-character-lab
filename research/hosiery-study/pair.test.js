import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Vector3,Raycaster} from 'three'
import {Foot} from './foot.js'
import {form,at,H,N} from './form.js'
import {cuffHeight,hemHeight,cuffRow,bandRows} from './leg.js'
import {skirt} from './skirt.js'
import {padCenters} from './sculpt.js'
const surface=form()
const pair=()=>['right','left'].map(side=>new Foot(side,surface,null,new Matrix4()))

function settle(...feet){
  for(let i=0;i<60;i++)for(const foot of feet)foot.advance(1/60)
  for(const foot of feet)foot.prepare()
}

test('a ray on each of the ten pads hits that digit and side after reflection',()=>{
  const feet=pair()
  for(const f of feet){
    f.showForm(true)
    f.prepare()
    f.model.updateMatrixWorld()
  }
  for(const f of feet)padCenters.forEach((center,i)=>{
    const p=f.model.localToWorld(new Vector3(...center))
    p.y=15
    const ray=new Raycaster(p,new Vector3(0,-1,0))
    const hits=ray.intersectObjects(feet.map(a=>a.front.mesh),false)
    assert.equal(hits[0]?.object===f.front.mesh,true)
    assert.equal(f.front.owner[hits[0].face.a],i)
  })
})

test('opposite drags coexist and each release returns to its own pose',()=>{
  const [right,left]=pair()
  for(const f of [right,left])f.showForm(true)
  right.motion.rest[3]=.27
  left.motion.rest[3]=-.15
  right.motion.splay=.85
  right.motion.hold={toe:3,angle:-.5}
  left.motion.hold={toe:3,angle:.6}
  settle(right,left)
  assert.ok(right.motion.values[3]<-.49&&left.motion.values[3]>.59)
  assert.ok(right.motion.spread>.84&&left.motion.spread===0)
  const held=left.front.mesh.geometry.attributes.position.array.slice()
  right.release()
  settle(right,left)
  assert.ok(Math.abs(right.motion.values[3]-.27)<1e-5)
  assert.deepEqual(left.front.mesh.geometry.attributes.position.array,held)
  left.release()
  settle(left)
  assert.ok(Math.abs(left.motion.values[3]+.15)<1e-5)
})

test('dye, seam damage, automatic flexion and reset stay on the chosen side',()=>{
  const [right,left]=pair()
  left.material({color:'#70233e',polish:'wine',denier:75})
  left.cloth.splitTip()
  settle(right,left)
  assert.equal(left.cloth.open,true)
  assert.equal(left.motion.wave,true)
  assert.ok(left.lines.drawRange.count>0)
  assert.ok(left.geo.drawRange.count<right.geo.drawRange.count)
  assert.equal(right.cloth.open,false)
  assert.equal(right.motion.wave,false)
  assert.equal(right.lines.drawRange.count,0)
  assert.equal(right.uniforms.denier.value,20)
  assert.equal(right.front.mesh.material.uniforms.polish.value,false)
  assert.ok(!left.uniforms.dye.value.equals(right.uniforms.dye.value))
  assert.deepEqual(right.cloth.p,surface.rest)
  const saved=left.cloth.holes.slice()
  right.reset()
  assert.deepEqual(left.cloth.holes,saved)
  assert.equal(left.motion.wave,true)
  left.reset()
  left.prepare()
  assert.equal(left.lines.drawRange.count,0)
  assert.equal(left.geo.drawRange.count,right.geo.drawRange.count)
  assert.equal(left.uniforms.denier.value,75)
})

test('a point cycle stays on the selected side and pauses when standing',()=>{
  const [right,left]=pair()
  const other=right.front.mesh.geometry.attributes.position.array.slice()
  const motion=left.motion
  const rest=motion.point
  motion.cyclePoint(true)
  left.advance(1/60)
  assert.ok(motion.point>rest)
  const angle=motion.point
  left.standing=true
  left.pose()
  left.advance(1/60)
  assert.equal(motion.point,angle)
  assert.equal(left.bones.point,null)
  left.standing=false
  left.pose()
  left.advance(1/60)
  assert.ok(motion.point>angle)
  right.advance(1/60)
  assert.deepEqual(right.front.mesh.geometry.attributes.position.array,other)
  left.reset()
  assert.equal(left.motion.point,rest)
  assert.equal(left.motion.pointing,false)
})

test('the lifted heel clears the floor and the pads stay planted in solo and paired views',()=>{
  const [right,left]=pair()
  for(const f of [right,left]){
    f.standing=true
    f.showForm(true)
  }
  right.motion.lift=1
  right.stride=-1.5
  right.turn=8
  right.pose()
  for(const f of [right,left]){
    const {position}=f.front.mesh.geometry.attributes
    let heel=Infinity,toes=Infinity
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i)
      assert.ok(y>=0)
      if(x<1)heel=Math.min(heel,y)
      if(x>18)toes=Math.min(toes,y)
    }
    assert.ok(f===right?heel>3.9:heel<.01)
    assert.equal(toes,0)
    f.model.updateMatrix()
    const placed=f.model.matrix.clone()
    f.place(true)
    assert.equal(f.model.position.z,0)
    f.place(false)
    f.model.updateMatrix()
    assert.ok(f.model.matrix.equals(placed))
  }
  assert.ok(right.model.position.x<left.model.position.x-2)
  assert.ok(right.model.rotation.y<0)
  assert.equal(left.turn,0)
})

test('standing shins, toe pads and knit stay clear of the opposite side at pose limits',()=>{
  for(const f of pair()){
    f.standing=true
    for(const lift of [0,1])for(const turn of [0,10]){
      f.motion.lift=lift
      f.turn=turn
      f.pose()
      f.prepare()
      const p=new Vector3()
      const sign=f.side==='right'?1:-1
      for(const a of [f.front.mesh.geometry.attributes.position.array,f.fitted]){
        for(let k=0;k<a.length;k+=3){
          p.fromArray(a,k).applyMatrix4(f.model.matrixWorld)
          assert.ok(sign*p.z>.2)
        }
      }
    }
  }
})

test('a plucked bridge moves the lips and recoils from its own grip point',()=>{
  const [right,left]=pair()
  const {cloth}=left
  cloth.damage(at(39,25),3,false)
  left.wake()
  settle(left)
  const t=cloth.threads[0]
  const start=cloth.p.slice(3*t.a,3*t.a+3)
  const pull=Array.from(cloth.n.slice(3*t.a,3*t.a+3),x=>x*.085)
  assert.ok(cloth.pluck(t,.21,pull))
  for(let i=0;i<8;i++)cloth.step()
  assert.notDeepEqual(cloth.p.slice(3*t.a,3*t.a+3),start)
  left.release()
  settle(left)
  assert.equal(t.offset,null)
  assert.equal(t.snap,0)
  assert.ok(left.threadSegments.some(yarn=>yarn.thread===t))
  assert.equal(cloth.pluck(t,.27,[0,15,0]),false)
  assert.equal(t.grip,.27)
  assert.equal(cloth.plucked,null)
  left.wake()
  settle(left)
  assert.equal(t.snap,1)
  assert.ok(!left.threadSegments.some(yarn=>yarn.thread===t))
  assert.ok(left.lines.drawRange.count>0&&left.lines.drawRange.count<=left.fibers.count)
  for(const a of Object.values(left.lines.attributes))assert.ok(a.array.every(Number.isFinite))
  right.material({gloss:90})
  assert.equal(right.uniforms.gloss.value,1.8)
  assert.equal(left.uniforms.gloss.value,1)
  assert.equal(right.cloth.threads.length,0)
})

test('strain and yarn direction agree on both replicas of the UV seam',()=>{
  const [f]=pair()
  f.cloth.rupture(at(0,28),[.2,.6,2])
  settle(f)
  for(const name of ['deformation','wale']){
    const attr=f.geo.attributes[name]
    assert.ok(attr.array.every(Number.isFinite))
    for(let j=0;j<H;j++){
      const i=j*(N+1)
      assert.deepEqual(new Vector3().fromBufferAttribute(attr,i),new Vector3().fromBufferAttribute(attr,i+N))
    }
  }
})

test('the stocking stays below the pleated hem when either heel lifts',()=>{
  const hem=skirt().geometry
  hem.computeBoundingBox()
  const lowest=hem.boundingBox.min.y
  assert.ok(lowest>hemHeight-1&&lowest<hemHeight)
  for(const f of pair()){
    f.standing=true
    for(const lift of [0,.37,1]){
      f.motion.lift=lift
      f.pose()
      f.prepare()
      for(let i=0;i<N;i++){
        const y=f.fitted[at(i,cuffRow)*3+1]
        assert.ok(Math.abs(y-cuffHeight)<.05)
        assert.ok(lowest-y>9&&lowest-y<11)
      }
    }
  }
})

test('a run stops at the welt and leaves the other leg untouched',()=>{
  const [right,left]=pair()
  const c=right.cloth
  const edge=cuffRow-bandRows
  c.pick(at(42,edge+2))
  assert.ok(c.resistance>c.threshold)
  c.release()
  c.damage(at(42,edge-9),2)
  for(let i=0;i<100;i++)c.propagate(1/40)
  assert.ok(c.holes[at(42,edge-1)])
  assert.ok(c.holes.slice(edge*N).every(k=>k===0))
  assert.ok(left.cloth.holes.every(k=>k===0))
  assert.deepEqual(c.p.slice(cuffRow*N*3),surface.rest.slice(cuffRow*N*3))
})
