import {N,H,M,at} from './form.js'
import {cuffRow,bandRows} from './leg.js'
const {sqrt,sin,max,min,abs,floor}=Math
const sq=x=>x*x
const last=3*(M-N)
const noise=k=>.5+.5*sin(k*127.1+sin(13.75*k)*31.74)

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
    this.strain=new Float32Array(3*M)
    this.edges=new Float32Array(M)
    this.boundary=[]
    this.threads=[]
    this.runs=[]
    this.tears=[]
    this.peel=null
    this.open=false
    this.version=0
    this.grab=null
    this.plucked=null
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
  // Average extensions of the live warp and weft at each stitch. A
  // single face's area can change abruptly when the pinched mesh folds.
  deformation(){
    const {strain,ids,soft,lengths,edges}=this
    strain.fill(0)
    for(let k=0;k<this.linkCount;k++){
      if(soft[k]>.07||lengths[k]<.025)continue
      const a=ids[2*k],b=ids[2*k+1]
      // Compare at the same precision as the stored rest lengths.
      const extension=min(3,max(0,Math.fround(this.distance(a,b))/lengths[k]-1))
      strain[a]+=extension;strain[b]+=extension
      strain[a+1]++;strain[b+1]++
    }
    for(let k=0;k<M;k++){
      const a=3*k
      strain[a]=1.95*strain[a]/max(1,strain[a+1])
      strain[a+1]=edges[k]
      strain[a+2]=4*edges[k]*(1-edges[k])
    }
    return strain
  }
  // Released loops contract towards the centre of a narrow run. Average
  // along the cut contour to relax square corners on the coarse lattice.
  relaxEdges(){
    const {holes,rest,base,n,boundary}=this
    rest.set(base)
    this.edges.fill(0)
    const adjacent=new Map()
    for(const [a,b] of boundary){
      for(const id of [a,b]){
        if(!adjacent.has(id))adjacent.set(id,[])
        adjacent.get(id).push(a===id?b:a)
      }
    }
    for(const [k] of adjacent){
      this.edges[k]=1
      const i=k%N,j=floor(k/N)
      for(const id of [at(i-1,j),at(i+1,j),k+N,k-N]){
        if(id>=0&&id<M&&this.active[id])this.edges[id]=max(this.edges[id],.3)
      }
      // Compress the two edges of a ladder towards each other. Wider
      // tears instead curl back onto the intact material.
      const right=holes[k]&&!holes[at(i-1,j)]
      const left=holes[at(i-1,j)]&&!holes[k]
      const dir=right?1:left?-1:0
      const narrow=dir&&!holes[at(i+(right?2:-3),j)]
      const b=at(i+dir,j)
      const single=narrow&&!holes[at(i+(right?1:-2),j)]
      const t=single?.26:narrow?.59+.17*sin(j*.8)+.10*noise(k):-.12-.22*noise(k)
      const roll=(narrow?.024:.062)+(.027+.06*noise(k))*noise(k+4)
      const rim=holes[k-N]&&!holes[k]&&j<17&&(this.peel||this.open)
      for(let q=0;q<3;q++){
        const a=3*k+q
        rest[a]+=t*(base[3*b+q]-base[a])+n[a]*roll
        if(rim)rest[a]+=(.29+.33*noise(k))*(base[a+3*N]-base[a])
      }
    }
    for(let iter=0;iter<4;iter++)for(const [id,list] of adjacent){
      if(list.length!==2)continue
      for(let q=0;q<3;q++){
        const a=3*id+q
        rest[a]+=.47*(.5*(rest[3*list[0]+q]+rest[3*list[1]+q])-rest[a])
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
    if(this.plucked&&!this.threads.includes(this.plucked))this.plucked=null
    if(boundary.length)this.relaxEdges()
    for(let k=0;k<this.linkCount;k++)this.lengths[k]=this.distance(this.ids[2*k],this.ids[2*k+1],this.rest)
    if(this.grab&&!active[this.grab.id])this.release()
    this.version++
  }
  bridge(i,j,delay=0){
    if(j<=1||j>=H-2)return
    let l=i,r=i
    while(i-l<10&&this.holes[at(l-1,j)])l--
    while(r-i<10&&this.holes[at(r,j)])r++
    const a=at(l,j),b=at(r,j)
    if(r-l<1||r-l>10||this.threads.length>=230||this.threads.some(t=>t.a===a&&t.b===b))return
    this.threads.push({a,b,len:this.distance(3*a,3*b,this.rest),limit:1.24+.14*sin(87*a),snap:0,delay})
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
    this.peel={i,age:0}
    this.release()
  }
  advanceTip(dt){
    const tip=this.peel
    if(!tip)return
    tip.age+=dt
    // Unzip the seam first. Each released column then retracts towards
    // the ball over several frames instead of disappearing in a wedge.
    let changed=false,done=true
    for(let i=0;i<N;i++){
      const offset=min(abs(tip.i-i),N-abs(tip.i-i))
      const depth=12+Math.round(Math.cos(2*Math.PI*i/N)+.89*sin(i*.41)+.55*sin(i*2.55))
      const t=min(1,max(0,(tip.age-offset*.016)/(.245+.064*noise(i))))
      if(t<1)done=false
      const rows=Math.ceil(depth*t*(2-t))
      for(let j=0;j<rows;j++){
        const k=at(i,j)
        if(!this.holes[k]){this.holes[k]=1;changed=true}
      }
    }
    if(changed)this.rebuild()
    if(done){
      this.open=true;this.peel=null
      this.threads=this.threads.filter(t=>t.a>=14*N&&t.b>=14*N)
    }
  }
  // Project the pull onto the local courses and wales. A sideways
  // load opens a long slit, a lengthwise one breaks more columns.
  rupture(id,pull){
    this.release()
    const i=id%N,j=floor(id/N)
    if(j<=10&&!this.open){this.splitTip(i);return}
    if(j<1||j>=H-1)return
    const project=(a,b)=>{
      let dot=0
      for(let k=0;k<3;k++)dot+=pull[k]*(this.base[3*b+k]-this.base[3*a+k])
      return dot/max(.001,this.distance(3*a,3*b,this.base))
    }
    const across=project(at(i-1,j),at(i+1,j)),along=project(id-N,id+N)
    const q=across*across+along*along+.01
    const bias=along*along/q
    const skew=-1.18*across*along/q
    const reach=4+Math.round(3*(1-bias))
    const width=1.72+2.45*bias
    const rows=[]
    for(let d=-reach;d<reach;d++){
      const y=j+d
      if(y<1||y>=H-2)continue
      const h=(d+.5)/reach
      const x=i+Math.round((d+.5)*skew+.44*sin(y*.81))
      const r=max(1,Math.round(width*(1-h*h)+.55*noise(id+d)))
      rows.push({x,y,r,time:.034*abs(d+.5)+.012*noise(id-d)})
    }
    if(!rows.length)return
    this.tears.push({rows,age:0})
    this.ladders(rows[0],rows[rows.length-1],.034*reach)
    // Open the first loops immediately, even for a quick flick.
    if(this.slit(i,j,1))this.rebuild()
  }
  ladders(bottom,top,delay=0){
    if(this.runs.length>=12)return
    const count=Math.round(24/(.8+this.settings.denier/80))
    for(const dir of [-1,1]){
      const {x:i,y:j}=dir>0?top:bottom
      const left=dir>0?count:Math.ceil(count*.57)
      this.runs.push({i,j,dir,left,total:left,elapsed:-delay})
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
    if(run)this.ladders({x:i,y:j-r},{x:i,y:j+r-1})
    this.rebuild()
    return true
  }
  propagate(dt){
    this.advanceTip(dt)
    let changed=false
    for(const tear of this.tears){
      tear.age+=dt
      for(const row of tear.rows){
        if(row.done||tear.age<row.time)continue
        const width=min(row.r,1+floor((tear.age-row.time)/.032))
        if(this.slit(row.x,row.y,width)){
          changed=true
          if(width===row.r){
            const seed=noise(at(row.x,row.y))
            this.bridge(row.x,row.y,width>1&&seed>.40?.032+seed*.158:0)
          }
        }
        row.done=width===row.r
      }
    }
    this.tears=this.tears.filter(t=>t.rows.some(r=>!r.done))
    for(const run of this.runs){
      run.elapsed+=dt
      while(run.left){
        const interval=.023+.038*noise(run.j+run.i)+.032*(1-run.left/run.total)
        if(run.elapsed<interval)break
        run.elapsed-=interval;run.left--;run.j+=run.dir
        const {i,j}=run
        if(j<9||j>=H-2||this.open&&j<=13||run.dir>0&&j===cuffRow-bandRows){run.left=0;break}
        // A ladder narrows to a single dropped wale near its end.
        const tail=run.left<run.total*.24
        const k=at(i,j)
        const opened=tail?!this.holes[k]:this.slit(i,j,1)
        if(opened){
          if(tail)this.holes[k]=1
          changed=true
          this.bridge(i,j,noise(k)>.89?.09:0)
        }
      }
    }
    this.runs=this.runs.filter(r=>r.left>0)
    if(changed)this.rebuild()
  }
  pick(id){
    const patch=[]
    const radius=.91+.0024*this.settings.denier
    const grip=.34+.22*(1-this.settings.stretch*.01)
    for(let k=N;k<M-N;k++){
      if(!this.active[k])continue
      const d=this.distance(k*3,id*3,this.rest)
      if(d<radius)patch.push([3*k,Math.exp(-sq(d/grip))])
    }
    const start=this.p.slice(id*3,id*3+3)
    this.grab={id,start,patch,target:start.slice()}
  }
  release(){
    this.grab=null
    this.plucked=null
  }
  // Compare the two lengths either side of the finger to the yarn's
  // unloaded length. Picking near a lip loads the shorter end first.
  pluck(t,f,offset){
    if(t.snap||!this.threads.includes(t))return false
    let left=0,right=0
    for(let k=0;k<3;k++){
      const span=this.p[3*t.b+k]-this.p[3*t.a+k]
      left+=sq(span*f+offset[k])
      right+=sq(span*(1-f)-offset[k])
    }
    this.plucked=t
    t.offset=offset;t.grip=f;t.swing=0
    const stretch=(sqrt(left)+sqrt(right))/max(.01,t.len)
    const limit=1+(t.limit-1)*this.settings.strength/50
    if(stretch>limit){
      // A fast swipe can overshoot the breaking point by many centimetres.
      t.offset=offset.map(x=>x*limit/stretch)
      this.breakThread(t)
    }
    return !t.snap
  }
  breakThread(t){
    if(this.plucked===t)this.plucked=null
    if(!t.snap)t.snap=.001
  }
  get resistance(){
    const k=this.grab?.id
    if(k===undefined)return this.threshold
    const reinforcement=k>=(cuffRow-bandRows)*N?1.36:k<10*N?1.08:1
    return this.threshold*(1-.44*this.edges[k])*reinforcement
  }
  get threshold(){return (4.4+this.settings.denier*.018)*this.settings.strength/50}
  step(){
    // Fixed-step XPBD. Scale compliance and the elastic return to the fitted shape.
    const {p,old,rest,n,active,grab,plucked,ids,lengths,lambda,soft,settings}=this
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
      if(plucked)for(let q=0;q<3;q++){
        const {a,b,grip,offset}=plucked
        p[3*a+q]+=.026*offset[q]*(1-grip)
        p[3*b+q]+=.026*offset[q]*grip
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
      if(t.offset&&t!==plucked){
        t.swing+=1/120
        if(t.swing>.31)t.offset=null
      }
      if(t.snap)t.snap=min(1,t.snap+.047)
      else if(t.delay>0){
        t.delay-=1/120
        if(t.delay<=0)this.breakThread(t)
      }
      else if(grab&&this.distance(3*t.a,3*t.b)>t.len*t.limit)this.breakThread(t)
    }
  }
}
