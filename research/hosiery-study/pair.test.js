import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Vector3,Raycaster} from 'three'
import {Foot} from './foot.js'
import {form} from './form.js'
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
