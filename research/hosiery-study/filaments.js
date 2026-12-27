import {Vector3} from 'three'
import {N} from './form.js'

const {min,max,sin,cos,floor,PI}=Math
const noise=k=>.5+.5*sin(31.74*sin(13.75*k)+127.1*k)
const vertex=id=>id+floor(id/N)

// Curves share their roots with the deformed lip, including during toe
// flexion. The main rungs remain individually pickable in object space.
export function filaments(foot){
  const {cloth,geo,lines,fibers,fitted,threadSegments,drag}=foot
  const {normal}=geo.attributes
  const colors=lines.attributes.color
  const point=id=>new Vector3().fromArray(fitted,3*id)
  const norm=id=>new Vector3().fromBufferAttribute(normal,vertex(id))
  const gauge=.71+.33*Math.sqrt(foot.settings.denier/60)
  let count=0
  function line(a,b,alpha){
    if(count+2>fibers.count)return
    const opacity=min(1,alpha*gauge)
    colors.setXYZW(count,1,1,1,opacity)
    fibers.setXYZ(count++,a.x,a.y,a.z)
    colors.setXYZW(count,1,1,1,opacity)
    fibers.setXYZ(count++,b.x,b.y,b.z)
  }
  threadSegments.length=0
  const byStart=new Map(cloth.threads.map(t=>[t.a,t]))
  for(const thread of cloth.threads){
    const {a,b,snap,offset,swing}=thread,held=drag?.thread===thread&&!snap
    const grip=thread.grip??.5
    const tug=offset?new Vector3().fromArray(offset).multiplyScalar(
      snap?(1-snap)**3:Math.exp(-15*swing)*cos(48*swing)):null
    const span=(b-a+N)%N
    const A=point(a),B=point(b),out=norm(a).add(norm(b)).normalize()
    const tangent=B.clone().sub(A).normalize().cross(out)
    const length=A.distanceTo(B)
    const slack=max(0,min(1,1.2-length/max(.01,thread.len)))
    const bow=min(.33,.026*length*length)+.036*slack
    // Fine strands share the motion of neighbouring dropped loops,
    // forming small bunches instead of evenly spaced, rigid rungs.
    const next=byStart.get(a+N)
    if(!snap&&next&&!next.snap&&next.b===b+N&&span<=3){
      const C=point(next.a),D=point(next.b)
      const number=4+floor(3*noise(a))
      for(let k=1;k<number;k++){
        const seed=a*13+k
        const f=(k+.31*sin(seed*7))/number
        const u=A.clone().lerp(C,f)
        const v=B.clone().lerp(D,f+.092*sin(seed*17))
        const mid=u.clone().lerp(v,.5).addScaledVector(out,bow+.014*sin(seed))
        mid.addScaledVector(tangent,.033*sin(seed*9))
        if(held)mid.addScaledVector(drag.offset,.7*(1-f)**2)
        if(drag?.thread===next)mid.addScaledVector(drag.offset,.7*f*f)
        const alpha=.17+.35*noise(seed+13)
        line(u,mid,alpha);line(mid,v,alpha)
      }
    }
    // After rupture each half retracts quickly, overshoots, then curls
    // into an asymmetric loose end. The two halves have independent tails.
    const recoil=1-(1-snap)**3*cos(snap*8)
    for(let side=0;side<2;side++){
      const seed=side?b:a
      const tail=.11+.28*noise(seed)
      const pieces=snap?8:6
      let last=side?B:A
      for(let k=1;k<=pieces;k++){
        const t=k/pieces
        const share=side?1-grip:grip
        const d=share*t*(1-recoil*(1-tail))
        const f=side?1-d:d
        const p=A.clone().lerp(B,f)
        p.addScaledVector(out,4*f*(1-f)*bow)
        if(tug)p.addScaledVector(tug,t)
        if(snap){
          const curl=t*recoil*min(.17,.14*length)
          const wave=PI*t*(1.7+noise(seed))+.8*seed
          p.addScaledVector(tangent,curl*(sin(wave)+.74*sin(seed)))
          p.addScaledVector(out,curl*(.71+.6*cos(wave)))
          p.y-=curl*t*(.61+.64*noise(seed+2))
        }else if(count+2<=fibers.count){
          if(!held)p.addScaledVector(tangent,sin(PI*f)*(.056+.12*slack)*sin(a*13+f*2.6))
          const mid=(k-.5)/pieces*share
          threadSegments.push({thread,a:last,b:p,at:side?1-mid:mid})
        }
        line(last,p,held?1:.64+.16*noise(seed)-.29*t*snap)
        last=p
      }
    }
  }

  // Follow the local cut normal, not a fixed direction in the scene.
  // Closed loops alternate with tapered frays along every open edge.
  for(const [a,b] of cloth.boundary){
    if(count>=fibers.count)break
    const u=point(a),v=point(b),out=norm(a).add(norm(b)).normalize()
    const along=v.clone().sub(u).normalize()
    const inward=along.clone().cross(out)
    if((b===a+N)!==!!cloth.holes[a])inward.negate()
    const cap=(cloth.open||cloth.peel)&&a<16*N&&b<16*N
    line(u,v,.85)
    const num=min(14,max(2,Math.round(u.distanceTo(v)*13)))
    for(let k=0;k<num;k++){
      const seed=a*17+k*3.81+b*.57
      const broken=noise(seed)>(cap?.56:.71)
      const fraction=(k+.17*noise(seed))/num
      const root=u.clone().lerp(v,fraction)
      const end=u.clone().lerp(v,(k+.8)/num)
      const depth=(broken?.05+.28*noise(seed+1)**3:.028+.058*noise(seed+2))*(cap?1.2:1)
      const drift=depth*(noise(seed+5)-.5)*1.37
      let last=root
      for(let j=1;j<=5;j++){
        const t=j/5,arch=broken?t:4*t*(1-t)
        const p=root.clone().lerp(end,broken?.32*t:t)
        p.addScaledVector(inward,arch*depth)
        p.addScaledVector(out,arch*(.018+depth*(.29+.29*sin(seed+5*t))))
        p.addScaledVector(along,arch*(drift*t+.037*sin(seed+6*t)))
        line(last,p,broken?.64-.45*t:.57)
        last=p
      }
    }
  }
  lines.setDrawRange(0,count)
  for(const attr of [colors,fibers]){
    attr.clearUpdateRanges()
    if(count){attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true}
  }
}
