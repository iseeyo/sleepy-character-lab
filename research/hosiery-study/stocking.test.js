import test from 'node:test'
import assert from 'node:assert/strict'
import {form,N,H,M,at} from './form.js'
import {Stocking} from './stocking.js'

const surface=form()
const make=(settings={})=>new Stocking(surface,{strength:50,stretch:65,denier:20,...settings})
function verify(s){
  assert.ok(s.p.every(Number.isFinite))
  assert.ok(s.count<=s.tri.length&&s.linkCount<=s.lengths.length)
  for(let k=0;k<s.linkCount*2;k++)assert.ok(s.active[s.ids[k]/3])
  const maxVertex=(N+1)*H
  assert.ok(s.tri.subarray(0,s.count).every(i=>i<maxVertex))
  for(const t of s.threads)assert.ok(s.active[t.a]&&s.active[t.b])
}
test('toe cap closes, including after pulling and releasing the forefoot',()=>{
  const s=make()
  assert.equal(s.count,6*N*(H-1))
  for(let i=0;i<N;i++){
    assert.ok(s.distance(3*i,3*at(-i,0))<1e-5)
    assert.ok(s.distance(3*i,3*at(-i,0),surface.rest)<1e-5)
  }
  s.pick(at(41,4))
  s.grab.target[1]+=3
  for(let i=0;i<40;i++)s.step()
  assert.deepEqual(s.p.slice(0,3*N),surface.rest.slice(0,3*N))
  s.release()
  for(let i=0;i<225;i++)s.step()
  verify(s)
  assert.ok(s.p.every((x,i)=>Math.abs(x-surface.rest[i])<.01))
})
test('instep, ankle, heel and calf keep particles on the outside of the local contact plane',()=>{
  const s=make()
  for(const id of [at(37,24),at(30,52),at(14,49),at(0,76)]){
    s.pick(id)
    for(let k=0;k<3;k++)s.grab.target[k]-=3*s.n[id*3+k]
    for(let i=0;i<8;i++)s.step()
    for(let k=N*3;k<3*(M-N);k+=3){
      const distance=[0,1,2].reduce((sum,q)=>sum+s.n[k+q]*(s.p[k+q]-s.rest[k+q]),0)
      assert.ok(distance>=-.023)
    }
    s.release()
  }
  verify(s)
})
test('run propagates along the knit, bridges snap and dense fabric resists tearing',()=>{
  const s=make(),dense=make({denier:120}),initial=at(37,24)
  for(const sock of [s,dense]){
    assert.ok(sock.damage(initial,3))
    for(let k=0;k<120;k++)sock.propagate(.02)
    assert.equal(sock.runs.length,0)
    assert.ok(sock.threads.length)
    assert.ok(!sock.holes[at(43,24)])
    sock.breakThread(sock.threads[0])
    for(let k=0;k<24;k++)sock.step()
    assert.equal(sock.threads[0].snap,1)
    verify(sock)
  }
  assert.ok(s.holes[at(37,45)]&&s.holes[at(37,10)])
  assert.ok(s.count<dense.count&&s.threshold<dense.threshold)
  assert.ok(make({strength:95}).threshold>s.threshold)
})
test('overlapping cuts around UV seam and near toe do not corrupt the original',()=>{
  const snapshot=surface.rest.slice(),s=make()
  for(let i=0;i<46;i++)s.damage(at(i%5-2,1+i*2),2,i%8===0)
  for(let k=0;k<64;k++){s.propagate(.04);s.step()}
  verify(s)
  assert.deepEqual(snapshot,surface.rest)
  assert.deepEqual(make().p,snapshot)
})

test('a break at the toe seam progressively releases the cap and keeps earlier damage',()=>{
  const s=make(),hole=at(29,40)
  s.damage(hole,2,false)
  s.pick(at(40,5))
  s.damage(s.grab.id,3)
  assert.equal(s.grab,null)
  s.propagate(.1)
  assert.ok(s.holes[at(40,0)]&&!s.holes[at(12,0)])
  assert.ok(!s.open)
  for(let k=0;k<48;k++){s.propagate(1/60);s.step()}
  assert.ok(s.open&&s.holes[hole])
  assert.ok(s.active.slice(0,10*N).every(v=>v===0))
  assert.ok(s.tri.slice(0,s.count).every(i=>i>=10*(N+1)))
  assert.ok(s.boundary.length>=N)
  verify(s)
  assert.ok(!make().open)
})

test('pull direction controls the initial split before it ladders',()=>{
  const id=at(42,27)
  const cross=make(),along=make()
  const width=s=>s.holes.slice(27*N,28*N).reduce((a,b)=>a+b,0)
  for(const [s,pull] of [[cross,[0,0,3]],[along,[-3,0,0]]]){
    s.pick(id)
    s.rupture(id,pull)
    assert.equal(s.grab,null)
    assert.equal(width(s),2)
    const initial=s.count
    for(let k=0;k<10;k++){s.propagate(.02);s.step()}
    assert.ok(s.count<initial)
    assert.ok(s.threads.length>0)
    assert.ok(!s.holes[at(42,45)])
  }
  assert.ok(width(along)>width(cross))
  for(const s of [cross,along]){
    const area=s.count
    for(let k=0;k<100;k++){s.propagate(.02);s.step()}
    assert.equal(s.tears.length+s.runs.length,0)
    assert.ok(s.threads.some(t=>t.snap===1)&&s.threads.some(t=>!t.snap))
    assert.ok(s.count<area)
    verify(s)
  }
})

test('strain increases during a pull and the released lip is weaker than intact knit',()=>{
  const s=make(),id=at(41,28)
  assert.ok(s.deformation().every((v,i)=>i%3!==0||v===0))
  s.pick(id)
  assert.equal(s.resistance,s.threshold)
  s.grab.target[1]+=2.5
  for(let k=0;k<24;k++)s.step()
  assert.ok(s.deformation()[3*id]>.1)
  s.release()
  for(let k=0;k<180;k++)s.step()
  assert.ok(s.deformation()[3*id]<.01)
  s.damage(id,3,false)
  const lip=s.boundary[0][0]
  s.pick(lip)
  assert.equal(s.deformation()[3*lip+1],1)
  assert.ok(s.resistance<s.threshold)
  verify(s)
})

test('the seam releases in depth and an existing run survives a second overlapping pull',()=>{
  const s=make()
  s.rupture(at(55,31),[2,0,2])
  s.propagate(.09)
  s.rupture(at(1,33),[1,1,3])
  s.rupture(at(41,4),[1,2,3])
  s.propagate(.035)
  assert.ok(s.holes[at(41,0)]&&!s.holes[at(41,9)])
  for(let k=0;k<72;k++){s.propagate(1/30);s.step()}
  assert.ok(s.open&&s.holes[at(55,31)]&&s.holes[at(1,33)])
  assert.ok(s.deformation().every(Number.isFinite))
  verify(s)
})
