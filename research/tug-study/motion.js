import * as T from 'three'
const {abs,max,min}=Math
const vector=()=>new T.Vector3()
const axisX=new T.Vector3(1,0,0),axisY=new T.Vector3(0,1,0),axisZ=new T.Vector3(0,0,1)
const q=new T.Quaternion(),parent=new T.Quaternion()

// Rotate around character-space axes, independent of the GLB's local bone conventions.
function turn(bone,axis,radians){
  bone.parent.getWorldQuaternion(parent)
  q.setFromAxisAngle(axis,radians)
  q.premultiply(parent.clone().invert()).multiply(parent)
  bone.quaternion.premultiply(q)
}

export class Puppet{
  constructor(scene,clip){
    this.mixer=new T.AnimationMixer(scene)
    this.mixer.clipAction(clip).play()
    this.bones={}
    scene.traverse(o=>{if(o.isBone)this.bones[o.name]=o})
    this.base=Object.values(this.bones).map(b=>[b,b.quaternion.clone()])
    this.pull=vector();this.speed=vector();this.aim=vector()
    this.sleeve=0;this.side=0
  }
  grab(node){
    this.side=T.MathUtils.clamp(node.rest.x/.14,-1,1)
    this.sleeve=T.MathUtils.smoothstep(abs(node.rest.x),.17,.34)
  }
  reset(){
    this.pull.set(0,0,0);this.speed.set(0,0,0);this.aim.set(0,0,0)
  }
  step(dt){
    const n=max(1,Math.ceil(dt*120)),h=dt/n
    for(let i=0;i<n;i++){
      this.speed.addScaledVector(this.aim,h*142).addScaledVector(this.pull,-h*142).multiplyScalar(Math.exp(-h*16))
      this.pull.addScaledVector(this.speed,h)
    }
    const b=this.bones
    for(const [bone,rot] of this.base)bone.quaternion.copy(rot)
    this.mixer.update(dt)
    for(const [bone,rot] of this.base)rot.copy(bone.quaternion)
    const {x,y,z}=this.pull,amount=min(1,this.pull.length()/.36)
    const lean=x*(.82-.40*this.sleeve),bend=z*.7-y*.24
    for(const [joint,k] of [[b.spine,.45],[b.spine1,.34],[b.chest,.21]]){
      turn(joint,axisZ,-lean*k)
      turn(joint,axisX,bend*k)
      turn(joint,axisY,(x*.48-this.side*z*.92)*k)
    }
    for(const s of [-1,1]){
      const suffix=s>0?'L':'R'
      const same=max(0,s*this.side),gain=this.sleeve*same
      const lift=gain*max(-.13,s*x*1.10+y*.84+z*.28)
      turn(b['shoulder_'+suffix],axisZ,s*(lift*.14+amount*.04))
      turn(b['upperarm_'+suffix],axisZ,s*(.13+lift+amount*(.04+same*(1-this.sleeve)*.32)))
      turn(b['upperarm_'+suffix],axisX,-gain*(z*.52+y*.12))
      turn(b['forearm_'+suffix],axisX,-gain*max(-.16,y*.54+z*.35))
      turn(b['hand_'+suffix],axisZ,-s*(.12+amount*.21))
    }
    turn(b.neck,axisZ,lean*.52)
    turn(b.neck,axisY,amount*this.side*.34+x*.37)
    turn(b.head,axisX,amount*.32-bend*.52)
    turn(b.head,axisY,amount*this.side*.14)
  }
}
