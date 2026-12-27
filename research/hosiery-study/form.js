// Cross sections in cm. Positive X points toward the toes, +Z is medial.
// Each section connects the instep/shin to the sole/Achilles tendon.
import {sculpt,pointFoot,bell,extendFoot} from './sculpt.js'
import {cuffRow,cuffHeight,bandRows} from './leg.js'
export const N=56,H=cuffRow+1,M=N*H
export const at=(i,j)=>j*N+(i%N+N)%N
const {sin,cos,PI,min,max}=Math
// Cutting planes only. The cross-section itself is measured on the skin.
const sections=[
  [12,14.8,3.6,14.8,.13],
  [16,13.46,4.13,13.46,.02],
  [20,12,4.77,12.01,.23],
  [24,10.05,5.72,9.95,.66],
  [28,8.36,6.66,7.89,.96],
  [32,6.91,7.49,5.73,.81],
  [36,5.62,8.22,3.6,.39],
  [40,4.69,8.92,1.57,.09],
  [44,4.15,9.69,-.68,.12],
  [48,3.97,10.52,-2.62,.78],
  [52,3.90,11.47,-3.65,2.39],
  [56,3.82,12.71,-3.75,4.6],
  [60,3.89,14.2,-3.43,7.38],
  [64,4.04,15.98,-3.21,10.28],
  [70,4.23,18.57,-3.52,14.74],
  [76,4.4,21.1,-4.20,19.3],
  [84,4.58,25.29,-5.45,24.95],
  [94,4.94,31.01,-6.31,31.01],
  [100,5.15,34.65,-6.21,34.65],
  [111,5.69,41,-5.51,41],
  [119,6.19,46,-4.67,46],
  [125,6.05,51,-4.93,51],
  [cuffRow,8,cuffHeight,-9,cuffHeight]
].map(([j,ax,ay,bx,by])=>[j,extendFoot(ax),ay,extendFoot(bx),by])
function section(j){
  let k=1
  while(sections[k][0]<j)k++
  const a=sections[k-1],b=sections[k],c=sections[Math.max(k-2,0)],d=sections[Math.min(k+1,sections.length-1)]
  const dt=b[0]-a[0],t=(j-a[0])/dt
  return b.slice(1).map((v,i)=>{
    i++
    const da=(b[i]-c[i])*dt/(b[0]-c[0]),db=(d[i]-a[i])*dt/(d[0]-a[0])
    return a[i]+(v-a[i])*t*t*(3-2*t)+t*(1-t)*((1-t)*da-t*db)
  })
}
function normalField(points){
  const out=new Float32Array(points.length)
  for(let j=0;j<H;j++)for(let i=0;i<N;i++){
    const k=3*at(i,j)
    const a=3*at(i-1,j),b=3*at(i+1,j),c=3*at(i,max(0,j-1)),d=3*at(i,min(H-1,j+1))
    const x=points[b]-points[a],y=points[b+1]-points[a+1],z=points[b+2]-points[a+2]
    const u=points[d]-points[c],v=points[d+1]-points[c+1],w=points[d+2]-points[c+2]
    let X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u
    if(!j){X=1;Y=0;Z=0}
    const len=Math.hypot(X,Y,Z)||1
    out.set([X/len,Y/len,Z/len],k)
  }
  return out
}

// Sample the support planes of a stretched fabric spanning the negative
// space between toes. The same routine also handles planar ring sections.
const ring=Array.from({length:N},(_,i)=>{
  const t=(i/N-.5)*2*PI
  return [sin(t),cos(t)]
})
function envelope(samples,steps,offset){
  const planes=[]
  for(let j=0;j<=steps;j++){
    const angle=steps?j/steps*PI/2:0
    const a=sin(angle)
    for(const [s,c] of ring){
      const b=s*cos(angle),d=c*cos(angle)
      let extent=-Infinity
      for(const p of samples)extent=max(extent,a*p[0]+b*p[1]+d*p[2])
      planes.push([a,b,d,extent+offset])
      if(steps&&j===steps)break
    }
  }
  return (x,y,z)=>{
    let t=Infinity
    for(const p of planes){
      const dot=x*p[0]+y*p[1]+z*p[2]
      if(dot>0)t=min(t,p[3]/dot)
    }
    return t
  }
}
function fit(cage){
  const {verts,faces}=cage
  const rows=[],dist=new Float32Array(verts.length)
  const cap=sections[0][0]
  for(let j=cap;j<H;j++){
    const [ax,ay,bx,by]=section(j)
    const length=Math.hypot(ax-bx,ay-by),ex=(ax-bx)/length,ey=(ay-by)/length
    for(let k=0;k<verts.length;k++)dist[k]=(verts[k][0]-bx)*ey-(verts[k][1]-by)*ex
    const points=[]
    for(const f of faces){
      for(let k=0;k<f.length;k++){
        const a=f[k],b=f[(k+1)%f.length]
        if(dist[a]<0||dist[b]>=0)continue
        const A=verts[a],B=verts[b],t=dist[a]/(dist[a]-dist[b])
        const x=A[0]+(B[0]-A[0])*t,y=A[1]+(B[1]-A[1])*t
        points.push([0,(x-bx)*ex+(y-by)*ey,A[2]+(B[2]-A[2])*t])
      }
    }
    const q=points.map(p=>p[1]),z=points.map(p=>p[2])
    const h=(max(...q)-min(...q))*.5,w=(max(...z)-min(...z))*.5
    const cy=min(...q)+h,cz=min(...z)+w
    const ray=envelope(points.map(([x,y,z])=>[x,y-cy,z-cz]),0,.089)
    rows[j]=ring.map(([s,c])=>{
      const t=ray(0,h*s,w*c),r=cy+t*h*s
      return [bx+ex*r,by+ey*r,cz+t*w*c]
    })
    if(j!==cap)continue
    // Parametrize the closed end from a transverse seam to this first ring.
    const y0=1.5
    const box=verts.filter(p=>p[0]>=bx).map(([x,y,z])=>[x-bx,y-y0,z-cz])
    const reach=envelope(box,16,.119)
    for(let row=0;row<cap;row++){
      const phi=row/cap*PI/2
      rows[row]=ring.map(([s,c],i)=>{
        const x=5.96*cos(phi),y=sin(phi)*(rows[cap][i][1]-y0)
        const z=sin(phi)*(rows[cap][i][2]-cz)+3.56*(1-sin(phi))*c
        const t=reach(x,y,z)
        return [bx+x*t,y0+y*t,cz+z*t]
      })
    }
  }
  const base=new Float32Array(3*M),upright=new Float32Array(3*M)
  for(let j=0;j<H;j++)for(let i=0;i<N;i++){
    const p=rows[j][i].map((v,a)=>{
      const around=rows[j][(i+1)%N][a]+rows[j][(i+N-1)%N][a]-2*v
      const along=j&&j<H-1?rows[j-1][i][a]+rows[j+1][i][a]-2*v:0
      return v+.17*around+.14*along
    })
    base.set(pointFoot(...p),3*at(i,j))
    upright.set(p,3*at(i,j))
  }
  return {base,upright}
}

export function form(){
  const cage=sculpt(),{base,upright}=fit(cage),normals=normalField(base),rest=base.slice()
  const standingNormals=normalField(upright)
  for(let j=0;j<H;j++)for(let i=0;i<N;i++){
    const k=at(i,j)*3,t=i/N*PI*2
    const welt=.084*bell((j-cuffRow)/1.2)+.047*bell((j-cuffRow+bandRows)/1.21)
    const wrinkle=welt+.042*bell((j-49)/10)*(.5+.5*sin(1.72*j+2*sin(t*2)+t*3))
    for(let a=0;a<3;a++){
      rest[k+a]+=normals[k+a]*(.036+wrinkle)
      upright[k+a]+=standingNormals[k+a]*(.036+wrinkle)
    }
  }
  return {rest,normals,cage,upright}
}
