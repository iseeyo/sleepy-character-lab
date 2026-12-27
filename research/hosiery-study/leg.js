// Dimensions in the upright, unposed frame (cm).
export const cuffHeight=66.5
export const hemHeight=76.8
export const cuffRow=156
export const bandRows=10

// Height, sagittal and lateral radii, forward and medial offsets.
// The medial head of the calf sits a little lower than the lateral head.
// Leave a shallow notch behind the knee, then broaden into the thigh.
const profile=[
  [37,5.82,5.23,-.96,-.11],
  [40.7,5.26,4.83,-.52,-.21],
  [43.7,4.94,4.49,.04,-.28],
  [45.6,5.02,4.56,.36,-.34],
  [47.4,5.23,4.81,.53,-.39],
  [49.3,5.42,4.92,.49,-.47],
  [51.3,5.66,5.08,.30,-.65],
  [54.8,6.26,5.74,.17,-1.04],
  [58.5,6.94,6.49,.02,-1.57],
  [61.5,7.38,6.98,-.22,-2.04],
  [64.8,7.86,7.39,-.51,-2.41],
  [66.1,7.94,7.45,-.60,-2.52],
  [66.6,8.03,7.54,-.65,-2.60],
  [67.3,8.35,7.78,-.71,-2.73],
  [69.8,8.64,8.02,-.95,-2.94],
  [73.8,9.05,8.42,-1.29,-3.21],
  [78.2,9.38,8.81,-1.78,-3.51],
  [82.5,9.54,8.96,-1.96,-3.66],
  [86,9.57,9.02,-2.1,-3.74]
]
const bell=x=>Math.exp(-x*x)
export function extendLeg(data){
  // Replace the seven placeholder rings above the 34 cm calf ring.
  // Reuse its actual vertex order so skin and normals remain continuous.
  const count=22
  const points=data.points.slice(0,-7*count),quads=data.quads.slice(0,-7*count)
  const ring=points.slice(-count)
  for(const [y,rx,rz,cx,cz] of profile){
    const from=points.length-count
    for(let i=0;i<count;i++){
      const [x,,z]=ring[i]
      const a=Math.atan2(z/5.41,(x+.88)/6.04)
      const f=Math.cos(a),m=Math.sin(a)
      const patella=.57*bell((y-47.6)/2.4)*bell(m/.44)*Math.max(0,f)
      const tendon=.18*bell((y-44)/2.05)*bell(m/.26)*Math.max(0,f)
      const hollow=.36*bell((y-46.5)/2.6)*bell(m/.58)*Math.max(0,-f)
      const quad=.39*bell((y-52)/3.1)*bell((m-.67)/.31)*Math.max(0,f)
      const flank=.26*bell((y-59)/6.3)*bell((m+.85)/.39)
      const radius=1+(quad+flank)/rz
      points.push([cx+rx*f*radius+patella+tendon+hollow,y,cz+rz*m*radius,-1,0,0,0])
      const a0=from+i,b=from+(i+count-1)%count
      quads.push([a0,b,b+count,a0+count])
    }
  }
  return {points,quads}
}
