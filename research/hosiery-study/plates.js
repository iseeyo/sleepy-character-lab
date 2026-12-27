import {Vector3} from 'three'

// The old cage has just three columns of nail landmarks. Projection onto
// a plane tangent to each rounded pad gives the keratin a regular scale
// right up to the free edge. All dimensions in cm, little toe first.
// Centre xyz, longitudinal/lateral slopes, yaw, half length/width,
// longitudinal and transverse crown heights, lateral taper, tip arc, slant, free edge.
const frames=[
  [16.736,1.824,-3.773,.359,-.34,  .115,.25, .266,.03, .048,.055,.146,-.061,.023],
  [18.235,1.895,-2.422,.499,-.178,-.023,.314,.377,.031,.069,.021,.121, .053,.029],
  [19.216,1.919,-.983, .415, .012, .004,.422,.431,.048,.093,.011,.075,-.021,.037],
  [20.111,1.810, .502, .434, .048,-.026,.49, .468,.056,.106,.002,.086, .016,.038],
  [20.426,2.010,2.451, .391, .087,-.015,.765,.775,.067,.172,.026,.032, .025,.062]
].map(([x,y,z,pitch,roll,yaw,length,width,arch,crown,taper,arc,slant,margin])=>{
  const along=new Vector3(1,-pitch,yaw).normalize()
  const across=new Vector3(-yaw-pitch*roll,-roll,1).normalize()
  const normal=across.clone().cross(along)
  return {origin:new Vector3(x,y,z),along,across,normal,length,width,arch,crown,taper,arc,slant,margin}
})

const local=new Vector3()
function smooth(x){
  x=Math.min(1,Math.max(0,x))
  return x*x*(3-2*x)
}

// Keep the plate, the shallow nail sulcus and the skin on one manifold.
// The fourth-power contour gives a more rounded root and a straighter cut.
// Store unweighted coordinates, even just outside the nail, to avoid a
// pinched white band where the original cage weights taper to zero.
export function shapePlate(v,t){
  const frame=frames[t]
  const {origin,along,across,normal,length,width,arch,crown,taper,arc,slant}=frame
  local.fromArray(v).sub(origin)
  const height=local.dot(normal)
  if(height<-.53||height>.22)return
  // Fade into the rounded sidewalls instead of lifting a whole row
  // of vertices at the edge of the projection.
  const support=smooth((height+.53)/.20)*smooth((.22-height)/.09)
  const u=local.dot(along)/length,w=local.dot(across)/width
  if(Math.abs(u)>2||Math.abs(w)>2)return
  // Tuck the root under the proximal fold. Keep the distal corners
  // broad so they follow the sides of the pad as the nail turns down.
  const y=w/(1+taper*u-(u<0 ? .06 : .012)*u*u+.013*w*u)
  const x=u+(u<0 ? .21 : arc)*u*y*y+slant*y*smooth((u+.8)/1.65)
  const distance=(Math.sqrt(Math.hypot(x*x,y*y))-1)*width
  v[8]=x;v[9]=y
  v[10]=support*Math.max(0,Math.min(1,.5-distance/.28))
  if(distance>.14)return
  const edge=smooth((x-.48)/.48)
  const surface=-arch*u*u-crown*w*w*(.86+.14*w*w+.26*edge)+.024*width*edge*w
  // Raise a narrow cuff of skin around the root and lateral grooves.
  // Leave the front clear for the thin overhanging cut edge.
  const rim=1-edge*smooth((1.12-Math.abs(y))/.35)
  const cuff=.021*rim*Math.exp(-((distance-.078)**2)/.0034)
  const groove=.013*rim*Math.exp(-((distance-.004)**2)/.0017)
  const lip=.013*(1-rim)*smooth((.054-distance)/.094)
  const delta=(surface+cuff+lip-groove-height)*support*smooth((.14-distance)/.16)
  v[0]+=delta*normal.x
  v[1]+=delta*normal.y
  v[2]+=delta*normal.z
}

export const plateSizes=new Float32Array(frames.flatMap(f=>[f.width,f.margin]))
