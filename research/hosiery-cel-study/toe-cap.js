import {N,H} from '../hosiery-study/form.js'
import {smooth} from '../hosiery-study/sculpt.js'

// Look down the sloping toe box, so the projection sees both the tops of
// the toes and their rounded ends. Units are centimetres in posed foot space.
// The support grid is scratch space for one foot, never reused across poses.
const cos=.8,sin=.6,scale=10,width=108,height=100,base=10
const field=new Float32Array(width*height)
const work=new Float32Array(field.length)
const stride=N+1,block=stride*H

// Upper envelope of parabolas along a grid axis. A small radius lets the
// knit sit close on the nail. A wider transverse radius bridges the gaps.
function bridge(from,to,step,radius){
  const k=1/(2*radius*scale*scale)
  for(let j=6*step;j<field.length-6*step;j++){
    let v=from[j]
    for(let d=1;d<=6;d++)v=Math.max(v,Math.max(from[j-d*step],from[j+d*step])-d*d*k)
    to[j]=v
  }
}

function measure(skin){
  field.fill(0)
  const p=skin.attributes.position.array
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1]
    if(x<13||y>6)continue
    const fx=(cos*x-sin*y-base)*scale,fz=p[i+2]*scale+height/2
    const u=Math.floor(fx),z=Math.floor(fz)
    if(u<1||u>=width-1||z<1||z>=height-1)continue
    // Overlap four samples so the contact maximum can pass through a
    // grid boundary without jumping between adjacent nail vertices.
    const k=z*width+u,h=sin*x+cos*y,du=fx-u,dz=fz-z
    const a=h-.055*(du*du+dz*dz),b=a+.055*(2*du-1),d=.055*(2*dz-1)
    field[k]=Math.max(field[k],a)
    field[k+1]=Math.max(field[k+1],b)
    field[k+width]=Math.max(field[k+width],a+d)
    field[k+width+1]=Math.max(field[k+width+1],b+d)
  }
  bridge(field,work,1,.29)
  bridge(work,field,width,.68)
  for(let pass=0;pass<8;pass++){
    const from=pass%2?work:field,to=pass%2?field:work
    for(let i=width;i<from.length-width;i++){
      to[i]=.28*from[i]+.18*(from[i-1]+from[i+1]+from[i-width]+from[i+width])
    }
  }
}

function read(u,z){
  const i=Math.floor(u),j=Math.floor(z),k=j*width+i
  const a=u-i,b=z-j
  return (1-b)*(field[k]*(1-a)+field[k+1]*a)+b*(field[k+width]*(1-a)+field[k+width+1]*a)
}

export function wrapToes(g,skin,amount){
  measure(skin)
  const {position,brush,normal,deformation,uv,relief}=g.attributes
  const p=position.array,n=normal.array,b=brush.array,s=deformation.array
  // Each block starts with the same toe rows (original knots, then the
  // three families of inserted edge points). Leave the sole and torn lips.
  for(let m=0;m<4;m++)for(let j=m*block;j<m*block+12*stride;j++){
    relief.array[j]=0
    const k=j*3
    const x=p[k],y=p[k+1],side=p[k+2]
    const facing=sin*b[k]+cos*b[k+1]
    const outer=smooth((-.23-side)/2.66)
    const toe=smooth((8.7+2*outer-uv.getY(j))/4.7)
    const across=Math.sin(uv.getX(j)*Math.PI*2)
    const pole=smooth((Math.abs(across)*9+uv.getY(j)-1.5)/3)
    const w=amount*pole*toe*smooth((facing-.18)/.55)*smooth((y-.18)/.85)*Math.max(0,1-2*s[k]-3.5*s[k+1])
    if(!w)continue
    const u=(cos*x-sin*y-base)*scale,z=side*scale+height/2
    if(u<3||u>width-4||z<5||z>height-6)continue
    const h=read(u,z),delta=h+.073-(sin*x+cos*y)
    const a=read(u,z-2),d=read(u,z+2)
    const du=(read(u+2,z)-read(u-2,z))*scale/4,dz=(d-a)*scale/4
    const valid=(1-smooth((Math.abs(delta)-.47)/.52))*(1-smooth((du*du+dz*dz-.65)/2.9))
    const fit=w*valid
    const reliefDepth=smooth((6.1+3.8*outer-uv.getY(j))/3.8)
    // Taper the normal displacement off across the folded toe seam,
    // particularly when the underside swings forward during extension.
    const roll=smooth((1.6-across*uv.getY(j))/4.4)
    const offset=fit*roll*reliefDepth*.85*Math.max(-.31,Math.min(.155,delta))
    p[k]+=sin*offset
    p[k+1]+=cos*offset
    // The derivative of the contact field gives a stable lighting normal
    // even for a narrow pad whose crown falls between two coarse wales.
    const mix=fit*.62,v=mix/Math.sqrt(1+du*du+dz*dz)
    b[k]=b[k]*(1-mix)+v*(sin-cos*du)
    b[k+1]=b[k+1]*(1-mix)+v*(cos+sin*du)
    b[k+2]=b[k+2]*(1-mix)-v*dz
    for(let q=0;q<3;q++)n[k+q]+=(b[k+q]-n[k+q])*.74*fit
    const curvature=h-.5*(read(u,z-4)+read(u,z+4))
    relief.array[j]=fit*Math.max(-1,Math.min(1,curvature*10))
  }
  relief.needsUpdate=true
}
