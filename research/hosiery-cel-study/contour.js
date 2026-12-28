import {N,H} from '../hosiery-study/form.js'
import {smooth} from '../hosiery-study/sculpt.js'
import {finishNormals} from './knit-light.js'
import {wrapToes} from './toe-cap.js'
import {knitMotion} from './knit-motion.js'

const stride=N+1,base=stride*H
const last=82
const relaxed=new Float32Array(last*stride*3)
const buffer=new Float32Array(relaxed.length)
const fraction=new Float32Array(last*stride)

// The first ring folds back on itself to close the toe. Across that fold
// the previous neighbour is on the other half of the *next* ring. The
// repeated column at N is only a UV boundary, never a geometric edge.
export function fair(g,amount){
  const {position,deformation}=g.attributes
  const src=position.array,strain=deformation.array
  relaxed.set(src.subarray(0,relaxed.length))
  for(let row=0;row<last;row++){
    const falloff=1-smooth((row-68)/13)
    for(let i=0;i<N;i++){
      const a=row*stride+i
      fraction[a]=falloff*Math.max(0,1-4*strain[3*a+1]-3*strain[3*a])
    }
  }
  // Jacobi passes blend the changing tangent over a few adjacent courses.
  // Pin the lip and the first ring around a cut to the solver's positions.
  for(let pass=0;pass<6;pass++){
    const p=pass%2?buffer:relaxed,q=pass%2?relaxed:buffer
    for(let row=0;row<last-1;row++){
      const offset=row*stride
      for(let i=0;i<N;i++){
        const j=offset+i,k=3*j
        const a=i?k-3:k+3*(N-1),b=i===N-1?3*offset:k+3
        const u=row?k-3*stride:3*(stride+(N-i)%N),v=k+3*stride
        const w=fraction[j]
        for(let n=0;n<3;n++){
          const x=p[k+n]
          q[k+n]=x+w*(.12*(p[a+n]+p[b+n]-2*x)+.26*(p[u+n]+p[v+n]-2*x))
        }
      }
    }
    q.set(p.subarray(3*(last-1)*stride),3*(last-1)*stride)
  }
  // Limit shrinkage on convex surfaces to keep clearance over the skin.
  // Permit a wider round-over at the thick reinforced toe and heel.
  for(let row=0;row<last;row++){
    const start=row*stride
    const limit=.092+.062*(1-smooth(row/6))+.063*smooth((row-40)/8)*(1-smooth((row-54)/8))
    for(let i=0;i<N;i++){
      const k=3*(start+i)
      const x=relaxed[k]-src[k],y=relaxed[k+1]-src[k+1],z=relaxed[k+2]-src[k+2]
      const w=amount*limit/Math.sqrt(limit*limit+x*x+y*y+z*z)
      src[k]+=w*x
      src[k+1]+=w*y*smooth(src[k+1]/.21)
      src[k+2]+=w*z
    }
    src.copyWithin(3*(start+N),3*start,3*start+3)
  }
  roundBall(src,amount)
}

// The first straight course and the curved toe cap have different spacing.
// Diffuse height by the actual X distance so a raised heel cannot turn
// that change in spacing into a visible hinge on the top of the foot.
function roundBall(p,amount){
  const step=3*stride
  for(let i=N/2+1;i<N;i++){
    const side=smooth((Math.min(i-N/2,N-i)-2)/7)
    if(!side)continue
    for(let j=3;j<=29;j++){
      const k=j*step+3*i
      relaxed[j]=p[k+1]
      const l=p[k-step]-p[k],r=p[k]-p[k+step]
      buffer[j]=l>.01&&r>.01?l/(l+r):-1
    }
    for(let pass=0;pass<16;pass++){
      let previous=relaxed[3]
      for(let j=4;j<29;j++){
        const height=relaxed[j],t=buffer[j]
        if(t>=0)relaxed[j]+=.82*fraction[j*stride+i]*(previous*(1-t)+t*relaxed[j+1]-height)
        previous=height
      }
    }
    for(let j=4;j<29;j++){
      const k=j*step+3*i+1
      const w=side*smooth((j-3)/6)*smooth((29-j)/9)
      p[k]+=amount*w*Math.max(-.036,Math.min(.245,relaxed[j]-p[k]))
    }
  }
}

// Fairing tends to shrink convex patches. Restore the ease of the original
// garment along the filtered outward normals, locking torn lips and contact.
export function ease(g,amount){
  finishNormals(g)
  const p=g.attributes.position.array,n=g.attributes.brush.array
  for(let row=0;row<last;row++){
    const width=.052+.089*(1-smooth(row/10))+.063*smooth((row-27)/17)*(1-smooth((row-52)/11))
    for(let i=0;i<=N;i++){
      const j=row*stride+i%N,k=3*(row*stride+i)
      const w=amount*width*fraction[j]
      p[k]+=n[k]*w
      p[k+1]+=n[k+1]*w*smooth(p[k+1]/.32)
      p[k+2]+=n[k+2]*w
    }
  }
  // Each end of the folded seam has just three distinct neighbours.
  // Re-centre the fan inside that triangle after adding clearance. A
  // normal offset at the pole itself can otherwise turn the fan inside out.
  for(const i of [0,N/2]){
    const a=i?i-1:1,b=stride+i,c=stride+(i||N)-1
    if(!fraction[i]||!fraction[a]||!fraction[b]||!fraction[c])continue
    for(let q=0;q<3;q++){
      const next=i?i-2:2
      const side=.5*(p[3*(stride+a)+q]+p[3*(stride+N-a)+q])
      p[3*a+q]=p[3*(N-a)+q]=.415*p[3*next+q]+.585*side
      p[3*i+q]=(p[3*a+q]+p[3*b+q]+p[3*c+q])/3
      if(!i)p[3*N+q]=p[q]
    }
  }
}

export function foldNormals(g){
  const {position,normal}=g.attributes
  for(let i=1;i<N/2;i++){
    const a=3*i,b=3*(N-i)
    if(Math.abs(position.array[a]-position.array[b])>.001)continue
    for(let k=0;k<3;k++){
      normal.array[a+k]=normal.array[b+k]=(normal.array[a+k]+normal.array[b+k])*.5
    }
  }
}

// Subdivide every live triangle into four. The base vertices stay at their
// original IDs for attachments. One midpoint per edge prevents T-junctions.
// Horizontal, vertical and diagonal midpoints occupy consecutive blocks.
const horizontal=base,vertical=2*base,diagonal=3*base
const total=4*base
const pairs=new Uint16Array(2*total)
for(let j=0;j<H;j++)for(let i=0;i<=N;i++){
  const a=j*stride+i,b=i<N?a+1:a,c=j<H-1?a+stride:a
  pairs.set([a,b],2*(horizontal+a))
  pairs.set([a,c],2*(vertical+a))
  pairs.set([b,c],2*(diagonal+a))
}

function splitFaces(source,target){
  const idx=source.index.array,out=target.index.array
  let k=0
  for(let n=0;n<source.drawRange.count;n+=6){
    const a=idx[n],b=a+1,c=a+stride,d=c+1
    const ab=a+horizontal,ac=a+vertical,bc=a+diagonal,bd=b+vertical,cd=c+horizontal
    out[k++]=a;out[k++]=ab;out[k++]=ac
    out[k++]=ab;out[k++]=b;out[k++]=bc
    out[k++]=ac;out[k++]=bc;out[k++]=c
    out[k++]=ab;out[k++]=bc;out[k++]=ac
    out[k++]=b;out[k++]=bd;out[k++]=bc
    out[k++]=bd;out[k++]=d;out[k++]=cd
    out[k++]=bc;out[k++]=cd;out[k++]=c
    out[k++]=bd;out[k++]=cd;out[k++]=bc
  }
  target.setDrawRange(0,k)
  target.index.needsUpdate=true
}

function interpolate(attr,out){
  const src=attr.array,dst=out.array,n=attr.itemSize
  dst.set(src)
  for(let i=base;i<total;i++){
    const a=pairs[2*i]*n,b=pairs[2*i+1]*n
    for(let k=0;k<n;k++)dst[n*i+k]=(src[a+k]+src[b+k])*.5
  }
  out.needsUpdate=true
}

// Evaluate a cubic Hermite arc at t=.5. Tangents are chord projections
// onto the endpoint tangent planes. At a tear use the straight edge to
// keep the filaments rooted, and never let a midpoint sink below the floor.
function curvedEdges(g,amount){
  const {position,normal,deformation}=g.attributes
  const p=position.array,n=normal.array,s=deformation.array
  for(let i=base;i<total;i++){
    const a=pairs[2*i]*3,b=pairs[2*i+1]*3,k=i*3
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const w=.125*amount*Math.max(0,1-3*s[k+1]-s[k])
    const u=w*(x*n[a]+y*n[a+1]+z*n[a+2]),v=w*(x*n[b]+y*n[b+1]+z*n[b+2])
    p[k]+=v*n[b]-u*n[a]
    p[k+1]=Math.max(0,p[k+1]+v*n[b+1]-u*n[a+1])
    p[k+2]+=v*n[b+2]-u*n[a+2]
  }
}

export function refinedKnit(source,foot){
  const g=new source.constructor()
  const drape=knitMotion(foot)
  g.userData.facesPerTriangle=4
  const Attribute=source.index.constructor
  g.setIndex(new Attribute(new Uint16Array(4*source.index.count),1))
  g.setAttribute('relief',new Attribute(new Float32Array(total),1))
  g.setAttribute('knit',new Attribute(new Float32Array(total*4),4))
  g.setAttribute('crease',new Attribute(new Float32Array(total*3),3))
  g.setAttribute('gather',new Attribute(new Float32Array(total*3),3))
  for(const name of ['position','normal','uv','wale','deformation','brush']){
    const n=name==='uv'?2:3
    g.setAttribute(name,new Attribute(new Float32Array(n*total),n))
  }
  interpolate(source.attributes.uv,g.attributes.uv)
  let version=-1
  function update(amount,skin,folds){
    if(version!==source.index.version){
      splitFaces(source,g)
      version=source.index.version
    }
    finishNormals(source)
    for(const key of ['position','normal','wale','deformation','brush']){
      interpolate(source.attributes[key],g.attributes[key])
    }
    curvedEdges(g,amount)
    wrapToes(g,skin,amount)
    drape(g,amount,folds)
    g.boundingSphere=null
  }
  return {geometry:g,update}
}
