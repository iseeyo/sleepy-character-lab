import {ToeMotion,rig} from '../hosiery-study/toes.js'
import {Foot} from '../hosiery-study/foot.js'

// Each entry runs from the little toe to the hallux. Joint rotations,
// web blending and plantar contact are still evaluated by the shared rig.
const curl=[.62,.71,.74,.68,.47]
const reach=[.245,.31,.38,.444,.525]
const trail=[.34,.242,.153,.071,0]
export const cycle=5.4
function ease(t){
  t=Math.max(0,Math.min(1,t))
  return t*t*t*(10+t*(6*t-15))
}
function arc(t,start,peak,end){
  return t<peak?ease((t-start)/(peak-start)):ease((end-t)/(end-peak))
}

export function toeCycle(t,tension,strength,values){
  const liftScale=strength*(1-.265*tension)
  const gripScale=strength*(1-.236*tension)
  for(let i=0;i<5;i++){
    const lag=trail[i]
    // Small toes close first. The big toe takes the weight, leads the
    // extension and settles after the smaller pads have touched down.
    const grip=arc(t+.71*lag,.38,1.26,2.04)
    const lengthen=arc(t-lag,1.72,2.54,3.65-.95*lag)
    const press=arc(t-.48*lag,3.39,3.99,4.66)
    const release=arc(t+.53*lag,4.39,4.89,5.38)
    const counter=arc(t,.04,.38,.76)*(i===4?.17:.023)
    values[i]=reach[i]*liftScale*(lengthen+.248*release+counter)
            -curl[i]*gripScale*(grip+(.29+.53*lag)*press)
  }
  const fan=arc(t,1.81,2.73,3.63)+.155*arc(t,4.4,4.78,5.36)
  return fan*strength*(.85-.64*tension)
}

export class CelMotion extends ToeMotion{
  strength=.90
  speed=1
  paused=false
  tension=1
  distal=[0,0,0,0,0]
  start(open){
    this.time=0
    this.paused=false
    this.tension=open?0:1
  }
  seek(fraction,open){
    this.wave=true
    this.paused=true
    this.tension=open?0:1
    this.time=fraction*cycle
    this.sample()
  }
  sample(){
    this.spread=toeCycle(this.time,this.tension,this.strength,this.values)
    toeCycle(this.time-.092,this.tension,this.strength,this.distal)
  }
  step(dt,open){
    if(!this.wave||this.hold){
      this.tension=open?0:1
      return super.step(dt,open)
    }
    if(this.paused)return false
    this.time=(this.time+dt*this.speed)%cycle
    this.tension+=((open?0:1)-this.tension)*(1-Math.exp(-dt*12))
    this.sample()
    return true
  }
}

// Keep the shared joint locations and the plantar contact model. During a
// grip the proximal joint rises first. The distal joint folds a little later
// and stays folded into the release. Recompute the arc integrals after the
// rotations change, so the skin and the fabric use exactly the same rig.
export class CelFoot extends Foot{
  reset(cloth){
    super.reset(cloth)
    this.motion=new CelMotion()
  }
  pose(repeat=false){
    const {motion:m,standing}=this
    this.place()
    const lift=m.lift+(1-m.lift)*this.pulse
    const bones=this.bones=rig(m.values,m.spread,standing,lift)
    if(m.wave&&m.distal){
      for(let t=0;t<5;t++){
        const big=t===4
        const curl=Math.max(0,-m.values[t])
        const folded=Math.max(0,-m.distal[t])
        const lag=Math.max(0,m.values[t])-Math.max(0,m.distal[t])
        const joints=bones[t],base=joints.at(-1)
        base.a+=curl*(big?.136:.079)
        joints[0].a+=big?(.18*curl-.42*folded-.12*lag):(.053*curl-.184*folded-.083*lag)
        if(!big)joints[1].a-=.139*curl
        for(const joint of joints){
          joint.dx=Math.cos(joint.a)-1
          joint.dy=Math.sin(joint.a)
        }
      }
    }
    this.front.mesh.material.uniforms.standing.value=standing
    this.front.pose(bones,!this.bare,repeat)
    this.changed=true
  }
}
