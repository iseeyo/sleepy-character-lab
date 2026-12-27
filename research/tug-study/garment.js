import * as T from 'three'

const V=()=>new T.Vector3()


// Weld UV seams for simulation only. The GLB packs skin, clothes and hair in one primitive.
export function splitHoodie(source){
  const {attributes:a,index}=source.geometry
  const points=[],weld=[],rep=[],neighbors=[],byPosition=new Map()
  for(let i=0;i<a.position.count;i++){
    const key=V().fromBufferAttribute(a.position,i).toArray().join()
    if(!byPosition.has(key)){
      byPosition.set(key,points.length)
      points.push(source.getVertexPosition(i,V()))
      rep.push(i);neighbors.push(new Set())
    }
    weld.push(byPosition.get(key))
  }
  for(let t=0;t<index.count;t+=3)for(let k=0;k<3;k++){
    const i=weld[index.array[t+k]],j=weld[index.array[t+(k+1)%3]]
    neighbors[i].add(j);neighbors[j].add(i)
  }
  // Seed at the front of the chest in bind pose. A connected flood keeps hands out.
  const seed=new T.Vector3(0,1.21,.14)
  const nearest=p=>points.reduce((k,x,i)=>x.distanceToSquared(p)<points[k].distanceToSquared(p)?i:k,0)
  const ids=[nearest(seed)]
  const local=new Map([[ids[0],0]])
  for(const i of ids)for(const j of neighbors[i])if(!local.has(j)){
    local.set(j,ids.length);ids.push(j)
  }
  // The hood is a separate island. Tint it with the same dye, keeping the drawstrings ivory.
  const hood=new Set([nearest(new T.Vector3(-.12,1.44,-.17))])
  for(const i of hood)for(const j of neighbors[i])hood.add(j)
  const hoodVertices=weld.flatMap((i,k)=>hood.has(i)?[k]:[])
  const color=new T.BufferAttribute(new Float32Array(weld.length*3).fill(1),3)
  source.geometry.setAttribute('color',color)
  source.material.vertexColors=true
  const body=[],cloth=[],copies=[],mapping=new Map()
  for(const i of index.array){
    if(!local.has(weld[i])){body.push(i);continue}
    if(!mapping.has(i)){mapping.set(i,copies.length);copies.push(i)}
    cloth.push(mapping.get(i))
  }
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(copies.length*3),3)
  const uv=new T.BufferAttribute(new Float32Array(copies.length*2),2)
  const renderMap=copies.map(i=>local.get(weld[i]))
  copies.forEach((i,k)=>uv.setXY(k,a.uv.getX(i),a.uv.getY(i)))
  geo.setAttribute('position',pos);geo.setAttribute('uv',uv);geo.setIndex(cloth)
  source.geometry.setIndex(body)
  const nodes=ids.map(i=>({
    ref:rep[i],rest:points[i],
    freedom:T.MathUtils.smoothstep(Math.hypot(Math.abs(points[i].x)-.573,points[i].y-1.046,points[i].z-.076),.052,.136)
      * (1-T.MathUtils.smoothstep(points[i].y,1.40,1.49)),
    links:Array.from(neighbors[i],n=>local.get(n)),
    base:V(),visible:V(),offset:V(),velocity:V(),next:V(),weight:0
  }))
  // Keep cuff material attached to vertices following the root of the thumb.
  for(const n of nodes){
    const bone=source.skeleton.bones[a.skinIndex.getX(n.ref)]
    if(bone.name.startsWith('thumb'))n.freedom=0
  }
  const edges=[]
  nodes.forEach((a,i)=>{for(const j of a.links)if(i<j)edges.push({a,b:nodes[j]})})
  const material=source.material.clone()
  material.vertexColors=false
  material.roughness=.87
  function tint(hex){
    const c=material.color.set(hex).multiplyScalar(1.68)
    for(const i of hoodVertices)color.setXYZ(i,c.r,c.g,c.b)
    color.needsUpdate=true
  }
  const mesh=new T.Mesh(geo,material)
  mesh.frustumCulled=false
  const sum=nodes.map(V),tmp=V()
  // A soft elliptical waistband keeps the denim behind the hem, even in a deep lean.
  function projectHem(n){
    if(n.rest.y>1.065)return
    const p=n.visible
    const x=p.x-pelvis.x,z=p.z-pelvis.z+.006
    const radius=Math.hypot(x/.201,z/.135)
    if(radius<1&&radius>.001){
      const w=1-T.MathUtils.smoothstep(n.rest.y,.934,1.065)
      const d=(1/radius-1)*w
      p.x+=x*d;p.z+=z*d
    }
  }
  function draw(){
    for(const n of nodes){
      n.visible.copy(n.base).add(n.offset)
      projectHem(n)
    }
    for(let k=0;k<copies.length;k++){
      const p=nodes[renderMap[k]].visible
      pos.setXYZ(k,p.x,p.y,p.z)
    }
    pos.needsUpdate=true
    geo.computeVertexNormals()
    // Match normals across the original texture seams.
    const normal=geo.attributes.normal
    for(const n of sum)n.set(0,0,0)
    for(let k=0;k<copies.length;k++)sum[renderMap[k]].add(tmp.fromBufferAttribute(normal,k))
    for(let k=0;k<copies.length;k++){
      const n=sum[renderMap[k]].normalize()
      normal.setXYZ(k,n.x,n.y,n.z)
    }
    geo.computeBoundingSphere()
  }
  const pelvis=V(),hips=source.skeleton.getBoneByName('hips')
  function updateBase(){
    hips.getWorldPosition(pelvis)
    for(const n of nodes)source.getVertexPosition(n.ref,n.base)
  }
  updateBase();draw()
  return {mesh,nodes,pelvis,tint,hoodVertices,edges,renderMap,updateBase,draw}
}

export class Fabric {
  constructor(surface){Object.assign(this,surface);this.patch=[];this.constraints=[];this.pin=null}
  pick(id){
    this.reset()
    this.pin=this.nodes[id]
    // Distances along sewn edges keep a nearby sleeve and torso independent.
    const dist=new Float32Array(this.nodes.length).fill(Infinity)
    dist[id]=0
    const queue=[id]
    for(const i of queue){
      const p=this.nodes[i]
      for(const j of p.links){
        const d=dist[i]+p.rest.distanceTo(this.nodes[j].rest)
        if(d<.38&&d<dist[j]-1e-6){dist[j]=d;queue.push(j)}
      }
    }
    this.nodes.forEach((n,i)=>{
      n.weight=Math.exp(-((dist[i]/.145)**2))
      if(n.weight>.001)this.patch.push(n)
    })
    this.constraints=this.edges.filter(e=>e.a.weight>.001||e.b.weight>.001)
  }
  release(){this.pin=null}
  reset(){
    this.release()
    for(const n of this.patch){n.offset.set(0,0,0);n.next.set(0,0,0);n.velocity.set(0,0,0)}
    this.patch=[];this.constraints=[]
  }
  step(dt,displacement){
    if(!this.patch.length)return
    const pull=this.pin?displacement:null
    const diff=V(),count=Math.max(1,Math.ceil(dt*120)),h=dt/count
    for(const e of this.constraints)e.length=e.a.base.distanceTo(e.b.base)
    let energy=0
    for(let i=0;i<count;i++){
      for(const n of this.patch){
        n.velocity.multiplyScalar(Math.exp(-h*27)).addScaledVector(n.offset,-h*(pull?820:470))
        if(pull)n.velocity.addScaledVector(pull,h*820*n.weight*n.freedom)
        n.next.copy(n.offset).addScaledVector(n.velocity,h)
      }
      for(let iter=0;iter<3;iter++){
        for(const {a,b,length} of this.constraints){
          diff.copy(a.base).add(a.next).sub(b.base).sub(b.next)
          const d=diff.length()
          if(d<1e-6)continue
          const correction=(d-length)/d*(d>length ? .25 : .085)
          if(a.weight>.001)a.next.addScaledVector(diff,-correction)
          if(b.weight>.001)b.next.addScaledVector(diff,correction)
        }
        if(pull)for(const n of this.patch)if(n.weight>.55)
          n.next.lerp(diff.copy(pull).multiplyScalar(n.freedom),.65*n.weight**9)
        for(const n of this.patch)if(n.freedom<1)n.next.multiplyScalar(.1+.9*n.freedom)
      }
      for(const n of this.patch){
        n.velocity.subVectors(n.next,n.offset).divideScalar(h)
        n.offset.copy(n.next)
        energy=Math.max(energy,n.offset.lengthSq(),n.velocity.lengthSq()*.001)
      }
    }
    if(!pull&&energy<1e-9)this.reset()
  }
}
