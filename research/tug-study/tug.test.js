import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {splitHoodie,Fabric} from './garment.js'
import {Puppet} from './motion.js'
import {unpack} from './model.mjs'
const data=await unpack(false)
async function load(){
  const {scene,animations}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  scene.updateMatrixWorld(true)
  let body
  scene.traverse(o=>{if(o.isSkinnedMesh)body=o})
  const tris=body.geometry.index.count
  const cloth=new Fabric(splitHoodie(body))
  const rig=new Puppet(scene,animations[0])
  const bone=name=>rig.bones[name].getWorldPosition(new T.Vector3())
  const nearest=(x,y,z)=>{
    const p=new T.Vector3(x,y,z)
    return cloth.nodes.reduce((a,b,i)=>b.rest.distanceTo(p)<cloth.nodes[a].rest.distanceTo(p)?i:a,0)
  }
  return {scene,body,tris,rig,cloth,bone,nearest}
}

test('source mesh is partitioned without missing triangles or hand vertices in the garment',async()=>{
  const {body,tris,cloth}=await load()
  assert.equal(body.geometry.index.count+cloth.mesh.geometry.index.count,tris)
  assert.equal(cloth.renderMap.length,5628)
  assert.equal(cloth.nodes.length,4451)
  assert.equal(cloth.hoodVertices.length,580)
  const bodyIds=new Set(body.geometry.index.array)
  for(const n of cloth.nodes){
    // Some cuff vertices in the source are weighted to the base of the thumb.
    // Check the mesh partition independently from that skinning convention.
    assert.ok(!bodyIds.has(n.ref))
    assert.ok(Math.abs(n.rest.x)<.62&&n.rest.y>.83)
    const bone=body.skeleton.bones[body.geometry.attributes.skinIndex.getX(n.ref)]
    if(bone.name.startsWith('thumb'))assert.equal(n.freedom,0)
    assert.doesNotMatch(bone.name,/toe|calf|eye/)
  }
})

test('pull stretches the local patch, leaves the opposite sleeve untouched, then settles',async()=>{
  const {cloth,nearest}=await load()
  const id=nearest(.1,.91,.11)
  const far=cloth.nodes[nearest(-.51,1.12,.09)]
  const d=new T.Vector3(.18,.02,.07)
  cloth.pick(id)
  for(let i=0;i<24;i++)cloth.step(1/60,d)
  assert.ok(cloth.pin.offset.x>.13)
  assert.equal(far.offset.length(),0)
  assert.ok(cloth.patch.length<cloth.nodes.length*.5)
  cloth.release()
  for(let i=0;i<90;i++)cloth.step(1/60,d)
  assert.equal(cloth.patch.length,0)
  assert.ok(cloth.nodes.every(n=>n.offset.length()===0))
})

test('cuff stays attached and a new grab clears old tension',async()=>{
  const {cloth,nearest}=await load()
  cloth.pick(nearest(-.49,1.14,.095))
  for(let i=0;i<15;i++)cloth.step(1/30,new T.Vector3(-.1,.05,.02))
  assert.ok(cloth.pin.offset.length()>.035)
  const fixed=cloth.patch.filter(n=>n.freedom===0)
  assert.ok(fixed.length>5)
  assert.ok(fixed.every(n=>n.offset.length()<.003))
  cloth.pick(nearest(.51,1.13,.09))
  assert.ok(cloth.nodes.every(n=>n.offset.length()===0))
})

test('sleeve leads with the corresponding arm, hem leans the torso, feet stay in idle pose',async()=>{
  const {scene,cloth,rig,bone,nearest}=await load()
  const rest=await load()
  function tick(n){
    for(let i=0;i<n;i++){rig.step(1/60);rest.rig.step(1/60)}
    scene.updateMatrixWorld(true);rest.scene.updateMatrixWorld(true)
  }
  const drift=name=>bone(name).sub(rest.bone(name))
  rig.grab(cloth.nodes[nearest(-.51,1.12,.09)])
  rig.aim.set(-.33,.2,.13)
  tick(48)
  assert.ok(drift('hand_R').x<-.2)
  assert.ok(drift('hand_R').y>.12)
  assert.ok(drift('hand_R').length()>drift('hand_L').length())
  assert.ok(drift('foot_L').length()<1e-6&&drift('foot_R').length()<1e-6)
  rig.aim.set(0,0,0);tick(120)
  assert.ok(drift('hand_R').length()<1e-4)
  rig.grab(cloth.nodes[nearest(.10,.92,.12)])
  rig.aim.set(.34,0,.12);tick(60)
  assert.ok(drift('head').x>.12)
  assert.ok(drift('foot_R').length()<1e-6)
})
