import {N,H} from '../hosiery-study/form.js'
import {rig,followToes} from '../hosiery-study/toes.js'
import {smooth} from '../hosiery-study/sculpt.js'

const stride=N+1,block=stride*H,rows=20,count=rows*stride
const {max,min,sqrt}=Math
const bell=t=>Math.exp(-t*t)
const limit=(x,r)=>max(-r,min(r,x))

function distance(p,i,d){
  const a=3*i,b=3*(i+d)
  const x=p[a]-p[b],y=p[a+1]-p[b+1],z=p[a+2]-p[b+2]
  return sqrt(x*x+y*y+z*z)
}

// The solver measures a tug before posing. Measure the *signed* change in
// loop spacing after articulation against a relaxed foot at the same lift.
// Each foot owns its reference so even a first frame sought mid-cycle works.
export function knitMotion(foot){
  const reference=new Float32Array((rows+1)*N*3)
  const length=new Float32Array(count),width=new Float32Array(count)
  const axial=new Float32Array(count),cross=new Float32Array(count)
  const travel=new Float32Array(count)
  const loss=new Float32Array(stride),center=new Float32Array(stride),grip=new Float32Array(stride)
  const filter=new Float32Array(stride)
  let lift,standing
  function calibrate(bones){
    if(lift===bones.lift&&standing===bones.standing)return
    lift=bones.lift;standing=bones.standing
    reference.set(foot.surface.rest.subarray(0,reference.length))
    followToes(reference,rig([0,0,0,0,0],0,standing,lift),foot.surface)
    for(let r=0;r<rows;r++)for(let i=N/2-1;i<N;i++){
      const j=r*stride+i,a=r*N+i
      length[j]=distance(reference,a,N)
      width[j]=distance(reference,a,i===N-1?1-N:1)
    }
  }
  function sample(){
    calibrate(foot.bones)
    const {position,deformation}=foot.geo.attributes
    const p=position.array,s=deformation.array
    for(let r=0;r<rows;r++)for(let i=N/2-1;i<N;i++){
      const j=r*stride+i
      const intact=max(0,1-3.5*s[3*j+1]-2*s[3*j])
      axial[j]=intact*limit((distance(p,j,stride)-length[j])/max(.08,length[j]),.38)
      cross[j]=intact*limit((distance(p,j,1)-width[j])/max(.08,width[j]),.32)
    }
    // Adjacent loops share tension. Total yarn travel is pinned at both
    // ends of the patch. The excess gathers behind the stiffer toe band.
    for(let i=N/2;i<N;i++){
      let net=0,total=0,moment=0,pad=0
      for(let r=0;r<rows;r++){
        const j=r*stride+i
        const d=.5*axial[j]+.25*(axial[j-1]+axial[j+1])
        travel[j]=net
        const slack=max(0,-d)*smooth((r-4)/3)*(1-smooth((r-12)/3))
        total+=slack
        pad+=max(0,d)*(1-smooth((r-6)/3))
        moment+=slack*(r+.5)
        net+=d
      }
      loss[i]=total
      center[i]=(moment+.36)/(total+.04)
      grip[i]=smooth((pad-.04)/.45)
      for(let r=0;r<rows;r++){
        const j=r*stride+i
        travel[j]=limit(.58*(travel[j]-r*net/rows),.54)
      }
    }
    // Spread the buckle over neighbouring wales, leaving the fine strain
    // on the cap itself local to each joint.
    for(const field of [loss,center,grip]){
      field[N]=field[N-1]
      for(let pass=0;pass<4;pass++){
        filter.set(field)
        for(let i=N/2+1;i<N;i++)field[i]=.5*filter[i]+.25*(filter[i-1]+filter[i+1])
      }
    }
  }
  // Refined vertices are stored by edge family, on a half-stitch grid.
  // Leave the reinforced lip, cut boundaries, stretched yarn and sole free.
  return function drape(g,amount,folds){
    sample()
    const {position,normal,brush,wale,deformation,knit,crease,gather}=g.attributes
    const p=position.array,b=brush.array,n=normal.array,w=wale.array
    const attr=knit.array,s=deformation.array
    for(let m=0;m<4;m++)for(let r=1;r<rows-1;r++){
      const y=r+(m>=2?.5:0)
      for(let i=N/2;i<N;i++){
        const j=r*stride+i,index=m*block+j,k=index*3,a=index*4
        const x=i+(m%2?.5:0)-.75*N
        const live=amount*smooth((.25*N-Math.abs(x))/3)*smooth((y-1)/2)*
          (1-smooth((y-14)/4))*max(0,1-3.5*s[k+1]-2*s[k])
        const next=i+m%2,h=j+m%2,q=y-r
        const along=.5*((.5+q)*(axial[j]+axial[h])+(.5-q)*(axial[j-stride]+axial[h-stride]))
        const across=.5*(cross[j]+cross[h-1])
        const slide=.5*((1-q)*(travel[j]+travel[h])+q*(travel[j+stride]+travel[h+stride]))
        attr[a]=live*(along+.65*across)
        attr[a+1]=live*slide
        attr[a+2]=attr[a+3]=0
        gather.setXYZ(index,0,0,0)
        if(y<3)continue

        // The centre of pressure migrates with the active digits. A long
        // diagonal tuck branches into two shorter ones at the sides.
        const slack=smooth((.5*(loss[i]+loss[next])-.014)/.56)
        const load=live*folds*slack*smooth((y-3)/1.5)*(1-smooth((along+.01)/.14))
        const curl=.5*(grip[i]+grip[next])
        const line=y+.41*slide-.44*(.5*(center[i]+center[next])-9)+.53*slack
        const d1=line-11.96-.178*x-.016*x*x+curl*(1.14+.19*x)
        const d2=line-13.97+.217*x-.006*x*x+curl*(.45-.128*x)
        const d3=line-6.69+.105*x-.016*x*x+.58*curl
        crease.setXYZ(index,d1,d2,d3)
        if(!load)continue
        const g1=load*(bell((x+5-3.3*curl)/5.65)+.18*curl*bell((x-8)/3.4))
        const g2=load*(.73*bell((x-4+.65*curl)/4.3)+.39*bell((x+9)/2.85))
        const g3=load*(.35*bell((x+4.3)/5.1)+.54*bell((x-5.8)/3.5))
        gather.setXYZ(index,g1,g2,g3)
        const f1=g1*bell(d1/.69),f2=g2*bell(d2/.64),f3=g3*bell(d3/.65)
        const ridge=f1+f2+f3
        const slope=-2*(f1*d1/.69**2+f2*d2/.64**2+f3*d3/.65**2)
        attr[a+2]=ridge
        attr[a+3]=slope
        // Millimetre-scale outward displacement. Tilt the lighting normal
        // along the yarn using the derivative of the same Gaussian ridges.
        const len=max(.42,sqrt(w[k]**2+w[k+1]**2+w[k+2]**2))
        const bend=limit(.116*slope/len,.21)/len
        for(let t=k;t<k+3;t++){
          p[t]+=.058*ridge*b[t]
          b[t]-=bend*w[t]
          n[t]-=bend*w[t]
        }
      }
    }
    for(const attribute of [knit,crease,gather]){
      attribute.clearUpdateRanges()
      for(let m=0;m<4;m++)attribute.addUpdateRange(m*block*attribute.itemSize,count*attribute.itemSize)
      attribute.needsUpdate=true
    }
  }
}
