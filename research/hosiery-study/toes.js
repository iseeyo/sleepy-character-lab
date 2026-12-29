import * as T from 'three'
import {N} from './form.js'
import {cuffHeight} from './leg.js'
import {pointFoot,bendAnkle,ankleAngle,smooth,bell,digits,hinges,toeRise,instepGain} from './sculpt.js'
const {sin,cos,abs,max,exp}=Math
const fan=[-.19,-.09,-.025,.035,.213]
const mix=(a,b,t)=>a+(b-a)*t
export {digits}

// The solver rests at ~27°. When pointing the foot, leave the shin in
// that frame and share the change in angle between ankle and midfoot.
export const maxPoint=42*Math.PI/180
function pointFrame(angle){
  if(angle===ankleAngle)return null
  const arch=.26*(angle-ankleAngle)*smooth(angle/ankleAngle)
  const ankle=angle-arch,delta=ankle-ankleAngle
  const active=(angle*angle-ankleAngle*ankleAngle)/(maxPoint*maxPoint-ankleAngle*ankleAngle)
  // The distal pads extend very slightly relative to the ball in a
  // deep point. Use the same rotation across all five roots.
  const tip=.105*max(0,active)**2
  const frame={ankle,arch,tip,active,c:cos(delta),s:sin(delta)}
  // More than half the vertices lie in the rigid toe region. Compose
  // the rotations once per pose, using the end of the roll as origin.
  const origin=[16,1.52,0]
  curvePoint(origin,0,frame)
  const pitch=delta+arch-tip
  return {...frame,origin,tc:cos(pitch),ts:sin(pitch)}
}

// Sweep a changing tangent along the longitudinal arch. Past the ball
// the entire toe fan moves rigidly, including curled joints and nails.
const archStart=4.8,archRun=8.2
export function pointSegment(points,k,frame){
  if(!frame)return
  if(points[k]<16)return curvePoint(points,k,frame)
  const x=points[k]-16,y=points[k+1]-1.52
  points[k]=frame.origin[0]+frame.tc*x+frame.ts*y
  points[k+1]=frame.origin[1]+frame.tc*y-frame.ts*x
}
function curvePoint(points,k,frame){
  let x=points[k],y=points[k+1],z=points[k+2]
  if(y>=12){
    bendAnkle(x,y,ankleAngle,points,k)
    return
  }
  const {ankle,arch,tip,active,c,s}=frame
  if(x<4.8){
    // The cord narrows above its broad insertion. Keep the unloaded pad
    // round even when the posterior side of the ankle is compressed.
    const back=active*smooth((1.5-x)/3.8)
    const tendon=back*smooth((y-3)/3)*smooth((12-y)/4)
    const heel=back*bell((y-2.52)/1.84)*smooth((6-y)/2.6)
    const insertion=back*bell((y-7.9)/1.78)*smooth((12-y)/2.6)
    x-=.05*tendon*bell(z/.88)+.068*heel+.137*insertion
    y-=.065*heel*bell((y-1.15)/1.62)
    points[k+2]=z*(1-.042*tendon+.015*heel)
  }
  if(x>2&&x<15.7){
    // Lengthen the front of the ankle over the instep and lift the
    // medial edge slightly as the arch engages.
    const mid=active*smooth((x-2)/4)*smooth((13-x)/4)
    const dorsal=smooth((y-2)/1.9)*smooth((12-y)/3.4)
    const roll=active*bell((x-12.54)/2.09)*smooth((15.7-x)/1.6)
    y+=mid*.14*bell((y-1)/1.45)*smooth((z+2.4)/4.6)
      +dorsal*(.162*roll-.099*mid*bell((x-7.64)/2.54))
    points[k+2]-=.065*mid*smooth((z-.2)/2.3)*smooth((4.5-y)/3.4)
  }
  if(x>archStart){
    const u=(x-archStart)/archRun,a=arch*smooth(u)
    let run=u<1?archRun*u*u*u*(1-.5*u):x-archStart-.5*archRun
    const v=(x-13)/3
    if(tip&&v>0){
      const turn=tip*smooth(v)
      const reach=v<1?3*v*v*v*(1-.5*v):x-14.5
      const h=y-1.52
      const shift=reach*(cos(turn)-1)-h*sin(turn)
      y+=h*(cos(turn)-1)+reach*sin(turn)
      x+=shift
      run+=shift
    }
    const h=y-2
    x+=run*(cos(a)-1)+h*sin(a)
    y+=h*(cos(a)-1)-run*sin(a)
  }
  bendAnkle(x,y,ankle,points,k)
  // Inverse rotation about the centre of the ankle (0, 8).
  const dx=points[k],dy=points[k+1]-8
  points[k]=c*dx+s*dy
  points[k+1]=8+c*dy-s*dx
}

// Ground plane at y=0. Let the heel, ball and pads carry the load.
// Only the soft underside compresses. The nail beds move as a unit.
export function supportHeight(x,y,z){
  if(y>7)return y
  const outer=smooth((-z-1.85)/1.5)
  const toe=smooth((x-instepGain-14.9)/2.35)
  const drop=.34+.19*smooth((x-5)/8)+toe*(.07+.39*outer)
  const lateral=.23*bell((x-7.7)/4.5)*smooth((.2-z)/2.63)
  // The lower outer rays settle farther. Keep a constant offset across
  // each plate, even when the distal joint rotates up into extension.
  const settle=.145+smooth((x-instepGain-12.6)/4.2)*(.173+
    .12*smooth((-z-1.32)/.43)+.21*smooth((-z-2.57)/.38))
  const heel=1-smooth((x-.4)/3.9)
  const midLat=bell((x-7.7)/4.2)*smooth((-.6-z)/2.2)
  const plantar=1-smooth((y-.58+.24*heel)/(.68+1.10*heel+.42*midLat))
  const h=y-(drop+lateral-settle)*plantar-settle*(1-smooth((y-4.3)/2.7))
  // A rounded minimum avoids a crease at the edge of the footprint.
  return h>.21?h:h<-.21?0:(h+.21)**2/.84
}

// Roll the loaded foot around the ball, leaving the distal pads planted.
// Counter-rotate above the ankle so the shin stays upright.
export function liftHeel(points,k,lift){
  const x=points[k],y=points[k+1]
  const pivot=14.62+instepGain,limit=16.65+instepGain
  if(!lift||x>=limit)return
  const a=.29*lift*smooth((limit-x)/4.8)
  bendAnkle(x,y,a,points,k)
  const u=points[k]-pivot,v=points[k+1]
  points[k]=pivot+u*cos(a)+v*sin(a)
  const h=v*cos(a)-u*sin(a)
  points[k+1]=h>.08?h:h<-.08?0:(h+.08)**2/.32
}

function plant(points,lift,clearance=0){
  for(let k=0;k<points.length;k+=3){
    const x=points[k],rest=points[k+1]
    const y=supportHeight(x,rest,points[k+2])
    points[k+1]=y+clearance*(1-smooth(y/.46))
    // Release the flattened contact patch as the heel leaves the floor.
    if(lift&&x<4&&rest<1.4){
      points[k+1]+=lift*(rest-.34-y)*(1-smooth(x/4))*(1-smooth((rest-.42)/.98))
    }
    // Subtle incompressible soft-tissue spread around the planted heel fat pad,
    // relaxing smoothly as the heel lifts off the floor.
    if(lift<1&&x<2.8&&y<1.55){
      const load=1-lift
      const z=points[k+2]
      const rim=load*smooth((2.6-x)/2.4)*bell((y-.52)/.46)*smooth((1.5-y)/.55)
      const spread=.036*rim
      const az=abs(z)
      if(az>.6)points[k+2]+=Math.sign(z)*spread*smooth((az-.6)/1.6)
      if(x<-.4)points[k]-=.65*spread*smooth((-x-.4)/2.2)
    }
    liftHeel(points,k,lift)
    // Let the knee advance slightly while the raised heel settles
    // under the hip. Keep the thigh fixed inside the skirt.
    if(lift&&y>20){
      const weight=smooth((y-20)/(cuffHeight-20))
      points[k]+=lift*4.7*bell((y-46)/13)
      points[k+1]+=(y-points[k+1])*weight
    }
    // Leave space between the upper ends of the mirrored shins. Apply
    // the same gradual lean to the skin and the knitted sleeve.
    if(y>17)points[k+2]-=.82*smooth((y-17)/42)
  }
}

// Local frame of a slice of one digit. Positive bend lifts the toe.
// Each distal hinge is evaluated before its parent, preserving segment length.
function joint(t,angle,standing){
  const [root,end]=digits[t],length=end-root,big=t===4
  const flex=max(0,-angle),lift=max(0,angle)
  // The middle two toes can spread flexion over more of the shaft.
  // End the blend before the nail bed so the entire plate stays rigid.
  const middle=t===2||t===3
  const pivots=big?[[hinges[t],-.45*flex-.11*lift,.27]]:[
    [.531,-.215*flex,middle?.32:.27],
    [hinges[t],-.538*flex-.12*lift,middle?.46:.27]
  ]
  // With a supported pad, curling lifts the proximal joint instead
  // of rotating the whole toe down through the floor.
  const base=standing&&flex ? flex*(big?.232:.387) : angle*.68
  pivots.push([-.045,base,.59])
  return pivots.map(([f,a,span])=>({
    x:root+length*f,y:digits[t][4]+toeRise(t,f),a,span:length*span,
    arc:middle&&f>0,dx:cos(a)-1,dy:sin(a)
  }))
}

export function posePoint(x,y,z,bones,t,out,offset){
  if(t>=0){
    const [root,end]=digits[t]
    const f=(x-root)/(end-root)
    const start=x
    for(const b of bones[t]){
      const u=.5+(start-b.x)/b.span
      const a=b.a*smooth(u)
      if(!a)continue
      // Integrate the changing tangent through the joint. Its endpoints
      // meet the rigid segments in both position and slope.
      const curving=b.arc&&u<1
      const dx=x-(curving?start:b.x),dy=y-b.y
      const c=cos(a)-1,s=sin(a)
      x+=dx*c-dy*s;y+=dx*s+dy*c
      if(curving){
        const run=b.span*u*u*u*(1-.5*u)
        x+=run*b.dx;y+=run*b.dy
      }
    }
    // Stop blending at the distal joint so the nail moves as a rigid plate.
    z+=bones.spread*fan[t]*smooth(f/.56)
  }
  out[offset]=x;out[offset+1]=y;out[offset+2]=z
}
export function rig(angles,spread=0,standing=false,lift=0,point=ankleAngle){
  const bones=digits.map((_,i)=>joint(i,angles[i],standing))
  bones.angles=angles
  bones.spread=spread
  bones.standing=standing
  bones.lift=standing?lift:0
  bones.point=standing?null:pointFrame(point)
  return bones
}

// One continuous mesh. Nail coordinates follow the distal pads. Web
// vertices interpolate between their adjacent toes.
export function forefoot(surface,material){
  const {verts,faces}=surface.cage
  const flat=new Float32Array(3*verts.length),meta=new Float32Array(4*verts.length)
  const upright=new Float32Array(flat.length)
  const owner=new Int8Array(verts.length).fill(-1)
  const contact=new Float32Array(verts.length)
  const zone=new Float32Array(verts.length*2)
  const moving=[],blended=[],tendons=[]
  // Dorsal extensor tendon slip paths (little toe to hallux) for dynamic
  // tendon tightening when individual toes dorsiflex (extend upward).
  const slipPaths=[
    [-.64,-3.18,13.85,.045],
    [-.36,-2.06,14.78,.058],
    [-.10,-.82,15.60,.072],
    [.22,.56,16.10,.082],
    [.86,2.38,15.85,.095]
  ]
  verts.forEach((v,i)=>{
    const [x,y,z]=v
    flat.set(pointFoot(x,y,z),3*i)
    upright.set([x,y,z],3*i)
    if(x>5.8&&x<17.4&&y>1.9&&y<6.8&&v[10]===0){
      const ux=x-instepGain*smooth((x-3.75)/10.85)
      const dorsal=smooth((y-2.0)/1.1)*smooth((ux-5.4)/2.2)
      if(dorsal>.01){
        let bestT=-1,bestW=0
        for(let t=0;t<5;t++){
          const [za,zb,hx,amp]=slipPaths[t]
          const u=Math.min(1,max(0,(ux-4.8)/(hx-4.8)))
          const zLine=za+(zb-za)*u
          const w=dorsal*amp*smooth((hx+.9-ux)/1.9)*bell((z-zLine)/(t===4?.42:.32))
          if(w>bestW){bestW=w;bestT=t}
        }
        if(bestW>.004)tendons.push([3*i+1,bestT,bestW])
      }
    }
    const weights=v.slice(3,8),w=max(...weights)
    const digit=w>0?weights.indexOf(w):-1
    meta[4*i]=-1
    if(digit<0)return
    const [root,end,center,r]=digits[digit]
    const f=(x-root)/(end-root)
    const side=(z-center)/r
    const fold=f-hinges[digit]-.039*side*side+.017*side
    zone[2*i]=digit
    zone[2*i+1]=side
    if(f>-.066)owner[i]=digit
    meta.set([f,fold,v[8],v[9]],4*i)
    contact[i]=v[10]
    if(x<12.73)return
    if(w>.99999&&owner[i]>=0)moving.push(i)
    else blended.push({i,weights})
  })
  const g=new T.BufferGeometry(),p=new T.BufferAttribute(flat.slice(),3)
  g.setAttribute('position',p)
  g.setAttribute('zone',new T.BufferAttribute(zone,2))
  g.setAttribute('digit',new T.BufferAttribute(meta,4))
  g.setAttribute('nailMask',new T.BufferAttribute(contact,1))
  g.setAttribute('bind',new T.BufferAttribute(flat,3))
  g.setIndex(faces.flatMap(([a,b,c,d])=>d===undefined?[a,b,c]:[a,b,c,a,c,d]))
  const mesh=new T.Mesh(g,material)
  mesh.frustumCulled=false
  const tmp=new Float32Array(3)
  function solve(bones,covered,lift){
    // The top of the forefoot reaches into the ankle bend. Keep the web
    // vertices in the same rest frame as the adjoining instep.
    const source=bones.standing||bones.point?upright:flat
    p.array.set(source)
    for(const i of moving){
      const k=i*3
      posePoint(source[k],source[k+1],source[k+2],bones,owner[i],p.array,k)
    }
    for(const {i,weights} of blended){
      const k=3*i,x=source[k],y=source[k+1],z=source[k+2]
      let X=x,Y=y,Z=z
      for(let t=0;t<5;t++)if(weights[t]){
        posePoint(x,y,z,bones,t,tmp,0)
        X+=weights[t]*(tmp[0]-x);Y+=weights[t]*(tmp[1]-y);Z+=weights[t]*(tmp[2]-z)
      }
      p.setXYZ(i,X,Y,Z)
    }
    // Dynamic dorsal extensor tendon relief as individual toes dorsiflex.
    if(!covered&&bones.angles){
      const a=bones.angles
      if(a[0]>0||a[1]>0||a[2]>0||a[3]>0||a[4]>0){
        for(const [k,t,w] of tendons){
          const ext=max(0,a[t])
          if(ext>0)p.array[k]+=w*Math.min(1,ext/.65)
        }
      }
    }
    // Reserve a quarter millimetre for the knit under the contact patch.
    if(bones.standing)plant(p.array,lift,covered?.026:0)
    else if(bones.point)for(let k=0;k<p.array.length;k+=3)pointSegment(p.array,k,bones.point)
    p.needsUpdate=true
    g.computeVertexNormals();g.boundingSphere=null
  }
  // In a repeated heel raise the ankle angle is the only changing
  // parameter. Interpolate three rig samples, including their normals.
  // Any change of stance, toe pose or stocking discards the samples.
  let cycle=null
  function pose(bones,covered=false,repeat=false){
    if(!repeat){
      cycle=null
      solve(bones,covered,bones.lift)
      return
    }
    if(!cycle)cycle=[0,.5,1].map(lift=>{
      solve(bones,covered,lift)
      return [p.array.slice(),g.attributes.normal.array.slice()]
    })
    const t=bones.lift,a=(1-t)*(1-2*t),b=4*t*(1-t),c=t*(2*t-1)
    for(const [i,attribute] of [p,g.attributes.normal].entries()){
      const x=cycle[0][i],y=cycle[1][i],z=cycle[2][i],out=attribute.array
      for(let j=0;j<out.length;j++)out[j]=a*x[j]+b*y[j]+c*z[j]
      attribute.needsUpdate=true
    }
    g.boundingSphere=null
  }
  return {mesh,pose,owner,flat}
}

// Rotate a drag back into the knit solver's frame. Use the inverse for
// cloth displacement so the knit's stretch survives changes of pose.
export function pullAngle(x,y,bones){
  const u=smooth((y-4)/8)
  if(bones.standing)return ankleAngle*u
  if(!bones.point)return 0
  const {ankle,arch,tip}=bones.point
  return (ankle-ankleAngle)*(1-u)+arch*smooth((x-archStart)/archRun)-tip*smooth((x-13)/3)
}

// Interpolate joint rotations across adjacent toes for the continuous knit.
// Motion is smaller while covered, since the toe box limits spread.
export function followToes(array,bones,surface){
  // Preserve pulls, wrinkles and cuts in the simulation frame.
  if(bones.standing){
    const {upright,rest}=surface
    for(let k=0;k<array.length;k+=3){
      const x=array[k]-rest[k],y=array[k+1]-rest[k+1]
      const a=pullAngle(upright[k],upright[k+1],bones),c=cos(a),s=sin(a)
      array[k]=upright[k]+c*x+s*y
      array[k+1]=upright[k+1]+c*y-s*x
      array[k+2]+=upright[k+2]-rest[k+2]
    }
  }
  const temp=new Float32Array(6)
  for(let k=0;k<3*N*19;k+=3){
    const x=array[k],y=array[k+1],z=array[k+2]
    if(x<12.6)continue
    let b=1
    while(b<4&&z>digits[b][2])b++
    const a=b-1
    const t=smooth((z-digits[a][2])/(digits[b][2]-digits[a][2]))
    posePoint(x,y,z,bones,a,temp,0);posePoint(x,y,z,bones,b,temp,3)
    for(let i=0;i<3;i++)array[k+i]=mix(temp[i],temp[3+i],t)
    // Where two toes bend in opposite directions the knit bridges
    // whichever pad is closer to the outer surface. A simple average
    // can cut across the edge of that pad, especially at the toe seam.
    if(surface&&!bones.standing&&x>16){
      const nx=surface.normals[k],ny=surface.normals[k+1]
      const dy=temp[4]-temp[1]
      const d=(temp[3]-temp[0])*nx+dy*ny
      const w=d>0?t:1-t
      const bridge=Math.min(.57,abs(d))*(1-w)*smooth(w/.31)
      // At the rounded seam a vertical shear also needs forward
      // clearance. Taper it to zero over the centre of either pad.
      const seam=.42*Math.min(1,dy*dy)*max(0,nx)*4*t*(1-t)
      const extra=(bridge+seam)*smooth((x-16)/2.3)
      array[k]+=nx*extra
      array[k+1]+=ny*extra
    }
  }
  if(bones.standing)plant(array,bones.lift)
  else if(bones.point){
    const {upright,rest}=surface
    for(let k=0;k<array.length;k+=3){
      if(upright[k+1]>=12)continue
      const dx=array[k]-rest[k],dy=array[k+1]-rest[k+1]
      const a=pullAngle(upright[k],upright[k+1],bones),c=cos(a),s=sin(a)
      array[k]=upright[k];array[k+1]=upright[k+1]
      const dz=array[k+2]-rest[k+2]
      array[k+2]=upright[k+2]
      pointSegment(array,k,bones.point)
      array[k]+=c*dx+s*dy
      array[k+1]+=c*dy-s*dx
      array[k+2]+=dz
    }
  }
}

export class ToeMotion{
  constructor(){
    this.values=[0,0,0,0,0]
    this.rest=[0,0,0,0,0]
    this.splay=0
    this.lift=0
    this.point=ankleAngle
    this.pointing=false
    this.phase=0
    this.wave=false
    this.hold=null
    this.spread=0
    this.time=0
  }
  cyclePoint(on){
    this.pointing=on
    if(on)this.phase=Math.acos(1-2*this.point/maxPoint)
  }
  step(dt,open,standing=false){
    if(this.wave)this.time+=dt
    const strength=open?1:.24
    const ease=1-exp(-dt*15)
    let dirty=false
    if(this.pointing&&!standing){
      this.phase+=Math.min(dt,.08)*2*Math.PI/5.6
      this.point=maxPoint*(1-cos(this.phase))*.5
      dirty=true
    }
    const time=(this.time+.15*sin(.78*this.time))%5.8
    for(let t=0;t<5;t++){
      // Relax, curl, release, then a smaller second flex. The smaller toes
      // lead the curl. The hallux leads extension and trails during flexion.
      const curl=bell((time-1.04-.065*t)/.435)
      const lift=bell((time-2.32+.056*t)/.49)
      const recoil=bell((time-3.52-.035*t)/.31)
      const breathe=.029*sin(2.53*this.time+t*.37)
      const flex=(.483-.054*t)*curl+(.13+.035*sin(t))*recoil
      let value=strength*(this.wave?breathe+(.098+.043*t)*lift-flex:this.rest[t])
      if(this.hold?.toe===t)value=this.hold.angle*strength
      const delta=(value-this.values[t])*ease
      dirty ||= abs(delta)>.00001
      this.values[t]+=delta
    }
    const s=!open?0:this.wave?.055+.61*bell((time-2.23)/.58):this.splay
    dirty ||= abs(s-this.spread)>.0001
    this.spread+=(s-this.spread)*ease
    return dirty||this.wave
  }
}
