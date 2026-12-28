import {N,H} from '../hosiery-study/form.js'

// The cloth has only 56 wales around each ring. Smooth the light field across
// the UV join, leaving the mesh, its silhouette and the normals used for the
// physical response untouched. Suppress this filter near open edges.
const stride=3*(N+1)
const across=new Float32Array(stride*H)
export function finishNormals(g){
  if(g.userData.facesPerTriangle)return // interpolated from the filtered base grid
  const {normal,deformation}=g.attributes
  if(!g.attributes.brush)g.setAttribute('brush',normal.clone())
  const attr=g.attributes.brush
  if(attr.sourceVersion===normal.version)return
  attr.sourceVersion=normal.version
  const src=normal.array,dst=attr.array
  for(let j=0;j<H;j++){
    for(let i=0;i<N;i++){
      const k=j*stride+i*3
      const a=i?k-3:k+3*(N-1),b=k+3
      const c=i>1?k-6:k+3*(N-2),d=i<N-1?k+6:k-3*(N-2)
      for(let n=0;n<3;n++){
        across[k+n]=.36*src[k+n]+.24*(src[a+n]+src[b+n])+.08*(src[c+n]+src[d+n])
      }
    }
  }
  for(let j=0;j<H;j++){
    const row=j*stride
    for(let k=row;k<row+N*3;k+=3){
      const a=j>0?k-stride:k,b=j<H-1?k+stride:k
      const c=j>1?k-2*stride:a,d=j<H-2?k+2*stride:b
      const s=deformation.array
      const blend=Math.max(0,1-2*s[k+1]-s[k]) * Math.min(1,j*.24)
      for(let n=0;n<3;n++){
        const smooth=.32*across[k+n]+.24*(across[a+n]+across[b+n])+.1*(across[c+n]+across[d+n])
        dst[k+n]=src[k+n]+blend*(smooth-src[k+n])
      }
    }
    dst.copyWithin(row+3*N,row,row+3)
  }
  attr.needsUpdate=true
}

// Use the direction of the woven yarn for the soft sheen. A steadier
// highlight follows the broad bend of the instep over the smaller wrinkles.
export const luster=`
vec3 luster(vec3 N,float y,float phase,float cap,float cup){
  vec3 W=normalize(threadDir-N*dot(threadDir,N)+vec3(.00001));
  vec3 U=cross(N,W);
  vec3 H=normalize(vec3(-.4,.41,1.));
  float x=dot(H,U);
  float face=smoothstep(.48,.94,dot(N,H));
  float ankle=bell((y-46.)/8.);
  float lengthwise=.97*bell((y-24.)/10.2)+.82*bell((y-70.)/12.)
                  +.94*bell((y-97.)/10.)+.92*bell((y-123.)/9.);
  vec2 radial=vec2(sin(phase),cos(phase));
  float foot=1.-smoothstep(38.,54.,y);
  float along=dot(sweep,radial);
  float crossKey=dot(sweep,vec2(-radial.y,radial.x));
  float path=crossKey+.043*sin(.235*y+phase);
  float across=mix(x+.017*sin(y*.34+phase),path,foot);
  float key=lengthwise*face*mix(1.,smoothstep(.13,.61,along),foot);
  float stroke=bell(across*6.9)*key;
  float silk=.101*bell(x*4.6)*face+.089*band(.24,stroke)+.109*band(.50,stroke);
  float streak=bell((across-.029)*17.)*key*(1.-.71*bell((y-23.)/1.18));
  float echo=bell((across+.133)*46.)*key*bell((y-28.)/4.8);
  silk+=.30*band(.514,streak)+.23*band(.44,echo);
  float pin=bell((y-17.4)/1.48)+bell((y-32.4)/1.7)+bell((y-87.)/2.1);
  silk+=.39*band(.66,pin*bell((across-.121)*37.)*face);
  silk*=1.-.69*cap-.42*cup-.47*ankle;
  vec3 edgeLight=normalize(vec3(.97,.18,.22));
  float rim=dot(N,edgeLight);
  float gold=dot(N,normalize(vec3(-.95,.16,.27)));
  vec3 bounce=vec3(.41,.49,.86)*(.38*band(.84,rim)+.33*band(.962,rim))*(.75+.24*cos(.22*y+phase));
  bounce+=vec3(1.,.60,.57)*(.12*band(.83,gold)+.21*band(.962,gold));
  return vec3(1.,.9,1.)*silk+bounce;
}
`

// Sub-pixel loops average to their base dye. Keep the repeat integral
// around the stocking and attach it to yarn coordinates, never the camera.
export const weave=`
float filament(vec2 uv,float cap,float stretch){
  vec2 grid=uv*vec2(332.,5.65);
  vec2 pixel=max(abs(dFdx(grid)),abs(dFdy(grid)));
  float yarn=1.-smoothstep(.12,.475,pixel.x);
  float stitch=yarn*(1.-smoothstep(.09,.41,pixel.y));
  float arc=cos(TAU*grid.x);
  float rib=.5+.5*arc;
  float loop=cos(TAU*grid.y+1.45*arc);
  float sheen=cos(TAU*grid.x+.78*sin(TAU*grid.y));
  return (.76+.24*cap)*(1.-.38*stretch)*
    (yarn*.029*(rib-.5)+stitch*(.008*loop+.007*sheen));
}

// The narrow ink and glint live inside the broader displaced surface.
// Filter both when the width of a crease drops below a pixel.
vec3 pleat(vec3 d,vec3 weight,float gloss){
  vec3 aa=min(fwidth(d),vec3(2.));
  vec3 visible=weight/(1.+aa*aa*3.);
  vec3 a=(d+.17)/(.24+aa*.45);
  vec3 b=(d-.23)/(.21+aa*.45);
  float dark=dot(visible,exp(-a*a));
  float edge=dot(visible,exp(-b*b));
  return vec3(.17,.165,.196)*edge*(.34+.83*gloss)-vec3(.142,.137,.109)*dark;
}
`
