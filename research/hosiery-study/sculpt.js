import {shapePlate} from './plates.js'
import {extendLeg} from './leg.js'
import data from './foot-cage.json' with {type:'json'}
const {sin,cos,min,max,exp}=Math
export const smooth=x=>{x=min(1,max(0,x));return x*x*(3-2*x)}
export const bell=x=>exp(-x*x)

// Lengthen the instep in the rest mesh. Past the ball the displacement
// is constant, so the toes, joints, nail plates and knit move as a unit.
export const instepGain=.53
export const extendFoot=x=>x+instepGain*smooth((x-3.75)/10.85)

// Blend the direction of the shin along the ankle. Integrating smoothstep
// gives its centreline, with matching tangents at both ends of the bend.
// Rotate each section about that line, shared by skin and stocking.
export function bendAnkle(x,y,angle,out,k){
  const start=4,span=8
  const u=(y-start)/span
  if(u<=0){out[k]=x;out[k+1]=y;return}
  const run=span*(u<1?u*u*u*(1-.5*u):u-.5)
  const a=angle*smooth(u)
  out[k]=x*cos(a)-run*sin(angle)
  out[k+1]=y+x*sin(a)+run*(cos(angle)-1)
}

export const ankleAngle=.47
export function pointFoot(x,y,z){
  const p=[x,y,z]
  bendAnkle(x,y,ankleAngle,p,0)
  return p
}

// MTP hinge, tip, lateral centre, contact radius and hinge height (cm).
// Rest offsets taper out behind the webs, keeping adjacent metatarsals joined.
const trim=[.39,-.16,-.48,-.47,0]
const sourceDigits=[
  [13.96,16.57,-3.54,.56,1.63],
  [15.17,18.67,-2.421,.65,1.53],
  [16.07,20.05,-.843,.73,1.415],
  [16.64,21,.611,.78,1.386],
  [16.47,21.1,2.68,1.094,1.37]
].map(([root,tip,...rest],i)=>[root,tip+trim[i],...rest])

function relax(x,y,z,t){
  // Round the back of the heel without lifting its weight-bearing pad.
  const heel=bell((x+3.5)/1.33)*bell((y-.85)/1.61)
  x+=.427*heel
  y+=.16*heel+.115*bell((x-6.52)/3.63)*bell((z-1.86)/2.18)*bell(y/2.49)
  // Medial and lateral malleoli and the shallow hollows anterior to the
  // Achilles. Apply these to the cage before subdivision.
  const side=Math.sign(z),medial=side>0
  const ankle=bell((x-(medial?1.14:.25))/1.48)*bell((y-(medial?7.97:6.8))/1.61)
  const hollow=bell((x+1.29)/1.32)*bell((y-6.78)/3.05)
  z+=side*smooth(Math.abs(z)/2.3)*(.378*ankle-.105*hollow)
  if(t<0)return [x,y,z]
  const [root,tip]=sourceDigits[t]
  const f=(x-root)/(tip-trim[t]-root)
  const pad=smooth((f-.28)/.49)
  const breadth=[.065,.032,.097,.121,.013][t]
  const center=[-3.52,-2.43,-1.01,.51,2.59][t]
  z+=pad*(breadth*(z-center)+[-.086,-.034,.053,.012,-.112][t])
  y+=pad*([-.16,-.255,.13,.052,-.037][t]+.078*(y-1.54))
  // Lower the raised hallux and square the middle nail bed slightly.
  if(t===4)y-=.318*smooth((f-.48)/.56)
  if(t===2)y+=.146*smooth((f-.68)/.32)
  x+=trim[t]*smooth((f+.43)/1.19)
  return [x,y,z]
}

// Smaller forms are evaluated on the subdivided mesh. Work in the
// unposed foot frame so the stocking is also fitted to these contours.
const slips=[
  // Proximal Z, distal Z, height, width, metatarsal head X
  [.89,2.53,.187,.54,15.75],
  [.41,.63,.176,.46,16.16],
  [.08,-.82,.139,.445,15.7],
  [-.27,-2.18,.101,.42,14.87],
  [-.72,-3.38,.064,.4,13.91]
]
function refine(v){
  let [x,y,z]=v
  const medial=smooth((z-.3)/1.64)
  const dorsal=smooth((y-1.74)/1.66)*smooth((x-2.18)/3.6)
  // Extensor tendons fan out above the metatarsals. These ridges are
  // intentionally soft and fade before reaching the first toe joints.
  for(const [a,b,r,w,tip] of slips){
    const mid=a+(b-a)*min(1,(x-4.15)/(tip-4.15))
    const along=bell((x-12.1)/6.13)*smooth((tip+1.86-x)/3.21)
    const d=(z-mid)/(1.27*w)
    y+=dorsal*(.42*along*r*(bell(d)-.12*bell((d+1.53)/1.18))
      +.058*bell((x-tip)/1.65)*bell((z-b)/.94))
  }
  // The inner arch has a shallow hollow in front of the navicular.
  const arch=bell((x-6.98)/3.8)*bell((y-2.06)/1.78)*medial
  z+=.076*bell((x-4.69)/1.64)*bell((y-4.12)/1.41)*medial-.042*arch
  y+=.025*arch
  z+=medial*bell((x-14.36)/1.43)*bell((y-1.79)/1.37)*.148
  const side=Math.sign(z)
  const ax=x-(side>0?1.09:.21),ay=y-(side>0?7.92:6.76)
  const malleolus=bell((ax+.14*ay)/1.08)*bell(ay/1.19)
  const sulcus=bell((ax-.35)/1.53)*bell((ay+1.4)/.92)
  z+=side*smooth(Math.abs(z)/2.43)*(.258*malleolus-.088*sulcus)
  const tendon=bell((x+2.63)/1.02)*bell((y-8.67)/4.73)
  z-=side*tendon*.07*smooth(Math.abs(z)/1.38)
  x-=.085*bell((x+3.25)/.94)*bell(z/1.14)*bell((y-8.)/4.52)

  // The web and the pad share a continuous soft tissue envelope.
  // Taper toward the tip without pinching either side of the joint.
  for(let t=0;t<5;t++){
    const weight=v[3+t]
    if(!weight)continue
    const [root,end,axis,,height]=sourceDigits[t]
    const f=(x-root)/(end-root),big=t===4
    const tip=smooth((f-(big?.526:.584))/(big?.446:.39))
    const rootBlend=bell((f-.178)/.303)
    const pulp=bell((f-.638)/.281)
    const upper=smooth((y-height+.15)/.81)
    // Soften the steep medial shoulder of the middle phalanx, keeping
    // the nail, web and plantar contour independent of this correction.
    if(t===2){
      const cy=1.543-.4*f,cz=-.965
      const radius=.741-.036*f
      const vertical=.948-.044*f
      const r=Math.hypot((y-cy)/vertical,(z-cz)/radius)
      const w=.86*weight*smooth((f+.071)/.31)*smooth((.86-f)/.23)*smooth((y-.91)/.86)
      const adjust=w*(1/max(.65,r)-1)
      y+=adjust*(y-cy)
      z+=adjust*(z-cz)
    }
    const dz=z-axis
    const free=smooth((f-.008)/.225)
    const widen=rootBlend*[.02,.028,.018,.052,.069][t]
        +pulp*[.024,.033,.025,.042,.012][t]+tip*(big?.049:.081)
    z+=weight*(free*widen*dz+tip*[.029,.013,-.014,.024,-.038][t])
    // Separate the lateral pads gradually beyond their common web.
    if(t===0)z-=weight*.169*smooth((f-.463)/.412)
    if(t===1)z+=weight*.046*bell((f-.46)/.196)
    // The soft pad continues up to the nail fold. Leave the nail plate
    // itself and the existing toe length unchanged.
    const fill=rootBlend*.048+pulp*[.089,.086,.059,.098,.055][t]
    y+=weight*(upper*fill*(1-.72*smooth((f-.66)/.32))
        +tip*(y-height)*(big?.068:.114))
    // Shear the tip at the level of the pad to set back the nail bed.
    const pad=1-smooth((y-height+.48)/.98)
    x+=weight*tip*((big?.188:.134)*pad-(big?.192:.135)*upper)
  }
  v[0]=x;v[1]=y;v[2]=z
}

// Distal pad profiles in cm, from the little toe to the hallux.
// Tip X, centre Y/Z, longitudinal, vertical and lateral radii, lateral drift,
// and correction for the angle of each nail bed.
const pads=[
  [17.04,1.465,-3.73,.601,.482,.518,-.047,0],
  [18.54,1.336,-2.424,.674,.714,.65,-.105,.09],
  [19.64,1.274,-.973,.714,.701,.675,-.168,.355],
  [20.58,1.255,.487,.775,.68,.742,.012,-.06],
  [21.20,1.172,2.432,1.096,.981,1.127,0,.028]
]

// An ellipsoidal pad curves continuously around the nail corners.
// Keep the bed flatter on top, and let the lower arc carry the volume.
function roundPad(v){
  for(let t=0;t<5;t++)if(v[3+t]>.99){
    const [tip,cy,cz,rx,ry,rz,drift,yaw]=pads[t]
    const d=(tip-v[0])/rx
    if(d>=2.37)return
    const blend=smooth((2.37-d)/1.81)
    const dy=v[1]-cy
    const side=v[2]-cz+drift*smooth((1.44-d)/1.19)
    const angle=yaw*blend*smooth(dy/(.65*ry))
    const axis=rx*(.66-d)
    const dz=side*cos(angle)+axis*sin(angle)
    v[0]+=axis*(cos(angle)-1)-side*sin(angle)
    const dx=max(0,v[0]-tip+rx)
    const shaft=smooth((d-.62)/1.42)
    const width=rz+shaft*[.05,.064,.045,.014,.094][t]
    const length=Math.hypot(dx/rx,dz/width,dy/ry)
    const w=blend*(1/max(.6,length)-1)
    v[0]+=dx*w*.91
    v[1]+=dy*w*(.91-.49*smooth(dy/ry))
    v[2]=cz+dz*(1+.925*w)
    shapePlate(v,t)
    return
  }
}

export const hinges=[.392,.403,.385,.4,.408]

// Transfer the sculpt and its joints together. X points to the toes, Z
// towards the big toe. The common displacement carries the toe webs
// forward, then each toe settles into its own place on the forefoot arc.
const webAdvance=.45
// Root advance beyond web, change in reach, tip elevation, sideways
// offsets at the joint and at the tip. From little toe to big toe, cm.
// The hallux leads a descending row, with successively larger steps
// towards the outside. Keep the length through the middle shafts.
const profile=[
  [.44,   .98, -.088,-.022,-.013],
  [.13,  .827, -.127, .005,-.014],
  [-.04, .646, -.093, .011,-.011],
  [-.05, .455, -.05,  .016, .003],
  [.21,   .51,  .013,-.091, .036]
]
const taper=.939

// Carry the webs forward with a longer transition on the outside.
// Move both walls together, including the anchors for motion and shading.
function carryWeb(x,z){
  const outside=smooth((1.33-z)/4.26)
  const web=bell((x-17.43+1.64*outside)/1.34)
  return x+web*(.259+.232*outside)
}

const landmarks=sourceDigits.map(([root,end,z,r,h],t)=>{
  const x=carryWeb(root+webAdvance+profile[t][0],z*taper)
  return [x,end+profile[t][1],sweep(x,z*taper),r*taper*forefootWidth(x),h*.93]
})
export const digits=landmarks.map(([root,end,...shape])=>[extendFoot(root),extendFoot(end),...shape])

// Relaxed toe profiles, little toe through hallux. Rise in cm, position
// of the crest and end of the bend (fractions of toe length), tip pitch
// in radians. Keep the big toe flatter than the middle toes.
const arches=[
  [.039,.33,.72,.073],
  [.195,.38,.73,.168],
  [.262,.44,.69,.189],
  [.24,.47,.68,.16],
  [.202,.425,.64,.098]
]

// Offset whole sections together so the soft pad follows the dorsal arc.
// The descending slope builds smoothly then stays constant underneath
// the nail. The integral of smoothstep joins the two without a kink.
export function toeRise(t,f){
  // Start the blend just behind the hinge to avoid a step at the web.
  const start=-.07
  if(f<=start)return 0
  const [lift,peak,distal,pitch]=arches[t]
  if(f<=peak)return lift*smooth((f-start)/(peak-start))
  const [root,end]=landmarks[t]
  const u=(f-peak)/(distal-peak)
  const run=u<1?u*u*u*(1-.5*u):u-.5
  return lift-Math.tan(pitch)*(end-root)*(distal-peak)*run
}

// Give the metatarsal heads and pads a common width adjustment, so
// facing sides of a gap stay in order even as the toes turn inwards.
function forefootWidth(x){
  return 1+.029*smooth((x-10.4)/6.9)
}
function sweep(x,z){
  const outer=smooth((1.4-z)/4.8)
  const reach=smooth((x-17.65+1.8*outer)/3.11)
  return z*forefootWidth(x)+(.242*outer-.013)*reach-.068*outer*bell((x-17.84+1.52*outer)/1.07)
    -.075*bell((z+2.87)/.84)*smooth((x-16.02)/1.75)
}

// Keep the arch independent of the pad. The underside fills out more
// than the nail bed, especially on the narrower middle toes.
const shaftTrim=[.053,.123,.057,.056,.042]
const padFill=[.016,.103,.092,.094,.026]
function restingCurve(v){
  const [X,y,z]=v
  if(X<10.4)return
  const x=carryWeb(X,z)
  v[0]=x
  v[2]=sweep(x,z)
  // Blend the ball into the toe roots without raising the knuckles.
  v[1]+=.042*(y-1.46)*bell((x-15.03-.26*z)/2.58)*smooth((x-10.4)/2.9)
  for(let t=0;t<landmarks.length;t++){
    const w=v[t+3]
    if(!w)continue
    const [root,end,,,height]=landmarks[t]
    const f=(x-root)/(end-root)
    const shaft=smooth((f+.23)/.68)
    const pad=smooth((f-.42)/.4)
    const plantar=1-smooth((y-height+.62)/1.09)
    const scale=pad*padFill[t]*(.36+.64*plantar)-shaft*shaftTrim[t]
    v[1]+=w*(toeRise(t,f)+(y-height)*scale)
  }
}

function hindfoot(v){
  const [x,y,z]=v
  // Centre more of the rounded pad under the shin, especially on the
  // inside. Blend it forward under the arch before tapering at the ball.
  const rear=1-smooth((x-1.18)/5.14)
  const pad=rear*(1-smooth((y-2.12)/3.7))
  const inner=smooth((z+1.34)/3.34)
  v[2]+=pad*(.20+.063*z+.19*inner)
  v[1]-=(.072+.133*inner)*bell((x-2.94)/2.58)*(1-smooth((y-1.13)/2.6))

  // Soften the turn from tibia into instep. Round out the narrowest
  // cross sections of the ankle above the asymmetric ankle bones.
  const shin=bell((y-11.64)/4.73)*rear
  v[2]+=shin*(.095*z-.083)
  const front=smooth((x-1.5)/2.76)*(1-smooth((x-7.5)/4.95))
  v[0]-=.305*bell((y-8.36)/3.33)*front
  // Ease the Achilles into the back of the heel over one long curve.
  const back=1-smooth((x+2.95)/2.46)
  v[0]-=back*(.139*bell((y-3.18)/1.9)+.128*bell((y-9.18)/3.87))
  // Carry the line of the shin diagonally onto the instep.
  const ridge=bell((z-.63+.072*(y-7))/.79)*bell((y-8.37)/4.72)
  v[0]+=.109*front*ridge
  v[1]+=.095*front*ridge
}

// Round the pad in all three dimensions before bending the ankle.
// The centre is slightly lateral. Fade out before the loaded centre
// of the footprint, and before the malleoli on either side.
function heelPad(v){
  const [x,y,z]=v
  if(x>=0||y>5.6)return
  // Wrap the two flanks farther round the heel than the loaded centre.
  const flank=smooth((Math.abs(z+.2)-.55)/1.75)
  const weight=smooth(-x/(2.94-.87*flank))*smooth((5.6-y)/3.72)
  const dx=x-.16,dy=y-2.94,dz=z+.19
  const radius=Math.hypot(dx/3.97,dy/2.81,dz/2.88)
  const shift=.84*weight*(1/max(.7,radius)-1)
  v[0]+=dx*shift
  v[1]+=dy*shift
  v[2]+=dz*shift
}

// Carry the instep down over the ball, following the oblique line of
// the metatarsal heads. Round the outside down towards the loaded pad
// before the little toe separates. Work before fitting either stocking.
function forefootVolume(v){
  const [x,y,z]=v
  if(x<=3.8||x>=17.86)return
  const outer=smooth((.27-z)/4.04)
  const end=17.64-2.24*outer
  const along=smooth((x-3.8)/5.9)*smooth((end-x)/(4.83-.39*outer))
  // Keep the centre low and let the outer slope carry more of the
  // fullness. The pad below has its own contour, independent of this rise.
  const dome=along*bell((x-12.7)/6.62)
  const crown=smooth((y-1.01)/(2.35-1.1*outer))
  v[1]+=dome*crown*(.201+.176*outer)
  // Carry the last part of the slope over the roots, ending before
  // the individual toe shafts. Keep the apex behind the ball.
  const roll=bell((x-15.54+1.3*outer)/1.95)*smooth((end-x)/1.75)
  v[1]+=.126*roll*smooth((y-1.27)/1.1)

  const cushion=smooth((-z-1.84)/1.61)*bell((x-14.46)/2.83)*smooth((16.9-x)/1.93)
  v[2]-=.269*cushion*bell((y-1.44)/1.54)
  v[1]-=.213*cushion*bell((y-1.04)/.77)
  v[2]+=.094*along*smooth((z-1.62)/1.85)*bell((y-1.86)/1.36)
}

function silhouette(v){
  const [x,y,z]=v
  const inner=smooth((z+.83)/3.16)
  const arch=bell((x-6.82)/4.16)
  const ankle=bell((y-11.38)/6.46)
  const low=1-smooth((y-4.1)/5.28)
  const fore=smooth((x-8.42)/6.08)
  // A gentle transition from Achilles to heel, with a higher inner arch
  // and a lower lateral edge. Keep the heel and ball as support points.
  v[0]-=ankle*(x-.68)*.1*(1-smooth((x-3.8)/6.28))
  v[1]+=arch*(.131-.112*inner)*(1-smooth((y-1.7)/2.72))
  v[1]-=.37*bell((x-7.86)/4.2)*smooth((y-2.45)/3.56)
  // One broad taper carries the heel into the ball. Keep the inner
  // hollow low on the arch so the upper instep retains its volume.
  v[2]-=z*((.133-.032*low)*ankle+low*(.034+.093*arch))
  v[2]-=.12*arch*inner*(1-smooth((y-3.4)/3.3))
  v[2]+=.24*bell((x-10.83)/2.73)*smooth((-z-1.4)/2.5)
  v[2]-=.166*bell((x-14.08)/1.68)*smooth((z-1.83)/2.11)
  if(x<12.6)hindfoot(v)
  if(!fore)return
  const outside=smooth((-z-1.32)/2.15)
  v[2]+=.059*outside*bell((x-16.48)/1.61)
  // The little toes lean towards the centre. The ball stays wider.
  v[2]+=.063*max(0,-z-2.16)*smooth((x-14.4)/2.77)
  v[2]+=.035*bell((x-17.14)/.65)*bell((z+3.12)/.47)
  v[2]-=.052*bell((x-17.2)/.68)*bell((z+.03)/.43)
  // Taper the forefoot gradually. Keep the new proportions constant
  // across each nail so the plate can move with its distal phalanx.
  v[0]+=webAdvance*fore+.337*outside*bell((x-14.23)/1.43)
  v[1]-=fore*.079*y
  v[2]+=fore*z*(taper-1+.034)
  for(let t=0;t<5;t++){
    const [root,end]=sourceDigits[t]
    const w=smooth((v[3+t]-.53)/.47)*smooth((x-root+.055)/.53)
    if(w<=0)continue
    const [,reach,drop,jointShift,tipShift]=profile[t]
    const f=(x-root)/(end-root)
    const terminal=smooth((f+.056)/.733)
    const mid=bell((f-.298)/.245)
    v[0]+=w*(reach-webAdvance)*terminal
    v[1]+=w*(drop*terminal+.045*mid*(t<4?1:.27))
    v[2]+=w*(mid*jointShift+terminal*tipShift)
  }
  // Extend the dorsal webbing on the lateral side, then blend
  // it into the rounded pad. Leave the tips and the nail beds alone.
  const web=bell((v[0]-15.24)/1.44)*smooth((-z-1.93)/1.24)
  v[0]+=.601*web
  const shoulder=bell((z+3.52)/.74)*smooth((y-1.16)/.75)
  v[1]+=shoulder*(-.362*bell((v[0]-16.37)/.95)+.153*bell((v[0]-17.34)/.395))
  v[2]-=smooth((-z-3.1)/.94)*.137*bell((v[0]-15.34)/1.13)
  v[0]+=.277*bell((v[0]-16.31)/1.53)*bell((z+1.52)/.81)
  v[2]+=.081*smooth((v[0]-16.44)/1.54)*smooth((-z-2.46)/.86)
  // Compress the spaces between adjacent pads in the rest pose. The
  // smooth mapping across each gap keeps its two walls in the same order.
  const Z=v[2],X=v[0]
  const slot=(mid,width)=>(mid-Z)*bell((Z-mid)/width)
  v[2]+=smooth((X-15.6)/1.29)*(
    .694*slot(-2.85,.284)*bell((X-16.85)/1.05)
    +.574*slot(-1.61,.284)*bell((X-17.53)/1.14)
    +.674*slot(-.20,.338)*bell((X-17.9)/1.05)*smooth((X-16.94)/.47)
    +.507*slot(1.37,.436)*bell((X-17.98)/1.25))
  restingCurve(v)
}


// The outer two rays share the side silhouette. Work back from each tip
// in the rest frame so the same profile follows the toe into flexion.
function lateralProfile(v){
  const [x,y]=v
  if(x<13.5||(!v[3]&&!v[4]))return
  if(v[3]){
    const d=18.07-x
    // Lift the nail and upper pad while keeping the sole planted.
    const distal=smooth((1.23-d)/.79)
    v[1]+=.185*v[3]*distal*smooth((y-.84)/.51)
    // Loft the lateral wall between the dorsal slope and the curved
    // pad. Fade the correction towards the nail and inner web.
    const exposed=smooth((-v[2]-2.85)/.42)
    const blend=exposed*v[3]*smooth((2.48-d)/.92)*smooth((d-.28)/.32)
    if(blend>0){
      const run=d-.52
      const crown=1.854+run*(.37+.076*run)
      const base=.795+.28*smooth((d-.47)/1.58)+.031*bell((d-1.55)/.45)
      const outer=3.93-.306*bell(d/.643)-.055*bell((d-2.72)/.83)
      const axis=3.394-.061*bell(d/.735)
      const dz=v[2]+axis,dy=v[1]-(crown+base)*.5
      const radius=Math.hypot(dz/(outer-axis),2*dy/(crown-base))
      const shift=blend*(1/max(.62,radius)-1)
      v[1]+=dy*shift
      v[2]+=dz*shift*smooth((d-.54)/.45)
    }
  }
  if(v[4]){
    // Reduce the overhang of the fourth pad above its smaller neighbour.
    const d=19.37-x
    const plantar=1-smooth((y-.61)/1.47)
    v[1]+=v[4]*(.129*plantar*bell((d-1.43)/.615)
                   -.028*(1-plantar)*bell((d-1.43)/.69))
  }
}

// Centres of the four spaces between toes in the relaxed foot. The
// hallux curves in more than the other toes. Follow the gap as it turns.
// X and Z at either end of the turn, falloff width, compression, and
// onset if the walls begin to converge before turning. Little toe first.
const gaps=[
  [16.18,17.15,-2.78,-2.86,.265,.62],
  [17.02,18.25,-1.61,-1.506,.285,.66],
  [18.25,19.33,-.249,-.14,.324,.75,17.27],
  [17.24,19.19,1.567,1.186,.39,.69]
]
function settleToes(v){
  const [x,y,z]=v
  if(x<15.1)return
  // Pull both facing walls toward the same line. Ramp up past the
  // shared skin, then release before the shorter toe's tip.
  for(let i=0;i<gaps.length;i++){
    const [from,to,a,b,width,amount,root=from]=gaps[i]
    const centre=a+(b-a)*smooth((x-from)/(to-from))
    const delta=centre-z
    if(Math.abs(delta)>3*width)continue
    const press=smooth((x-root+.265)/.704)*smooth((landmarks[i][1]+.17-x)/1.29)
    const wall=1-.48*smooth((y-1.7)/.59)
    v[2]+=amount*press*wall*delta*bell(delta/width)
  }
  // Ease the dorsal curve of the fourth toe and hallux into the longer
  // arcs of the middle toes. Keep the nail beds and sole in place.
  for(const t of [1,4]){
    if(!v[3+t])continue
    const [root,tip,,,height]=landmarks[t],f=(x-root)/(tip-root)
    const u=t===1?.43:.385
    v[1]-=v[3+t]*.078*bell((f-u)/.233)*smooth((y-height)/.66)
      *smooth(((t===1?.765:.607)-f)/.16)
  }
}

// Use the same taper and sideways offsets for the occlusion volumes.
export const padCenters=pads.map(([tip,y,z,rx],t)=>{
  const centre=[tip-.86*rx,y,z,0,0,0,0,0]
  centre[3+t]=1
  silhouette(centre)
  lateralProfile(centre)
  settleToes(centre)
  centre[0]=extendFoot(centre[0])
  return centre.slice(0,3)
})

// Each space between metatarsal heads has its own position and direction.
// X of the cleft, Z centre, sideways drift, half width, forward roll, lift.
// The little toe joins the forefoot earlier than the other four.
const webs=[
  [15.95,-2.74,-.25,.39,.21,.125],
  [16.91,-1.52,-.13,.42,.14,.096],
  [17.18,-.09,-.06,.43,.16,.115],
  [17.22,1.61, .14,.56,.19,.134]
]

function blendWebs(verts,faces){
  const weights=new Float32Array(verts.length)
  verts.forEach((v,i)=>{
    const [x,y,z]=v
    if(x<13||x>18.8||y<.68||v[10]>0)return
    const dorsal=smooth((y-.68)/1.08)
    for(const [end,center,drift,width,roll,lift] of webs){
      const u=x-end
      if(u < -2.7 || u>1.5)continue
      const side=(z-center-drift*u)/width
      const bridge=bell(side)*bell((u+.46)/1.06)
      // Carry a little fullness down the slope, fading before the
      // cleft so the two sidewalls can still separate when toes move.
      const w=bridge*dorsal*smooth((.81-u)/1.09)
      v[0]+=roll*w
      v[1]+=lift*w
      // Soften each valley behind the split without shifting the seam
      // shared by the two independently rotating toe shafts.
      v[1]+=.097*dorsal*bell(side/1.18)*bell((u+.8)/1.18)*smooth(-u/.92)
      // Round the small hollow behind the shorter side of each joint.
      const shoulder=bell((side-.65)/.88)*bell((u-.12)/.66)
      v[1]+=.107*shoulder*smooth((y-1.41)/.62)
      weights[i]=max(weights[i],dorsal*bell(side/1.45)*bell((u+.12)/.98))
    }
  })
  // Move the skin and rig weights together, across connected edges only.
  relaxRegion(verts,faces,(_,i)=>weights[i],12,()=>.42,true)
}

// Only mix neighbours connected along the surface, never across air gaps.
function relaxRegion(verts,faces,mask,steps,move,weights=false){
  const neighbors=new Map()
  const amounts=verts.map(mask)
  for(const face of faces)face.forEach((i,k)=>{
    if(!amounts[i])return
    if(!neighbors.has(i))neighbors.set(i,[])
    neighbors.get(i).push(face[(k+1)%face.length])
  })
  const updates=[],size=weights?8:3
  for(const [i,ids] of neighbors){
    updates.push({v:verts[i],ids,ease:amounts[i],next:new Float64Array(size)})
  }
  for(let pass=0;pass<steps;pass++){
    const strength=move(pass)
    for(const {v,ids,ease,next} of updates){
      for(let k=0;k<size;k++){
        const w=k<3 ? strength : (pass<9 ? .61 : 0)
        let sum=0
        for(const j of ids)sum+=verts[j][k]
        next[k]=v[k]+w*ease*(sum/ids.length-v[k])
      }
    }
    for(const {v,next} of updates)for(let k=0;k<size;k++)v[k]=next[k]
  }
}

// Rounding the tip in plan still leaves angular shoulders in cross section.
// Sample each shaft's own envelope along X. Round the corners in each
// section before fitting the dorsal arc between the web and nail.
function softenShoulders(verts,faces){
  const count=32
  const proximal=count/8
  // Measure from the root to each nail bed. As the shafts lengthen,
  // the nail dimensions stay independent of the distance to the tip.
  const cuticles=landmarks.map(()=>1)
  const rings=landmarks.map(()=>Array.from({length:count+1},()=>[Infinity,-Infinity,Infinity,-Infinity]))
  const section=verts.map(v=>{
    let t=0
    while(t<landmarks.length&&v[t+3]<=.99)t++
    if(t===landmarks.length)return null
    const [start,tip]=landmarks[t]
    const f=(v[0]-start)/(tip-start)
    if(v[10]>.5)cuticles[t]=min(cuticles[t],f)
    return {t,u:count*f}
  })
  for(const face of faces)face.forEach((a,k)=>{
    const b=face[(k+1)%face.length],p=section[a],q=section[b]
    if(!p||!q||p.t!==q.t||p.u>=q.u)return
    for(let j=max(0,Math.ceil(p.u));j<=min(q.u,count);j++){
      const f=(j-p.u)/(q.u-p.u)
      const y=verts[a][1]+f*(verts[b][1]-verts[a][1])
      const z=verts[a][2]+f*(verts[b][2]-verts[a][2])
      const r=rings[p.t][j]
      r[0]=min(r[0],y);r[1]=max(r[1],y)
      r[2]=min(r[2],z);r[3]=max(r[3],z)
    }
  })
  // Sample the top of each plate just beyond the nail fold. Use the
  // neighbouring sections to keep the slope independent of ring spacing.
  const beds=cuticles.map((f,t)=>{
    const u=min(count,f*count+.5),j=Math.floor(u)
    const a=rings[t][j][1],b=rings[t][min(j+1,count)][1]
    return {u,height:a+(b-a)*(u-j)}
  })
  section.forEach((s,i)=>{
    if(!s)return
    const {u,t}=s,f=u/count,v=verts[i]
    const middle=t===2||t===3
    const web=middle?smooth(f/.225):smooth((f-(t===0?.53:.18))/.17)
    const free=web*smooth((cuticles[t]+(middle?.04:-.03)-f)/.16)
    if(!free||v[10]>.4)return
    const j=Math.floor(u),a=rings[t][j],b=rings[t][j+1]
    const [lo,hi,left,right]=a.map((v,k)=>v+(b[k]-v)*(u-j))
    if(!(hi-lo>.3&&right-left>.3))return
    const dy=v[1]-(lo+hi)*.5,dz=v[2]-(left+right)*.5
    const radius=Math.hypot(2*dy/(hi-lo),2*dz/(right-left))
    const skin=1-smooth(v[10]/.4)
    const blend=free*skin*(.47+(middle?.51:.46)*smooth(dy/.35))
    const shift=blend*(1/max(.83,radius)-1)
    v[1]+=shift*dy
    v[2]+=shift*dz
    // Taper over a long section instead of constricting the knuckle.
    // Carry the narrower shaft into a full distal pad, clear of the nail.
    if(t>=1&&t<=3){
      const taper=bell((f-.48)/.245)*smooth((.73-f)/.16)
      v[2]-=dz*taper*skin*(t===1?.035:.058)
      v[2]+=free*skin*bell((f-.39)/.24)*(t===3?.033:t===2?-.029:-.018)
    }
    if(middle){
      // The second and third toes carry one long, low dorsal arc.
      // Spread the descent over the shaft, leaving the pad and plate fixed.
      const {u:distal,height:end}=beds[t]
      const start=rings[t][proximal][1]
      const along=(u-proximal)/(distal-proximal)
      const rise=t===3?.073:.062
      const top=start+(end-start)*along+4*rise*along*(1-along)
      const dorsal=smooth((dy+.29)/.95)
      v[1]+=(top-hi)*dorsal*skin*web*smooth((cuticles[t]+.02-f)/.065)
      // Fill the narrow waist behind the second pad without closing its web.
      if(t===3)v[2]+=.083*dz*bell((f-.43)/.163)*free*skin
    }
  })
}

function average(list){
  const n=list[0].length,v=Array(n).fill(0)
  for(const p of list)for(let i=0;i<n;i++)v[i]+=p[i]/list.length
  return v
}

function vertexNormals(verts,faces){
  const n=verts.length,nx=new Float64Array(n),ny=new Float64Array(n),nz=new Float64Array(n)
  for(const f of faces){
    const a=verts[f[0]],b=verts[f[1]],c=verts[f[2]]
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2]
    const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2]
    let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
    if(f.length===4){
      const d=verts[f[3]]
      const wx=d[0]-a[0],wy=d[1]-a[1],wz=d[2]-a[2]
      x+=vy*wz-vz*wy;y+=vz*wx-vx*wz;z+=vx*wy-vy*wx
    }
    for(const i of f){nx[i]+=x;ny[i]+=y;nz[i]+=z}
  }
  for(let i=0;i<n;i++){
    const len=Math.hypot(nx[i],ny[i],nz[i])||1
    nx[i]/=len;ny[i]/=len;nz[i]/=len
  }
  return [nx,ny,nz]
}

// Watertight adaptive subdivision for mixed quad/triangle meshes.
// When curved is true, new edge midpoints use cubic Hermite tangent
// offsets and 4-split quads use the Coons patch centre so curved regions
// refine smoothly without faceting.
function refineSurface(verts,faces,shouldSplit,curved=false){
  const n=verts.length,midpoints=new Map()
  const key=(a,b)=>min(a,b)*n+max(a,b)
  const norms=curved?vertexNormals(verts,faces):null
  const edgeMid=(a,b)=>{
    const id=key(a,b)
    if(midpoints.has(id))return midpoints.get(id)
    const p=verts[a],q=verts[b],m=average([p,q])
    if(norms){
      const [nx,ny,nz]=norms
      const ex=q[0]-p[0],ey=q[1]-p[1],ez=q[2]-p[2]
      const len=Math.hypot(ex,ey,ez)
      const dp=ex*nx[a]+ey*ny[a]+ez*nz[a]
      const dq=ex*nx[b]+ey*ny[b]+ez*nz[b]
      let ox=-.125*(dp*nx[a]-dq*nx[b])
      let oy=-.125*(dp*ny[a]-dq*ny[b])
      let oz=-.125*(dp*nz[a]-dq*nz[b])
      const mag=Math.hypot(ox,oy,oz),cap=.14*len
      if(mag>cap&&mag>0){const s=cap/mag;ox*=s;oy*=s;oz*=s}
      m[0]+=ox;m[1]+=oy;m[2]+=oz
    }
    const idx=verts.push(m)-1
    midpoints.set(id,idx)
    return idx
  }
  const dist2=(a,b)=>{
    const p=verts[a],q=verts[b]
    return (p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2
  }
  const result=[]
  for(const face of faces){
    const k=face.length,mids=[]
    let splits=0
    for(let i=0;i<k;i++){
      const a=face[i],b=face[(i+1)%k]
      if(shouldSplit(verts[a],verts[b],a,b)){
        mids.push(edgeMid(a,b))
        splits++
      }else mids.push(-1)
    }
    if(!splits){result.push(face);continue}
    if(k===4){
      const linear=average(face.map(i=>verts[i]))
      if(splits===4){
        if(norms){
          for(let c=0;c<3;c++){
            const em=(verts[mids[0]][c]+verts[mids[1]][c]+verts[mids[2]][c]+verts[mids[3]][c])*.25
            linear[c]+=1.5*(em-linear[c])
          }
        }
        const center=verts.push(linear)-1
        for(let i=0;i<4;i++)result.push([face[i],mids[i],center,mids[(i+3)%4]])
      }else{
        if(norms){
          let sx=0,sy=0,sz=0,cnt=0
          for(let i=0;i<4;i++)if(mids[i]>=0){
            const a=verts[face[i]],b=verts[face[(i+1)%4]],m=verts[mids[i]]
            sx+=m[0]-(a[0]+b[0])*.5;sy+=m[1]-(a[1]+b[1])*.5;sz+=m[2]-(a[2]+b[2])*.5;cnt++
          }
          if(cnt){linear[0]+=sx/cnt;linear[1]+=sy/cnt;linear[2]+=sz/cnt}
        }
        const center=verts.push(linear)-1
        const ring=[]
        for(let i=0;i<4;i++){
          ring.push(face[i])
          if(mids[i]>=0)ring.push(mids[i])
        }
        for(let i=0;i<ring.length;i++)result.push([ring[i],ring[(i+1)%ring.length],center])
      }
    }else if(splits===3){
      const [v0,v1,v2]=face,[m0,m1,m2]=mids
      result.push([v0,m0,m2],[m0,v1,m1],[m2,m1,v2],[m0,m1,m2])
    }else if(splits===1){
      const s=mids.findIndex(m=>m>=0)
      const v0=face[s],v1=face[(s+1)%3],v2=face[(s+2)%3],m0=mids[s]
      result.push([v0,m0,v2],[m0,v1,v2])
    }else{
      const u=mids.findIndex(m=>m<0)
      const v0=face[(u+1)%3],v1=face[(u+2)%3],v2=face[u]
      const m0=mids[(u+1)%3],m1=mids[(u+2)%3]
      result.push([m0,v1,m1])
      if(dist2(v0,m1)<dist2(m0,v2))result.push([v0,m0,m1],[v0,m1,v2])
      else result.push([v0,m0,v2],[m0,m1,v2])
    }
  }
  return result
}

// Add targeted local subdivisions to the distal pads and periungual
// nail beds before roundPad and shapePlate sculpt them.
function detailPads(verts,faces){
  const distal=v=>pads.some(([tip,,,rx],t)=>v[t+3]>.99&&v[0]>tip-rx*1.84)
  faces=refineSurface(verts,faces,(p,q)=>
    (distal(p)||distal(q))&&Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>=.078)
  // Second pass focused tightly on the dorsal nail beds and periungual
  // folds so the 0.4 mm nail sulci carve smoothly with zero sawtooth.
  const nailZone=v=>pads.some(([tip,cy,,rx,ry],t)=>
    v[t+3]>.99&&v[0]>tip-rx*(t===0?1.15:1.52)&&v[1]>cy-.08*ry)
  faces=refineSurface(verts,faces,(p,q)=>
    (nailZone(p)||nailZone(q))&&Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>=.046)
  return faces
}

// Post-subdivision high-definition anatomical relief evaluated on the
// refined foot mesh (un-extended frame, before forefootVolume/extendFoot).
// Every feature uses smooth C2 Gaussian/smoothstep envelopes so normals
// remain clean and all stocking/arch/heel invariants stay intact.
function sculptAnatomy(v){
  const [x,y,z]=v
  const az=Math.abs(z),side=Math.sign(z)

  // --- 1. Ankle, Achilles tendon, retromalleolar hollows & malleoli ---
  if(y>2.2&&y<15.5&&x<9.5){
    // Slender, graceful Achilles tendon cord running down the posterior midline
    // above the heel pad, fading before y<3.2 to preserve heel rounding.
    const achSpan=smooth((y-2.7)/3.55)*smooth((15.2-y)/4.7)
    const posterior=smooth((-x-1.5)/1.2)
    // Width tapers gently at the narrowest ankle waist (y~6.8) and fans
    // softly toward the calcaneal insertion and calf gastrocnemius.
    const cordW=.79+.42*bell((y-3.8)/2.4)+.3*smooth((y-9.5)/4.4)
    const cord=achSpan*posterior*bell((z+.04)/cordW)
    v[0]-=.079*cord

    // Bilateral retromalleolar fossae (gentle feminine hollows flanking the
    // Achilles between tendon and each malleolus). Slightly lower laterally.
    const lat=side<0
    const hollowY=lat?6.35:7.25
    const hollowX=lat?-1.65:-1.38
    const hollow=smooth((az-.56)/.78)*smooth((2.75-az)/1.05)
      *bell((x-hollowX)/1.48)*bell((y-hollowY)/3.04)*smooth((y-2.95)/2.88)
    v[2]-=side*(lat?.088:.072)*hollow
    v[0]+=.038*hollow*smooth((-x-.7)/1.2)

    // Asymmetric teardrop malleoli: medial higher & gently rounded (base cage
    // already carries medial fullness); lateral lower, posterior & sleeker.
    const mx=x-(lat?.02:1.12)
    const my=y-(lat?6.65:8.05)
    const ridgeX=mx+(lat?.16:.11)*my
    const bone=bell(ridgeX/(lat?1.12:1.24))*bell(my/(lat?1.36:1.3))
      *smooth((az-1.55)/.88)
    v[2]+=side*(lat?.108:.062)*bone
    // Subtle bony shaft crest ascending smoothly into the fibula/tibia.
    const shaft=bell((mx+(lat?.22:.14)*my)/(lat?.85:.98))
      *smooth((my-.2)/1.5)*smooth((5.4-my)/2.8)*smooth((az-1.35)/.88)
    v[2]+=side*(lat?.055:.035)*shaft

    // Soft submalleolar channels: subtle diagonal sinus tarsi depression
    // anterior-inferior to lateral malleolus; gentle medial arch transition.
    if(lat){
      const sinus=bell((x-2.65+.25*(y-4.2))/1.75)*bell((y-4.35)/1.45)*smooth((-z-1.65)/.95)
      v[2]+=.048*sinus
      v[1]-=.012*sinus
      // Soft extensor digitorum brevis (EDB) cushion anterior to sinus tarsi.
      const edb=bell((x-6.05)/2.35)*bell((y-3.25)/1.55)*smooth((-z-1.85)/1.05)
      v[2]-=.058*edb
      v[1]+=.028*edb
    }else{
      const subMed=bell((x-1.65)/1.65)*bell((y-5.55)/1.25)*smooth((z-1.65)/.9)
      v[2]-=.058*subMed
      // Subtle navicular tuberosity accent on the upper medial instep border.
      const nav=bell((x-5.45)/1.65)*bell((y-3.65)/1.05)*smooth((z-1.85)/.9)
      v[2]+=.048*nav
    }

    // Anterior tibial crest & tibialis anterior tendon sweeping obliquely
    // across the front of the ankle toward the medial cuneiform.
    const tFrac=smooth((10.8-y)/6.8)
    const taZ=.48+1.52*tFrac
    const taX=3.65+4.45*tFrac
    const taAlong=smooth((y-3.8)/1.45)*smooth((12.8-y)/2.6)
      *smooth((x-1.5)/1.8)*smooth((9.8-x)/2.2)
    const taDist=(z-taZ)/.84
    const ta=taAlong*bell(taDist)*bell((x-taX)/2.7)
    v[0]+=.046*ta
    v[1]+=.050*ta
    // Very gentle lateral anterior ankle hollow next to tibialis anterior.
    const antHollow=taAlong*bell((z+.58)/.98)*bell((x-4.2)/1.8)*bell((y-6.9)/2.1)
    v[0]-=.036*antHollow
    v[1]-=.028*antHollow
  }

  // --- 2. Dorsal extensor tendons (EHL + EDL slips) & lateral border ---
  if(x>3.6&&x<17.2&&y>1.3&&y<6.8){
    const dorsalMask=smooth((y-1.7)/1.25)*smooth((x-3.8)/3.4)
    if(dorsalMask>0){
      // Soft, graceful subcutaneous extensor tendons at rest (tighten further
      // dynamically in toes.js when toes lift). Hallux EHL first, then EDL 2-5.
      const tendons=[
        [.86, 2.38,.046,.49,15.85],
        [.22,  .56,.038,.40,16.10],
        [-.10,-.82,.033,.39,15.60],
        [-.36,-2.06,.027,.37,14.78],
        [-.64,-3.18,.019,.35,13.85]
      ]
      let lift=0
      for(const [za,zb,amp,w,hx] of tendons){
        const u=min(1,max(0,(x-4.5)/(hx-4.5)))
        const zLine=za+(zb-za)*u
        const span=smooth((x-4.2)/3.5)*smooth((hx+1.05-x)/2.35)
        const d=(z-zLine)/w
        lift+=amp*span*(bell(d)-.07*bell((Math.abs(d)-1.55)/.95))
      }
      v[1]+=dorsalMask*lift
    }
  }

  // Subtle 5th metatarsal styloid tuberosity with a smooth vertical
  // transition along the lateral border (no sharp lower-lateral ridge).
  if(x>4.5&&x<13.8&&y<3.8&&z<-2.0){
    const styloid=bell((x-8.95)/1.85)*bell((y-2.05)/1.35)*smooth((-z-2.55)/1.0)
    v[2]-=.044*styloid
  }

  // A continuous lower outside edge, with a longer, softer return from
  // the inner heel to the arch. Keep the centre of support untouched.
  if(x>0&&x<13&&y<3.4){
    const sole=smooth((3.4-y)/1.9)*smooth(x/2.4)*smooth((13-x)/2.4)
    const border=smooth((-z-.65)/1.9)
    v[1]-=sole*(.109*border*bell((x-5.4)/3.86)
      +.094*smooth((z-1.1)/1.35)*bell((x-3.3)/2.31))
    v[2]-=.085*sole*border*bell((x-4.68)/2.69)
  }

  // --- 3. Plantar ball cushion & sub-digital sulcus (toe-root furrow) ---
  if(x>11.5&&x<18.4&&y<1.55&&v[10]===0){
    const soleMask=(1-smooth((y-.55)/.82))*smooth((x-11.5)/1.65)*smooth((18.4-x)/.88)
    // Lush metatarsal ball cushion (fullest under 1st MT sesamoid pad).
    const ballX=14.1+.22*z
    const ball=soleMask*bell((x-ballX)/1.96)*smooth((3.8-Math.abs(z+.15))/1.25)
    const sesamoid=1+.35*smooth((z-.6)/1.6)
    v[1]-=.103*ball*sesamoid
    // Clean anatomical sub-digital plantar sulcus separating ball from toes.
    const sulcusX=16.52+.31*z-.032*z*z
    const sulcus=soleMask*bell((x-sulcusX)/.62)*smooth((3.85-Math.abs(z+.2))/1.0)
    v[1]+=.046*sulcus
  }

  // --- 4. Refined toe phalanx rhythm, hallux medial waist, 5th toe underside & distal pulp ---
  if(x>14.2&&v[10]===0){
    for(let t=0;t<5;t++){
      const w=v[3+t]
      if(w<.5)continue
      const [root,end,axis,,height]=landmarks[t]
      const f=(x-root)/(end-root)
      if(f<-.05||f>1.12)continue
      const mask=w*smooth((f+.02)/.14)
      const plantar=1-smooth((y-height+.35)/.88)
      const dorsal=smooth((y-height+.05)/.72)

      // Delicate plantar waist under each DIP/proximal shaft so the fleshy
      // distal pulp reads as a distinct cushion without affecting dorsal arc.
      if(t>=1&&t<=3){
        const dipWaist=mask*plantar*bell((f-.56)/.14)*smooth((.76-f)/.14)
        v[1]+=.048*dipWaist
      }

      // Hallux: graceful medial shaft waist + subtle IP contour + softer
      // pre-nail dorsal transition + gently rounded forward-plantar pulp.
      if(t===4){
        const med=smooth((z-axis-.2)/.75)
        v[2]-=mask*med*.048*bell((f-.32)/.14)
        v[2]+=mask*med*.024*bell((f-.56)/.11)
        // Subtle anatomical dip right behind the proximal nail fold.
        v[1]-=mask*dorsal*.018*bell((f-.56)/.09)
        // Gently contour the front-plantar hallux pulp for a softer teardrop
        // profile without extending the tip past its anatomical length.
        const pulpFront=mask*smooth((f-.78)/.16)*bell((y-.92)/.44)
        v[0]+=.012*pulpFront
        v[1]-=.02*mask*plantar*bell((f-.84)/.12)
      }

      // Little toe: fill the abrupt plantar scoop behind the pad and restore
      // a smooth, natural dorsal arc over the proximal-to-mid shaft.
      if(t===0){
        const underFill=mask*plantar*bell((f-.34)/.26)*smooth((f-.08)/.18)
        v[1]-=.055*underFill
        const arcLift=mask*dorsal*bell((f-.44)/.19)*smooth((.72-f)/.16)
        v[1]+=.026*arcLift
      }
    }
  }
}
// Uniform curvature-preserving quad refinement across the entire foot
// and lower ankle (below y=15.5) so there are zero transition seams across
// the anterior shin, malleoli, or lateral border, while leaving the
// already-dense distal pads and nail plates untouched.
function detailFoot(verts,faces){
  return refineSurface(verts,faces,(p,q)=>{
    if(p[10]>0||q[10]>0)return false
    if(min(p[1],q[1])>15.5)return false
    return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>=.155
  },true)
}

function subdivide(){
  const leg=extendLeg(data)
  let faces=leg.quads
  let verts=leg.points.map(([x,y,z,t])=>{
    const p=[...relax(x,y,z,t),0,0,0,0,0]
    if(t>=0)p[t+3]=1
    return p
  })
  // Catmull-Clark applied to both position and rig attributes.
  for(let pass=0;pass<2;pass++){
    const links=new Map(),adj=verts.map(()=>({faces:[],mid:[]}))
    const centers=faces.map(face=>average(face.map(i=>verts[i])))
    const edges=faces.map((face,f)=>face.map((a,i)=>{
      const b=face[(i+1)%face.length],key=min(a,b)*verts.length+max(a,b)
      if(!links.has(key)){
        const mid=average([verts[a],verts[b]])
        links.set(key,{a,b,mid,faces:[]})
        adj[a].mid.push(mid);adj[b].mid.push(mid)
      }
      const link=links.get(key)
      link.faces.push(centers[f]);adj[a].faces.push(centers[f])
      return link
    }))
    const next=verts.map((v,i)=>{
      const {faces,mid}=adj[i],n=faces.length
      if(n!==mid.length)return v
      const F=average(faces),R=average(mid)
      return v.map((x,k)=>(F[k]+2*R[k]+(n-3)*x)/n)
    })
    for(const e of links.values()){
      e.id=next.push(e.faces.length===2?average([verts[e.a],verts[e.b],...e.faces]):e.mid)-1
    }
    const quads=[]
    faces.forEach((face,f)=>{
      const center=next.push(centers[f])-1
      face.forEach((a,i)=>quads.push([a,edges[f][i].id,center,edges[f][(i+face.length-1)%face.length].id]))
    })
    verts=next;faces=quads
  }
  for(const v of verts)refine(v)
  // Smooth the root transition and diffuse weights around the webs.
  const web=([x,,z])=>x<11.5?0:smooth((18.3+.54*z-x)/1.9)
  relaxRegion(verts,faces,web,12,()=>.48,true)
  faces=detailPads(verts,faces)
  // Fit each nail to its pad, then protect the nail bed during smoothing.
  for(const v of verts){
    v.push(0,0,0)
    roundPad(v)
    silhouette(v)
  }
  // Carry the relaxed curve through the shared skin at the toe roots.
  // Work across the dorsal web only, away from the toe pads and nails.
  const roots=v=>{
    const [x,y,z]=v
    const distance=Math.abs(x-17.99-.41*z)
    if(distance>=1.66||v[10]>0)return 0
    return smooth(1-distance/1.66)*smooth((y-1.14)/.81)
      *smooth((z+3.96)/.78)*smooth((2.21-z)/.79)
  }
  relaxRegion(verts,faces,roots,28,()=>.46)
  // Round the outer ankle and the crest of the instep. Fade out before
  // the plantar contact patch and the webs so their positions stay fixed.
  const instep=([x,y])=>smooth((y-1.55)/2.7)*smooth((16-y)/5)*smooth((15.3-x)/3.9)
  relaxRegion(verts,faces,instep,10,pass=>pass%2 ? -.32 : .54)
  for(const v of verts)heelPad(v)
  const rear=([x,y])=>smooth((1.5-x)/3.4)*smooth((14.8-y)/4.1)*smooth((y-.18)/.91)
  relaxRegion(verts,faces,rear,12,()=>.42)
  blendWebs(verts,faces)
  softenShoulders(verts,faces)
  for(const v of verts)lateralProfile(v)
  // Blend the raised shoulders into the shared dorsal surface. Keep
  // the underside, the fifth toe silhouette and the nail beds fixed.
  const dorsal=v=>{
    const [x,y,z]=v
    if(x<14||x>19.3||y<1.5||z< -3.1||z>2.1||v[10]>0)return 0
    return smooth((y-1.5)/.56)*smooth((z+3.1)/.39)*smooth((2.1-z)/.61)
      *bell((x-17.24-.27*z)/.97)
  }
  relaxRegion(verts,faces,dorsal,31,()=>.49)
  for(const v of verts)settleToes(v)
  // Alternating smoothing and inflation (Taubin filter) softens the
  // shoulders of the pads without shrinking the tips or moving the nails.
  const skin=v=>smooth((v[0]-14.5-.48*v[2])/2.26)*(1-smooth(v[10]/.44))
  relaxRegion(verts,faces,skin,12,pass=>pass%2 ? -.445 : .52)
  faces=detailFoot(verts,faces)
  for(const v of verts)sculptAnatomy(v)
  // Two gentle volume-preserving Taubin passes polish the sculpted
  // anatomical transitions while keeping nail plates locked.
  const polishMask=v=>v[10]>0?0:smooth((16-v[1])/2.5)
  relaxRegion(verts,faces,polishMask,4,pass=>pass%2 ? -.24 : .25)
  for(const v of verts){
    forefootVolume(v)
    v[0]=extendFoot(v[0])
  }
  return {verts,faces}
}


let cache
export function sculpt(){
  if(!cache)cache=subdivide()
  return cache
}
