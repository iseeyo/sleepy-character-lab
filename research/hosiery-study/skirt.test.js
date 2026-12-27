import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Vector3} from 'three'
import {Drape,columns,rows} from './drape.js'
import {skirt,SkirtMotion} from './skirt.js'
import {Foot} from './foot.js'
import {form} from './form.js'
import {hemHeight} from './leg.js'

function settle(d){
  for(let i=0;i<75;i++)d.advance(.03,[])
}
function pull(d){
  d.pick(new Vector3().fromArray(d.p))
  d.pull(new Vector3(8,7,4))
}

test('a grip straddles the seam, lifts locally and swings back to rest',()=>{
  const d=new Drape()
  d.drive([])
  settle(d)
  const initial=d.p.slice()
  pull(d)
  for(let i=0;i<40;i++)d.advance(.01,[])
  const dx=i=>d.p[3*i]-initial[3*i]
  assert.ok(dx(0)>5&&d.p[1]-initial[1]>4)
  assert.ok(dx(1)>4&&dx(columns-1)>4)
  assert.ok(Math.abs(dx(columns/2))<.5)
  assert.deepEqual(d.p.slice(3*rows*columns),d.rest.slice(3*rows*columns))
  d.release()
  d.advance(.03,[])
  assert.ok(dx(0)>1)
  for(let i=0;i<5;i++)d.advance(.03,[])
  assert.ok(dx(0)<0)
  settle(d)
  assert.ok(d.p.every((n,i)=>Math.abs(n-initial[i])<.1))
  assert.equal(d.advance(.03,[]),false)
})

test('the sheet takes fixed steps and bounds a sudden long pull',()=>{
  const a=new Drape(),b=new Drape()
  for(const d of [a,b]){
    pull(d)
    d.pull(new Vector3(1e4,1e4,-1e4))
  }
  for(let n=0;n<10;n++){
    a.advance(.02,[])
    for(let i=0;i<4;i++)b.advance(.005,[])
  }
  assert.deepEqual(a.p,b.p)
  a.advance(5,[])
  assert.ok(a.p.every((v,i)=>Number.isFinite(v)&&Math.abs(v-a.rest[i])<15))
  for(let i=0;i<columns;i++)assert.ok(a.p[3*i+1]<=hemHeight+7)
  a.reset()
  assert.deepEqual(a.p,a.rest)
  assert.equal(a.grab,null)
})

test('posed thighs drive nearby pleats independently and camera motion has no effect',()=>{
  const surface=form()
  const feet=['right','left'].map(side=>new Foot(side,surface,null,new Matrix4()))
  const mesh=skirt(),d=new SkirtMotion(mesh,feet)
  for(const f of feet){f.standing=true;f.pose()}
  for(let i=0;i<70;i++)d.update(.03)
  const rest=d.p.slice(),[right,left]=feet
  right.model.matrixWorld.makeRotationY(1.2)
  assert.equal(d.update(.02),false)
  assert.deepEqual(d.p,rest)
  right.advance(.016,1)
  for(let i=0;i<7;i++)d.update(.03)
  const near=3*5,far=3*(columns-5)
  assert.ok(d.p[near]-rest[near]>1)
  assert.ok(Math.abs(d.p[far]-rest[far])<.5)
  assert.equal(right.motion.lift,0)
  left.stride=-2.5;left.place()
  d.pick(new Vector3().fromArray(d.p,near))
  d.pull(new Vector3(-13,11,1))
  for(let i=0;i<20;i++)d.update(.03)
  const {position,bind,uv}=mesh.geometry.attributes
  const seam=Array.from(uv.array).findIndex(t=>t<0)/2
  const ring=Array.from(uv.array).findIndex((t,i)=>i%2&&t>0)>>1
  for(let i=0;i<ring;i++){
    const point=new Vector3().fromBufferAttribute(position,i)
    assert.equal(point.distanceTo(new Vector3().fromBufferAttribute(position,seam+i)),0)
    for(const leg of d.legs){
      const q=Math.hypot((point.x-leg.x)/(leg.rx-1.8),(point.z-leg.z)/(leg.rz-1.8))
      assert.ok(q>1,'hem clears both thighs')
    }
  }
  assert.ok(right.front.mesh.material.uniforms.hemLift.value.x>2)
  assert.equal(left.cloth.grab,null)
  assert.equal(right.cloth.grab,null)
  d.restore()
  assert.equal(d.grab,null)
  assert.deepEqual(position.array,bind.array)
  left.model.visible=false
  right.place(true)
  d.update(.02)
  assert.equal(d.legs.length,1)
})

test('the repeating heel motion matches the rig without changing manual lift',()=>{
  const foot=new Foot('left',form(),null,new Matrix4())
  foot.standing=true
  foot.motion.lift=.21
  for(const bare of [true,false]){
    foot.showForm(bare)
    for(const pulse of [.16,.68,.83]){
      foot.advance(.016,pulse)
      const {position,normal}=foot.front.mesh.geometry.attributes
      const sample=position.array.slice(),directions=normal.array.slice()
      foot.pose()
      assert.equal(foot.motion.lift,.21)
      assert.ok(sample.every((x,i)=>Math.abs(x-position.array[i])<.005))
      assert.ok(directions.every((x,i)=>Math.abs(x-normal.array[i])<.02))
    }
  }
})
