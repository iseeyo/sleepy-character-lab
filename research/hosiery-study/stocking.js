import {N,H,M,at} from './form.js'
const {sqrt,sin,max,min,abs,floor}=Math
const sq=x=>x*x
const last=3*(M-N)

// The first row joins the two sides of the toe seam. That row and the
// uppermost ring are fixed. A cut deletes both faces and elastic links.
export class Stocking{
  constructor(form,settings){
    this.settings=settings
    this.base=form.rest
    this.rest=form.rest.slice()
    this.n=form.normals
    this.p=this.rest.slice()
    this.old=this.p.slice()
    this.holes=new Uint8Array(M)
    this.tri=new Uint16Array(6*M)
    this.ids=new Uint16Array(12*M)
    this.lengths=new Float32Array(6*M)
    this.soft=new Float32Array(6*M)
    this.lambda=new Float32Array(6*M)
    this.active=new Uint8Array(M)
    this.boundary=[]
    this.threads=[]
    this.runs=[]
    this.peel=null
    this.open=false
    this.version=0
    this.grab=null
    this.rebuild()
  }
  distance(a,b,p=this.p){
    return sqrt(sq(p[a]-p[b])+sq(p[a+1]-p[b+1])+sq(p[a+2]-p[b+2]))
  }
  link(a,b,c){
    const k=this.linkCount++
    this.ids[2*k]=3*a;this.ids[2*k+1]=3*b
    this.soft[k]=c
  }
  // Released loops contract towards the centre of a narrow run. Average
  // along the cut contour to relax square corners on the coarse lattice.
  relaxEdges(){
    const {holes,rest,base,n,boundary}=this
    rest.set(base)
    const adjacent=new Map()
    for(const [a,b] of boundary){
      for(const id of [a,b]){
        if(!adjacent.has(id))adjacent.set(id,[])
        adjacent.get(id).push(a===id?b:a)
      }
    }
    for(const [k] of adjacent){
      const i=k%N,j=floor(k/N)
      const right=holes[k]&&holes[at(i+1,j)]&&!holes[at(i+2,j)]
      const left=holes[at(i-1,j)]&&holes[at(i-2,j)]&&!holes[at(i-3,j)]
      const b=at(i+(right?1:left?-1:0),j)
      const t=.46+.16*sin(k*13.41)
      for(let q=0;q<3;q++){
        const a=3*k+q
        rest[a]+=t*(base[3*b+q]-base[a])+n[a]*(.05+.034*sin(71*k))
      }
    }
    for(let iter=0;iter<3;iter++)for(const [id,list] of adjacent){
      if(list.length!==2)continue
      for(let q=0;q<3;q++){
        const a=3*id+q
        rest[a]+=.54*(.5*(rest[3*list[0]+q]+rest[3*list[1]+q])-rest[a])
      }
    }
    for(const t of this.threads)t.len=this.distance(t.a*3,t.b*3,rest)
  }
  rebuild(){
    const {holes,tri,active,boundary}=this
    this.linkCount=0;this.count=0
    active.fill(0);boundary.length=0
    for(let j=0;j<H-1;j++)for(let i=0;i<N;i++){
      const a=at(i,j),b=at(i+1,j),c=a+N,d=b+N,z=j*(N+1)+i
      if(holes[a])continue
      tri[this.count++]=z;tri[this.count++]=z+1;tri[this.count++]=z+N+1
      tri[this.count++]=z+1;tri[this.count++]=z+N+2;tri[this.count++]=z+N+1
      active[a]=active[b]=active[c]=active[d]=1
      this.link(a,b,.06);this.link(a,c,.04)
      this.link(a,d,.36);this.link(b,c,.36)
      if(!holes[b])this.link(a,at(i+2,j),2.8)
      if(j<H-2&&!holes[c])this.link(a,a+2*N,2.8)
      if(holes[at(i-1,j)])boundary.push([a,c])
      if(holes[b]){this.link(b,d,.06);boundary.push([b,d])}
      if(j&&holes[a-N])boundary.push([a,b])
      if(holes[c]){this.link(c,d,.06);boundary.push([c,d])}
    }
    this.threads=this.threads.filter(t=>active[t.a]&&active[t.b])
    if(boundary.length)this.relaxEdges()
    for(let k=0;k<this.linkCount;k++)this.lengths[k]=this.distance(this.ids[2*k],this.ids[2*k+1],this.rest)
    if(this.grab&&!active[this.grab.id])this.release()
    this.version++
  }
  bridge(i,j){
    if(j<=1||j>=H-2)return
    let l=i,r=i
    while(i-l<10&&this.holes[at(l-1,j)])l--
    while(r-i<10&&this.holes[at(r,j)])r++
    const a=at(l,j),b=at(r,j)
    if(r-l<2||r-l>10||this.threads.length>=230||this.threads.some(t=>t.a===a&&t.b===b))return
    this.threads.push({a,b,len:this.distance(3*a,3*b,this.rest),limit:1.22+.15*sin(87*a),snap:0})
  }
  slit(i,j,width){
    if(j<1||j>=H-2)return false
    let changed=false
    for(let k=i-width;k<i+width;k++){
      const a=at(k,j)
      if(!this.holes[a]){this.holes[a]=1;changed=true}
    }
    return changed
  }
  // A break at the reinforced seam releases the cap, progressively
  // across the wales. No fixed strip remains in front of the toes.
  splitTip(i=42){
    if(this.peel||this.open)return
    this.peel={i,age:0,span:-1}
    this.release()
  }
  advanceTip(dt){
    const tip=this.peel
    if(!tip)return
    tip.age+=dt
    const span=min(N/2,floor(tip.age*41))
    if(span===tip.span)return
    for(let offset=tip.span+1;offset<=span;offset++)for(const dir of [-1,1]){
      const i=(tip.i+dir*offset+N)%N
      const depth=12+Math.round(Math.cos(2*Math.PI*i/N)+.89*sin(i*.41)+.55*sin(i*2.55))
      for(let j=0;j<depth;j++)this.holes[at(i,j)]=1
    }
    tip.span=span
    this.rebuild()
    if(span===N/2){
      this.open=true;this.peel=null
      this.threads=this.threads.filter(t=>t.a>=14*N&&t.b>=14*N)
    }
  }
  damage(id,r=2,run=true){
    const i=id%N,j=floor(id/N)
    if(j<=10&&!this.open){this.splitTip(i);return true}
    let changed=false
    for(let d=-r;d<r;d++){
      const width=Math.round(sqrt(r*r-sq(d+.5)))
      if(this.slit(i,j+d,width)){
        changed=true
        if(abs(d+.5)>r*.48)this.bridge(i,j+d)
      }
    }
    if(!changed)return false
    if(run&&this.runs.length<12){
      const count=Math.round(25/(.8+this.settings.denier/80))
      for(const dir of [-1,1])this.runs.push({i,j:j+(dir>0?r-1:-r),dir,left:dir>0?count:Math.ceil(count*.57),elapsed:0})
    }
    this.rebuild()
    return true
  }
  propagate(dt){
    this.advanceTip(dt)
    let changed=false
    for(const run of this.runs){
      run.elapsed+=dt
      while(run.elapsed>.056&&run.left){
        run.elapsed-=.056;run.left--;run.j+=run.dir
        const {i,j}=run
        if(j<2||j>=H-2){run.left=0;break}
        if(this.slit(i,j,1)){
          changed=true
          this.bridge(i,j)
        }
      }
    }
    this.runs=this.runs.filter(r=>r.left>0)
    if(changed)this.rebuild()
  }
  pick(id){
    const patch=[]
    for(let k=N;k<M-N;k++){
      if(!this.active[k])continue
      const d=this.distance(k*3,id*3,this.rest)
      if(d<1.1)patch.push([3*k,Math.exp(-sq(d/.54))])
    }
    const start=this.p.slice(id*3,id*3+3)
    this.grab={id,start,patch,target:start.slice()}
  }
  release(){this.grab=null}
  breakThread(t){t.snap=.001}
  get threshold(){return (4.4+this.settings.denier*.018)*this.settings.strength/50}
  step(){
    // Fixed-step XPBD. Scale compliance and the elastic return to the fitted shape.
    const {p,old,rest,n,active,grab,ids,lengths,lambda,soft,settings}=this
    const elasticity=settings.stretch*.01
    const compliance=(.24+elasticity*1.42)/(1+settings.denier*.006)
    const spring=.022-.015*elasticity
    for(let i=3*N;i<last;i++){
      const v=p[i]
      p[i]=v+.91*(v-old[i])+(rest[i]-v)*spring;old[i]=v
    }
    lambda.fill(0)
    for(let iter=0;iter<3;iter++){
      for(let k=0;k<this.linkCount;k++){
        const m=iter===1?this.linkCount-1-k:k,a=ids[2*m],b=ids[2*m+1]
        const x=p[a]-p[b],y=p[a+1]-p[b+1],z=p[a+2]-p[b+2]
        const d=sqrt(x*x+y*y+z*z)||1e-7
        const wa=a>=3*N?1:0,wb=b<last&&b>=3*N?1:0
        const alpha=soft[m]*compliance
        const dl=(lengths[m]-d-alpha*lambda[m])/(wa+wb+alpha)
        lambda[m]+=dl
        const t=dl/d
        if(wa){p[a]+=t*x;p[a+1]+=t*y;p[a+2]+=t*z}
        if(wb){p[b]-=t*x;p[b+1]-=t*y;p[b+2]-=t*z}
      }
      if(grab)for(const [a,w] of grab.patch)for(let q=0;q<3;q++){
        const goal=grab.target[q]+rest[a+q]-rest[3*grab.id+q]
        p[a+q]+=(goal-p[a+q])*.65*w
      }
      // Local tangent half-spaces keep the knit on the outside. Limit
      // tangential drift on the concave arch and the ankle joint.
      for(let a=3*N;a<last;a+=3){
        if(!active[a/3])continue
        const x=p[a]-rest[a],y=p[a+1]-rest[a+1],z=p[a+2]-rest[a+2]
        const h=x*n[a]+y*n[a+1]+z*n[a+2]
        const pad=min(.42,max(0,(x*x+y*y+z*z-h*h)*.082))-.022
        if(h<pad){
          p[a]+=(pad-h)*n[a];p[a+1]+=(pad-h)*n[a+1];p[a+2]+=(pad-h)*n[a+2]
        }
      }
    }
    for(const t of this.threads){
      if(t.snap)t.snap=min(1,t.snap+.054)
      else if(grab&&this.distance(3*t.a,3*t.b)>t.len*t.limit)this.breakThread(t)
    }
  }
}
