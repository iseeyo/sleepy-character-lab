import {form,N,H} from '../hosiery-study/form.js'
import {hemHeight} from '../hosiery-study/leg.js'
import {smooth} from '../hosiery-study/sculpt.js'
import {fair,ease,foldNormals,refinedKnit} from './contour.js'

export const hemRise=5
export function celForm(){
  const surface=form()
  // Keep the open boundary inside the lining even at maximum skirt lift.
  // Only extend the hidden rings above the new hem.
  for(const v of surface.cage.verts){
    if(v[1]>hemHeight+hemRise)v[1]+=hemRise*smooth((v[1]-hemHeight-hemRise)/4)
  }
  return surface
}

// Heel-to-tip span of the previous flat, fully styled stocking, in cm.
export const lengthReduction=25.56*.07
export const soleShift=run=>lengthReduction*smooth((run-.4)/19.6)

// Compact cubic falloff, with zero first and second derivatives at the rim.
function dome(t){
  const u=Math.max(0,1-t*t)
  return u*u*u
}

// Work in the posed foot's local centimetres. The *same* continuous map acts
// on the skin, cloth, loose ends and shadow landmarks, including between toes.
// Evaluate it on the source buffers every time, never on the last drawing.
export function reshape(x,y,z,lift,amount,out,k){
  if(y>=40||!amount){
    out[k]=x;out[k+1]=y;out[k+2]=z
    return
  }
  // Track the shin as the ankle rises and moves over the ball.
  const h=y-4.1*lift
  const axis=.4+lift*(2.8+.7*smooth((h-19)/13))
  const reach=x-axis
  const ankle=(1-smooth((h-11)/13))*(1-smooth((reach-3)/6))
  const heel=smooth((h-.8)/8)
  const calf=smooth((h-9)/10)*(1-smooth((y-23)/17))
  const low=1-smooth((y-14)/9)
  const instep=smooth((x-2)/6)*(1-smooth((x-8)/7))*low
  const toes=smooth((x-13.8)/7.4)
  const outer=smooth((1-z)/5)
  // Leave the first and fifth metatarsals broad. Give the toes a shorter,
  // rounder sweep and carry their roots forward relative to the tips.
  const tip=smooth((x-14.2+outer*1.35)/7.4)
  // Approximate the length and height along the loaded sole. Carry the
  // high point of the arch with the foot as the heel rolls off the floor.
  const run=x-.273*lift*y*smooth((18-x)/6)
  const rise=y-.285*lift*(15.1-x)*smooth((15.1-x)/2.5)
  const bridge=dome((run-7.25)/6.37)
  const hollow=bridge*(1-smooth((rise-.65)/4.5))
  // Keep some volume along the inside of the foot as it rolls forward.
  // Work in the tilted sole frame so the support stays below the instep.
  const medial=smooth((z+.45)/2.9)*(1-smooth((rise-2.1)/4.35))
  const support=dome((run-6.65)/6.45)*medial
  const top=smooth((rise-.85)/2.15)*low
  const back=smooth((-run-.6)/2.1)
  const pad=dome((rise-.92)/2.32)*back
  // Distribute the reduction through the midfoot. At the tips the
  // displacement is constant, so the pads and nails travel together.
  const shorten=soleShift(run)*(1-smooth((rise-5.5)/5.8))
  // Keep the styled heel at -3.42 cm on the rounder shared heel pad.
  const heelContour=back*(.112*dome((rise-2.75)/3.7)-.102*dome((rise-5.8)/4))
  const dx=-shorten-reach*(ankle*(.043+.133*heel)+.062*calf)
           +low*(.56*smooth((x-3.7)/10)-tip*(.655-.21*outer+.009*z*z))
           +heelContour+.081*pad-.37*tip*dome((rise+.16)/1.78)
  // Taper continuously through the waist and ball, avoiding a second
  // waist directly in front of the first metatarsal.
  const narrow=.051+.065*ankle+.059*instep+.033*toes+.025*calf
              +.021*dome((h-10.5)/7.6)*(1-smooth((reach-2.8)/5.6))
  const shoulder=.063*dome((run-14.85)/5.5)*low
  const dz=-z*(narrow*(1-smooth((y-24)/16))+.041*tip*outer*low+shoulder)
           +.083*dome((run-9)/6.4)*low+support*(.316+.144*lift)
  // The source sole already has a medial arch. Keep the extra rise shallow,
  // especially when the heel lifts, without moving either contact patch.
  const roll=.38*lift*medial*dome((run-4.63)/3.54)
  const arch=hollow*(.36+.045*smooth((z+2.5)/5.4)-.18*lift)-roll
  const dorsum=-.51*dome((run-6.55)/6.3)-.25*dome((run-13.22)/6.2)
               +.07*dome((run-16.15)/4.2)
  const dy=arch+top*dorsum+tip*smooth((y-.05)/1.04)*.119
           +pad*.055*smooth((y-.05)/1.05)
  let align=0,crown=0
  if(x>14&&y<8){
    // Unwind the inward sweep across the whole web. The hallux and its
    // nail now share one straight axis. Keep a slight fan on the fifth ray.
    const inner=smooth((z-.48)/1.76)
    const lateral=smooth((-z-.62)/2.67)
    const base=smooth((x-14)/4.35)
    const pad=smooth((x-17.8+2.1*lateral)/3.24)
    const gate=1-smooth((y-5)/3)
    align=gate*(base*(.044-.047*lateral+.041*inner)
              +pad*(.068+.258*inner-.219*lateral-.061*dome((z+.86)/.91))
              -.124*smooth((z-2.53)/1.03)*dome((x-20.46)/2.38)
              +.087*dome((z-1.44)/.75)*dome((x-19.44)/2.12))
    // Raise the soft crowns, leaving the loaded pads and webs in place.
    const joint=x-19.04+2.09*lateral
    const ridge=.79*dome((z-2.39)/1.31)+dome((z-.53)/.91)
      +.85*dome((z+.84)/.86)+.84*dome((z+2.18)/.79)+.67*dome((z+3.36)/.75)
    crown=gate*smooth((y-.35)/1.38)*base*(.092*lateral+.132*ridge*dome(joint/1.86))
  }
  out[k]=x+amount*dx;out[k+1]=y+amount*(dy+crown);out[k+2]=z+amount*(dz+align)
}

function refitKnit(geometry,cloth){
  const {position,normal,wale}=geometry.attributes
  // Average normals at the duplicated UV edge and follow the deformed
  // wale, stopping on either side of a tear just like the source knit.
  for(let row=0;row<H;row++){
    const start=row*(N+1)
    for(let c=0;c<3;c++){
      const a=3*start+c,b=a+3*N
      normal.array[a]=normal.array[b]=.5*(normal.array[a]+normal.array[b])
    }
    for(let i=0;i<=N;i++){
      const j=start+i,k=row*N+i%N,left=row*N+(i+N-1)%N
      const a=row&&(!cloth.holes[k-N]||!cloth.holes[left-N])?j-N-1:j
      const b=row<H-1&&(!cloth.holes[k]||!cloth.holes[left])?j+N+1:j
      wale.setXYZ(j,position.getX(b)-position.getX(a),position.getY(b)-position.getY(a),position.getZ(b)-position.getZ(a))
    }
  }
  wale.needsUpdate=true
}

function drawing(mesh,BufferGeometry){
  const source=mesh.geometry,shape=new BufferGeometry()
  // Topology, nail coordinates, strain and the cut draw range are live.
  shape.index=source.index
  shape.drawRange=source.drawRange
  for(const [key,attr] of Object.entries(source.attributes)){
    if(key!=='brush')shape.setAttribute(key,['position','normal','wale'].includes(key)?attr.clone():attr)
  }
  return {mesh,source,shape}
}

export function silhouette(foot,BufferGeometry){
  const parts=[foot.front.mesh,foot.sock,foot.silk].map(m=>drawing(m,BufferGeometry))
  const knit=refinedKnit(parts[1].shape,foot)
  const point=foot.model.position.clone()
  function update(amount,folds=1){
    const lift=foot.bones.lift
    for(const part of parts){
      const {mesh,source,shape}=part
      if(!mesh.visible)continue
      const geometry=!amount?source:mesh===foot.sock?knit.geometry:shape
      mesh.geometry=geometry
      for(const child of mesh.children)if(child.isMesh)child.geometry=geometry
      const input=source.attributes.position
      if(!amount||part.version===input.version&&part.amount===amount&&part.lift===lift&&part.folds===folds)continue
      const output=shape.attributes.position
      const count=mesh.isLineSegments?Math.min(input.count,shape.drawRange.count):input.count
      const p=input.array
      for(let k=0;k<3*count;k+=3)reshape(p[k],p[k+1],p[k+2],lift,amount,output.array,k)
      if(mesh.isLineSegments){
        output.clearUpdateRanges()
        if(count)output.addUpdateRange(0,count*output.itemSize)
      }
      if(count)output.needsUpdate=true
      shape.boundingSphere=null
      if(mesh===foot.sock)fair(shape,amount)
      if(mesh.isMesh)shape.computeVertexNormals()
      if(mesh===foot.sock){
        refitKnit(shape,foot.cloth)
        foldNormals(shape)
        ease(shape,amount)
        shape.computeVertexNormals()
        refitKnit(shape,foot.cloth)
        foldNormals(shape)
        knit.update(amount,foot.front.mesh.geometry,folds)
      }
      part.version=input.version;part.amount=amount;part.lift=lift;part.folds=folds
    }
    if(!amount)return
    // Foot.prepare writes fresh world-space occlusion capsules each frame.
    const {start,end}=foot.front.mesh.material.uniforms
    for(const {value} of [start,end])for(let i=0;i<20;i+=4){
      foot.model.worldToLocal(point.fromArray(value,i))
      reshape(point.x,point.y,point.z,lift,amount,value,i)
      foot.model.localToWorld(point.fromArray(value,i)).toArray(value,i)
      value[i+3]*=1-.09*amount
    }
  }
  return {update}
}
