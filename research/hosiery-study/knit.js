import * as T from 'three'
import {cuffRow,bandRows} from './leg.js'

// A repeat of 16 courses and wales. Bake the loop crossings, filament
// highlights and tiny variations in yarn gauge once, then let the mip
// chain integrate sub-pixel threads as the camera moves away.
let yarn
export function yarnMap(){
  if(yarn)return yarn
  const size=512,data=new Uint8Array(size*size*4)
  const {sin,cos,abs,floor,min,max,PI}=Math
  const random=(i,j)=>{
    const x=sin((i&15)*37.39+(j&15)*115.97)*4571.328
    return x-floor(x)
  }
  const byte=v=>Math.round(255*min(1,max(0,v)))
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=(i+.5)/32,v=(j+.5)/32
    const col=floor(u),row=floor(v)
    const x=u-col-.5,y=v-row
    const gauge=random(col,row)
    const twist=random(col,0)
    // The legs of the loop narrow at the crossing, then spread to
    // wrap the crown of the stitch in the previous course.
    const phase=2*PI*(y-.12)
    const arm=.229-.102*cos(phase)+.034*(gauge-.5)
    const width=.083+.033*twist+.017*gauge
    const dist=(abs(x)-arm)/width
    const stem=max(0,1.12-dist*dist)
    const crown=(Math.hypot(x*1.05,(y-.66)*.88)-.288)/width
    const loop=max(0,1-crown*crown)*min(1,max(0,(y-.54)*5))
    const fiber=sin(15*dist+9*v+2*PI*twist)
    const shine=max(0,1-abs(dist+.32))*(.54+.4*sin(phase+.6))+.63*loop
    const k=(j*size+i)*4
    data[k]=byte(.93*max(Math.sqrt(stem),Math.sqrt(loop))+.06*fiber*stem)
    data[k+1]=byte(.69*shine+.15*fiber*stem+.19*random(i,j))
    data[k+2]=byte(.57*gauge+.25*twist+.18*random(0,row))
    data[k+3]=byte(random(i,j))
  }
  yarn=new T.DataTexture(data,size,size)
  yarn.wrapS=yarn.wrapT=T.RepeatWrapping
  yarn.magFilter=T.LinearFilter
  yarn.minFilter=T.LinearMipmapLinearFilter
  yarn.anisotropy=4
  yarn.generateMipmaps=yarn.needsUpdate=true
  return yarn
}

export const knitShader=()=>`
varying vec3 strain,threadDir;
uniform sampler2D yarn;
uniform float denier,gloss;
uniform vec3 dye;
const float TAU=6.283185307;
// Embroidered scallops and tiny five-petal motifs between two satin
// welts. Work in stitch space to preserve the repeat at the UV seam.
vec3 garter(float y,float grain){
  float x=st.x*16.;
  float wave=cos(TAU*x);
  float aa=max(.024,.54*fwidth(y));
  float top=1.-smoothstep(1.48-aa,1.48+aa,y);
  float scallop=y+.52*wave;
  float inside=1.-smoothstep(${bandRows}.0-aa,${bandRows}.0+aa,scallop);
  float bottom=smoothstep(8.79-aa,8.79+aa,scallop)*inside;
  vec2 q=vec2((fract(x+.5)-.5)*6.25,y-5.2);
  float r=length(q);
  float petal=cos(5.*atan(q.x,q.y));
  float bloom=1.-smoothstep(.94-aa,1.08+aa,r-.42*petal);
  float leaves=gauss((abs(q.y)-1.41-.88*wave)/.31);
  float vine=gauss((q.y-1.96*sin(TAU*x))/.155);
  float lace=max(leaves,bloom*(.42+.48*petal)+.73*vine);
  float trim=gauss((scallop-9.06)/.17)+gauss((y-1.96)/.145)+gauss((y-.3)/.16);
  float jacquard=inside*(.77+.16*grain+1.39*lace)+1.88*(top+bottom)+trim;
  return vec3(jacquard,trim*.73+lace*.37*inside,top+bottom);
}
vec4 nylon(){
  vec3 N=normalize(n);
  float theta=TAU*(st.x-.5);
  float facing=clamp(abs(N.z),.045,1.);
  float rim=strain.y;
  float pulled=max(0.,strain.x);
  float release=smoothstep(.01,.27,pulled);
  float heel=length(vec2((st.y-49.)/11.7,cos(theta)*1.39));
  float back=1.-smoothstep(-.3,.0,sin(theta));
  float cup=(1.-smoothstep(.94,1.01,heel))*back;
  float dart=gauss((heel-1.)/.029)*back;
  float toe=st.y+.75*sin(theta+1.)+.15*sin(3.*theta);
  float band=1.-smoothstep(8.21,8.54,toe);
  float seam=1.-smoothstep(.17,.53,st.y);
  float piping=gauss((toe-8.62)/.125)+.51*gauss((toe-9.08)/.09);

  // Compressed courses bunch at the bend. These creases straighten
  // under tension and affect the lighting as well as the transmittance.
  float gather=gauss((st.y-44.6)/6.6)*smoothstep(.24,.93,sin(theta))*(1.-release);
  gather*=.46+.19*sin(4.*theta+.32*st.y)+.09*cos(.91*st.y-5.*theta);
  float phase=st.y*1.83+1.24*sin(3.*theta)+.64*sin(.61*st.y+7.*theta);
  float ridge=sin(phase);
  float crease=gather*pow(.5+.5*ridge,5.);
  float fold=gather*cos(phase)*(.58+.42*ridge);
  vec2 stitch=vec2(st.x*256.,st.y*6.25+.44*ridge*gather);
  stitch.y+=.62*sin(2.*theta+.093*st.y)+.14*sin(6.*theta+.39*st.y);
  stitch.x+=.13*sin(.61*st.y+3.*theta)+.19*rim;
  vec4 loop=texture2D(yarn,stitch/16.);
  vec4 variation=texture2D(yarn,stitch*vec2(.02734375,.0098));
  float grain=loop.b-.5+.47*(variation.b-.5);
  vec3 cuff=garter(${cuffRow}.0-st.y,grain);
  float thread=loop.r-.36;
  float filament=loop.g-.16;
  float rib=texture2D(yarn,stitch*vec2(.03125,.0625)).r-.36;
  float density=.087+.84*pow(denier/30.,.76);
  float trim=.54*band+.39*cup+1.67*seam+.62*piping+.27*dart;
  float packedEdge=smoothstep(.62,1.,rim);
  float mass=(density+trim+cuff.x)*(1.+.14*grain+.49*thread+.11*rib+.21*crease);
  // Yarn builds up on the cut edge. Farther in, the open loops show
  // more of the skin. Use interpolated strain, never face normals.
  mass*=1.+1.07*packedEdge+.18*rim-.19*strain.z;
  mass/=pow(1.+pulled,1.16);
  float transmission=exp(-mass/pow(facing,.83));
  float opacity=clamp(1.-transmission,.028,.998);

  // The two axes of the knitted fabric follow the *deformed* surface.
  // A long reflection along the wales is crossed by finer yarn glints.
  vec3 W=normalize(threadDir-N*dot(N,threadDir)+vec3(.00000001));
  vec3 U=normalize(cross(N,W)+vec3(.00000001));
  vec3 H=normalize(vec3(-.39,.36,1.));
  float nh=abs(dot(N,H));
  float strip=exp(-42.*pow(abs(dot(H,U)),2.)-3.8*pow(abs(dot(H,W)),2.))*smoothstep(.44,.96,nh);
  float key=clamp(.41+.59*dot(N,normalize(vec3(-.46,.72,.81))),0.,1.);
  float broad=pow(nh,10.);
  float edge=pow(abs(dot(N,normalize(vec3(.84,.18,.46)))),15.);
  float backlight=pow(1.-facing,3.);
  float satin=.12*broad+.121*strip+.15*edge+.07*backlight;
  float glint=1.+filament*1.42+.29*grain+.22*thread+.23*fold;
  float spec=gloss*satin*glint*(1.-.54*band-.25*cup)*(1.-.55*packedEdge);
  vec3 coat=dye*(.34+.69*key+.06*grain)+vec3(.92,.948,1.)*spec;
  coat+=vec3(.95,.91,1.)*(cuff.y*(.069+.081*key)+.17*cuff.z*strip*gloss);
  coat+=.024*fold+.044*(loop.a-.5)+.016*grain;
  coat*=1.-.19*piping-.31*seam-.16*dart-.18*crease;
  return vec4(max(coat,vec3(.006)),opacity);
}`
