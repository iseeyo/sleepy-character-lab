import {hemHeight} from './leg.js'

// A periodic sheet in mannequin space (cm). Three stations per pleat
// simulate the envelope, leaving the much finer knife folds to the mesh.
export const panels=22,columns=panels*3,rows=8,spacing=3
const {cos,sin,PI,min,max,sqrt,tanh}=Math
const dt=1/100,free=3*columns*rows
export function section(height){
  const t=min(1,height/27)
  return {rx:17.78-3.1*t,rz:24.4-3.27*t,twist:.13*t}
}

export class Drape{
  constructor(){
    const rest=this.rest=new Float64Array(free+3*columns)
    const links=[]
    // Pinned nodes have zero inverse mass. Distribute the whole length
    // correction to the other end when it meets the fixed waistband.
    function join(a,b,k){
      const length=Math.hypot(rest[a]-rest[b],rest[a+1]-rest[b+1],rest[a+2]-rest[b+2])
      links.push(a,b,length,k/(b>=free?1:2))
    }
    for(let j=rows;j>=0;j--){
      const h=j*spacing,{rx,rz,twist}=section(h)
      for(let i=0;i<columns;i++){
        const a=(i/columns+twist/panels)*2*PI
        rest.set([-1.1+rx*cos(a),hemHeight+h,rz*sin(a)],3*(j*columns+i))
      }
      if(j===rows)continue
      for(let i=0;i<columns;i++){
        const at=(di,dj=0)=>3*((j+dj)*columns+(i+di+columns)%columns)
        const p=at(0)
        join(p,at(0,1),.94)   // warp
        join(p,at(1),.32)     // pleats open across the grain
        join(p,at(1,1),.18)
        join(p,at(-1,1),.18)
        join(p,at(2),.105)
        if(j+2<=rows)join(p,at(0,2),.32)
      }
    }
    this.links=Float64Array.from(links)
    this.p=rest.slice()
    this.previous=rest.slice()
    this.follow=new Float64Array(free)
    this.reset()
  }
  reset(){
    this.grab=null
    this.p.set(this.rest)
    this.previous.set(this.rest)
    this.follow.fill(0)
    this.time=this.awake=0
  }
  // Use the nearest material point, even if the previous pull is still
  // swinging. The patch wraps over the seam and preserves its local shape.
  pick({x,y,z}){
    const {p,rest}=this
    let nearest=Infinity,anchor=0
    for(let i=0;i<free;i+=3){
      const d=(p[i]-x)**2+(p[i+1]-y)**2+(p[i+2]-z)**2
      if(d<nearest){nearest=d;anchor=i}
    }
    const patch=[]
    for(let i=0;i<free;i+=3){
      const d=(rest[i]-rest[anchor])**2+(rest[i+1]-rest[anchor+1])**2+(rest[i+2]-rest[anchor+2])**2
      if(d<81)patch.push({i,weight:.64*Math.exp(-d/15),start:p.slice(i,i+3)})
    }
    const room=hemHeight+rows*spacing-rest[anchor+1]
    this.grab={patch,reach:min(1,room/15),target:[0,0,0],offset:[0,0,0]}
  }
  pull({x,y,z}){
    if(!this.grab)return
    const {reach}=this.grab,r=Math.hypot(x,z),span=12*reach
    const s=r?span*tanh(r/span)/r:0,limit=(y>0?6.7:3.5)*reach
    this.grab.target=[s*x,limit*tanh(y/limit),s*z]
  }
  release(){
    if(this.grab)this.awake=2
    this.grab=null
  }
  // Each thigh carries the nearby folds. The hem travels furthest, with
  // less coupling on the back of a leg moving forward and vice versa.
  drive(legs){
    const {follow,rest}=this
    for(let i=0;i<free;i+=3){
      const drop=1-Math.floor(i/(3*columns))/rows
      const side=tanh(rest[i+2]/6)
      let x=0,z=0
      for(const leg of legs){
        const w=legs.length===1?1:(1+leg.side*side)*.5
        const dx=leg.x+1.75,dz=leg.z-leg.neutralZ
        x+=w*dx*(.82+.22*tanh(dx*rest[i]/28))
        z+=w*(dz*.83+leg.side*dx*.29)
      }
      follow[i]=x*drop
      follow[i+2]=z*drop
    }
    this.awake=2
  }
  advance(elapsed,legs){
    if(!this.grab&&this.awake<=0)return false
    this.time+=min(elapsed,.06)
    if(this.time<dt)return false
    do{
      this.step(legs)
      this.time-=dt
      this.awake-=dt
    }while(this.time>=dt)
    return true
  }
  step(legs){
    const {p,previous,rest,follow,grab,links}=this
    // Damped Verlet integration with elastic recovery of pressed folds.
    for(let i=0;i<free;i++){
      const x=p[i]
      p[i]+=(x-previous[i])*.946+dt*dt*(151*(rest[i]+follow[i]-x)-(i%3===1?981:0))
      previous[i]=x
    }
    // Resist local kinks across consecutive pleats without damping
    // translation of a whole panel. Read the same time slice on both sides.
    const width=columns*3
    for(let i=0;i<free;i++){
      const a=i%width<3?i-3+width:i-3,b=i%width>=width-3?i+3-width:i+3
      p[i]+=.085*((previous[a]-rest[a])+(previous[b]-rest[b])-2*(previous[i]-rest[i]))
    }
    if(grab)for(let k=0;k<3;k++)
      grab.offset[k]+=(grab.target[k]-grab.offset[k])*.28
    for(let pass=0;pass<3;pass++){
      for(let m=0;m<links.length;m+=4){
        const i=links[m],j=links[m+1]
        const x=p[i]-p[j],y=p[i+1]-p[j+1],z=p[i+2]-p[j+2]
        const length=sqrt(x*x+y*y+z*z)||1
        const s=(1-links[m+2]/length)*links[m+3]
        p[i]-=s*x;p[i+1]-=s*y;p[i+2]-=s*z
        if(j<free){p[j]+=s*x;p[j+1]+=s*y;p[j+2]+=s*z}
      }
      if(grab)for(const {i,weight,start} of grab.patch){
        for(let k=0;k<3;k++)p[i+k]+=weight*(start[k]+grab.offset[k]-p[i+k])
      }
      // Keep the inside returns of the pleats clear of the moving thighs.
      for(let i=0;i<free;i+=3){
        p[i+1]=min(p[i+1],rest[i+1]+7)
        if(p[i+1]>87)continue
        for(const leg of legs){
          const x=p[i]-leg.x,z=p[i+2]-leg.z
          const q=(x/leg.rx)**2+(z/leg.rz)**2
          if(q<1){
            const s=1/sqrt(q||1)-1
            p[i]+=s*x;p[i+2]+=s*z
          }
        }
      }
    }
  }
}
