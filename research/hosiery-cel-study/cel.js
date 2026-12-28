import {finishNormals,luster,weave} from './knit-light.js'
import {embroideryShader} from './embroidery.js'
import {knotUV} from './ribbon.js'
import {hemHeight,cuffHeight,cuffRow,bandRows} from '../hosiery-study/leg.js'

// Work in the same display-space palette as the reference materials.
// Filter a painted boundary by its pixel footprint, including in long shots.
const paint=`
varying vec3 n;
float bell(float x){return exp(-x*x);}
float stepAA(float t,float x){
  float a=max(.0001,.65*fwidth(x));
  return smoothstep(t-a,t+a,x);
}
float stripe(float x,float w){
  return 1.-stepAA(w,abs(x));
}
float band(float t,float x){
  float a=.012+.62*fwidth(x);
  return smoothstep(t-a,t+a,x);
}
const vec3 light=vec3(-.54,.68,.49);
const vec3 ink=vec3(.153,.111,.225);
`

// A second, expanded back face produces a tapered contour in screen pixels.
// It shares the live index buffer, so a missing patch cannot leave a solid halo.
function outline(T,mesh,width,tint,order){
  const material=new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,
    uniforms:{width,tint:{value:new T.Vector3(...tint)}},
    vertexShader:`
      uniform vec2 width;
      varying float weight;
      void main(){
        vec3 N=normalize(normalMatrix*normal);
        weight=.86+.33*N.x-.29*N.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.xy+=width*weight*N.xy;
        gl_Position.z+=.00006;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float weight;
      void main(){gl_FragColor=vec4(tint+vec3(.27,.097,.12)*(1.-smoothstep(.42,.96,weight)),min(1.,weight+.29));}`
  })
  const stroke=new T.Mesh(mesh.geometry,material)
  stroke.frustumCulled=false
  stroke.renderOrder=order
  mesh.add(stroke)
  return stroke
}

const skin=paint+`
varying vec3 local,world;
varying vec4 toe;
varying float contact;
uniform vec3 hemLift;
uniform bool standing,polish;
uniform mat4 projection;
uniform sampler2D map;
void main(){
  vec3 N=normalize(n);
  vec3 uvw=(projection*vec4(world,1.)).xyz*.5+.5;
  vec4 sh=texture2D(map,uvw.xy);
  float occlusion=sh.g*smoothstep(-.0004,.0004,uvw.z-sh.r-sh.b/255.);
  // The projected map can catch the other leg. Fade it at the top welt.
  occlusion*=1.-smoothstep(${cuffHeight},${(cuffHeight+.5).toFixed(1)},local.y);
  float k=dot(N,light)-.095*occlusion;
  float soft=1.-smoothstep(6.,10.,local.y);
  float root=1.-smoothstep(-.05,.66,toe.x);
  float roll=smoothstep(.0,.64,N.z);
  k+=soft*(.135+.17*root+.118*smoothstep(12.8,16.4,local.x))*roll;
  float warmth=.35*bell((local.y-7.)/2.)+.5*bell((local.y-47.)/3.)+.68*smoothstep(.04,.91,toe.x);
  vec3 albedo=mix(vec3(1.,.91,.848),vec3(1.,.664,.624),warmth);
  vec3 c=mix(vec3(.76,.416,.484),vec3(.93,.635,.608),band(-.31,k));
  float lit=mix(band(.18,k),smoothstep(-.05,.37,k),soft*.57);
  c=min(vec3(.992),mix(c,albedo,lit)+.033*k);
  c+=vec3(.018,-.08,-.04)*bell((toe.x-.2)/.24)*soft;
  c+=vec3(.01,-.06,-.022)*bell((local.y-2.2)/1.5)*bell((local.x+.8)/2.9);
  c+=vec3(.026,.046,.05)*band(.968,dot(N,light));
  c=mix(c,vec3(.92,.786,.752),.52*occlusion);
  c-=vec3(.08,.08,.03)*occlusion;
  if(standing){
    float drop=mix(hemLift.y,hemLift.x,smoothstep(-7.,5.,local.x));
    drop=mix(drop,hemLift.z,smoothstep(5.,12.,-local.z));
    c-=vec3(.13,.22,.18)*band(${hemHeight-5}+.24*local.z,local.y-drop);
    c*=.74+.26*smoothstep(0.,.5,local.y);
  }
  // Short rounded nail beds. The crescent and two glints are in plate space.
  vec2 a=toe.zw*vec2(1.23,1.15);
  float radius=pow(max(.000001,dot(abs(a),a*a)),1./3.);
  float d=clamp(min(1.-radius,(contact-.5)*.68+.17),-.48,.48);
  float aa=min(.08,.57*fwidth(d));
  vec3 enamel=mix(vec3(.96,.524,.568),vec3(1.,.805,.777),smoothstep(-.85,1.,a.x-.42*a.y));
  enamel*=.79+.21*lit;
  enamel+=vec3(.001,.067,.073)*(1.-band(-.63,a.x+.53*a.y*a.y));
  if(polish)enamel=vec3(.62,.086,.216)+vec3(.3,.13,.14)*lit;
  float glint=length((a-vec2(-.26,.37))*vec2(3.,9.));
  float dotLight=length((a-vec2(.22,.34))*vec2(12.,14.));
  enamel+=vec3(.42,.38,.39)*(2.-stepAA(1.,glint)-stepAA(1.,dotLight));
  enamel+=vec3(.15,.10,.085)*band(.75,a.x+.09*a.y*a.y);
  vec3 fold=mix(vec3(.72,.30,.34),c,.40+.35*lit);
  c=mix(c,fold,smoothstep(-.049-aa,-.038+aa,d));
  c=mix(c,enamel,smoothstep(-.007-aa,.008+aa,d));
  float blush=smoothstep(.46,.98,toe.x);
  c=mix(c,vec3(.773,.338,.381),(.34+.21*blush)*(1.-smoothstep(.04,.43,N.z)));
  // A short crease at the joint, tapering out before the sides and nail.
  float hinge=bell(toe.y*6.9)*blush*smoothstep(.48,.86,N.z);
  c+=vec3(.012,-.041,-.032)*hinge;
  c+=vec3(.021,.050,.041)*hinge*stripe(toe.y+.034,.018);
  gl_FragColor=vec4(clamp(c*vec3(.94,.90,.92),vec3(.0),vec3(1.)),1.);
}
`

const silk=paint+`
varying vec2 st,sweep;
varying vec3 strain,threadDir,local;
varying float contactRoll;
varying vec3 drape,distanceToFold,foldLoad;
uniform vec3 dye;
uniform float denier,gloss;
uniform bool embroidery,planted,pin;
const float TAU=6.283185307;
${embroideryShader}
${luster}
${weave}
void main(){
  vec3 N=normalize(n);
  float f=abs(N.z);
  float lit=dot(N,light);
  float y=st.y;
  float phase=(st.x-.5)*TAU;
  float toe=y+.71*sin(phase+1.)+.16*sin(3.*phase);
  float hemLight=stripe(toe-8.62,.043);
  float seamTick=stripe(toe-8.83,.069)*stripe(sin(phase*48.),.68);
  float cap=1.-stepAA(8.25,toe);
  float seam=stripe(toe-8.36,.069)+.34*stripe(toe-9.02,.046);
  float heel=length(vec2((y-49.)/11.7,cos(phase)*1.39));
  float heelCup=(1.-stepAA(1.,heel))*(1.-stepAA(0.,sin(phase)));
  float pull=max(0.,strain.x);
  float taut=smoothstep(.008,.28,drape.x+.56*pull);
  float packedYarn=smoothstep(.01,.24,-drape.x);
  float ridge=drape.y,slope=drape.z;
  float lip=smoothstep(.49,.94,strain.y);
  float pale=smoothstep(.5,.9,dye.r);
  float ankle=bell((y-46.)/9.);
  float shadow=1.-mix(band(.27,lit),smoothstep(-.21,.38,lit),.22+.48*ankle);
  float edge=1.-smoothstep(.06,.56,f);
  vec3 deep=dye*.59+vec3(.019,.012,.064);
  vec3 mid=dye*.67+vec3(.074,.081,.163);
  vec3 c=mix(deep,mid,1.-shadow);
  c+=vec3(.039,.029,.067)*lit;
  c+=vec3(.073,.041,.086)*band(.72,lit)*(1.-.72*cap);
  c=mix(c,deep*.59,.69*edge);
  // Warm bounce on the sides of the heel and the forefoot meets a cool rim.
  float bounce=bell((local.y-1.28)/1.05)*smoothstep(.06,.63,f);
  c+=vec3(.16,.056,.079)*bounce;
  c+=gloss*luster(N,y,phase,cap,heelCup)*(1.-.67*cap)*(1.-.43*ridge);
  // Fine parallel hatching fades away once the strokes are subpixel.
  float hatch=phase*17.+y*1.37;
  float hatchFade=1.-smoothstep(.135,.39,fwidth(hatch));
  float pencil=bell((lit-.18)/.119)*hatchFade*(1.-smoothstep(.08,.18,abs(fract(hatch)-.5)));
  c-=vec3(.049,.046,.052)*pencil*smoothstep(6.,16.,y);
  // Two shallow pleats taper into the instep and open up under tension.
  float u=cos(phase);
  float compression=smoothstep(.59,.92,sin(phase))*(1.-smoothstep(.01,.19,pull));
  float crease=y-44.1-2.2*u*u+1.7*u;
  float shadowFold=bell((u-.16)*2.7)*stripe(crease,.114)+bell((u+.27)*3.3)*stripe(crease-1.79,.16);
  float edgeFold=bell((u-.16)*2.7)*stripe(crease+.29,.14)+bell((u+.27)*3.3)*stripe(crease-1.47,.18);
  c+=compression*(.102*edgeFold-.13*shadowFold);
  c+=vec3(.18,.146,.199)*gloss*(.54*hemLight+seamTick)*smoothstep(.28,.83,lit);
  c+=gloss*vec3(.104,.095,.12)*bell((toe-8.43)/.27)*smoothstep(.45,.78,f);
  float tip=bell((y-6.)/2.8)*max(0.,lit);
  c+=vec3(.091,.071,.11)*tip;
  c+=vec3(.49,.32,.31)*band(.955,dot(N,normalize(vec3(-.94,.12,.23))))*gloss*.76;
  c=mix(c,ink,.48*lip);
  c*=1.-(.18-.065*pale)*cap-.094*heelCup-.28*seam;
  c+=pale*vec3(.027,.004,.048)*shadow;
  // Warm light on the convex pads and a cooler half-tone in the spans
  // between them. Both travel with the live contact surface.
  float pad=max(0.,contactRoll);
  float hollow=max(0.,-contactRoll);
  c+=pad*vec3(.093,.076,.061)*(.38+.62*smoothstep(.09,.84,lit));
  c-=hollow*vec3(.104,.093,.072);
  float crown=pad*dot(N,normalize(vec3(-.17,.39,.93)));
  c+=vec3(.139,.128,.114)*gloss*smoothstep(.36,.72,crown)*bell((y-4.1)/2.23);
  // A second, pearly glint on the yarn as it turns over the toe pads.
  // It narrows under stretch. The deeper knit is cooler in the shadow
  // of the doubled yarn, warmer over the taut face of the joint.
  float dorsal=smoothstep(.0,.65,sin(phase));
  float fore=dorsal*(1.-smoothstep(10.,26.,y))*smoothstep(.1,.7,f);
  float flash=dot(N,normalize(vec3(-.33,.24,.934)));
  float silkBand=bell((flash-.932)*mix(12.,20.,taut));
  float scatter=(.6+.4*lit)*fore;
  float shine=cap*(.33+.67*pad)*silkBand;
  c+=pale*vec3(.073,.069,.06)*scatter;
  c+=vec3(.155,.153,.168)*gloss*fore*shine*(.59+.52*taut);
  float roll=y-3.78+.66*cos(phase)-.74*taut+1.15*(1.-flash);
  float fleck=pad*bell(roll*2.14)*smoothstep(.71,.94,flash);
  c+=vec3(.099,.092,.126)*fore*gloss*(.52*fleck+smoothstep(.39,.85,fleck));
  c+=vec3(.046,.007,-.009)*taut-vec3(.07,.059,.027)*packedYarn;
  float bright=smoothstep(.04,.83,-slope);
  float shade=smoothstep(.025,.94,slope);
  c+=vec3(.041,.038,.048)*bright-vec3(.063,.058,.038)*shade;
  c+=pleat(distanceToFold,foldLoad,gloss);
  float knitLight=filament(st,cap,taut);
  c+=knitLight*(.67+.54*pale+.39*gloss);
  float density=.28+1.26*pow(denier/30.,.81);
  float mass=density*(1.+.48*shadow+.96*edge+.55*cap+.38*heelCup)+.83*seam+1.27*lip;
  mass*=1.+.25*packedYarn+.29*ridge-.065*fore+knitLight;
  float alpha=1.-exp(-mass/(1.+pull+.48*taut));
  c=mix(c,vec3(.109,.096,.18),.48*(1.-smoothstep(.03,.23,f))*(1.-.55*pale));
  if(planted)c*=.78+.22*smoothstep(.0,.65,local.y);

  // Scalloped binding, with the motif repeated an integral number of times.
  float x=st.x*16.;
  float h=${cuffRow}.0-y;
  float hem=h+.55*cos(TAU*x);
  float cuff=1.-stepAA(${bandRows}.0,hem);
  float trim=stripe(hem-9.37,.54)+stripe(h-1.,.92);
  float thread=stripe(h-2.54,.098)+stripe(hem-8.31,.105);
  vec2 q=vec2((fract(x+.5)-.5)*6.3,h-5.43);
  float lace=flower(q*.55,.32)*stepAA(.23,length(q))+star(vec2((abs(q.x)-3.13)*.88,q.y*.63));
  lace+=.69*stripe(abs(q.y)-1.82-.52*cos(TAU*x),.083);
  vec3 threadColor=mix(vec3(1.,.744,.744),vec3(.557,.293,.441),pale);
  c=mix(c,deep,cuff*.49+trim*.45);
  c=mix(c,threadColor,(.69*lace+.65*thread)*cuff);
  alpha=mix(alpha,.95,cuff);

  // Correct the oblique knit rows to keep the flowers round on the ankle.
  vec2 p=vec2((st.x-.859)*18.9,(y-57.8)*.44);
  p.y-=.64*p.x;
  if(pin){
    // Close contact under the knot, diffusing towards the turned loops.
    vec2 b=(st-vec2(${knotUV[0]},${knotUV[1]}.))*vec2(18.3,.39);
    b.y-=.45*b.x+.14*abs(b.x);
    float under=bell(b.x/1.38)*bell((b.y+.25)/.68);
    c*=1.-.62*under;
    alpha=mix(alpha,1.,.63*under);
  }
  if(embroidery){
    vec4 motif=detail(p,threadColor);
    motif.a*=1.-smoothstep(3.3,4.,length(p));
    c=mix(c,motif.rgb,motif.a*.98);
    alpha=mix(alpha,1.,motif.a);
  }
  // Roll off the bright yarn before blending, so layered glints keep
  // their shape instead of clipping to the same white.
  vec3 highlights=max(vec3(0.),c-.76);
  c=vec3(.965,.953,.986)*(c-highlights+highlights/(1.+1.82*highlights));
  gl_FragColor=vec4(c,alpha);
}`

const knitVertex=`
attribute vec3 brush;
attribute float relief;
attribute vec4 knit;
attribute vec3 crease,gather;
varying vec3 drape,distanceToFold,foldLoad;
varying float contactRoll;
attribute vec3 deformation,wale;
varying vec3 strain,threadDir,local,n;
varying vec2 st,sweep;
void main(){
  strain=deformation;local=position;st=uv+vec2(0.,knit.y);
  drape=knit.xzw;
  distanceToFold=crease;
  foldLoad=gather;
  contactRoll=relief;
  n=normalMatrix*brush;
  threadDir=normalMatrix*wale;
  // Project the key onto the turning instep cross section. The half vector
  // follows the camera. Only the broad bend sets the path of the long stroke.
  vec3 key=normalize(vec3(-.4,.41,1.))*normalMatrix;
  float turn=1.49*smoothstep(16.,67.,uv.y);
  sweep=vec2(key.y*cos(turn)+key.x*sin(turn),key.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`

const pleats=paint+`
varying vec2 st;
void main(){
  vec3 N=normalize(n);
  float k=dot(N,light);
  float seam=stripe(st.y-1.41,.125)+stripe(st.y-2.,.046);
  vec3 cloth=mix(vec3(.185,.154,.289),vec3(.32,.302,.494),band(.41,k));
  cloth+=.054*k+.051*band(.7,k);
  cloth=mix(cloth,vec3(.92,.702,.69),.86*seam);
  cloth=mix(ink,cloth,smoothstep(.38,.95,st.x));
  gl_FragColor=vec4(gl_FrontFacing?cloth:ink,1.);
}`

export function illustration(T,feet,skirt){
  const layers=[],width={value:new T.Vector2()},embroidery={value:true}
  function layer(mesh,fragmentShader,tint,order,extra={},foot=null){
    const reference=mesh.material
    const cel=new T.ShaderMaterial({
      vertexShader:fragmentShader===silk?knitVertex:reference.vertexShader,fragmentShader,
      uniforms:{...reference.uniforms,...extra},side:reference.side,
      transparent:reference.transparent
    })
    if(fragmentShader===silk){
      cel.defaultAttributeValues.relief=[0]
      cel.defaultAttributeValues.knit=[0,0,0,0]
      cel.defaultAttributeValues.crease=[0,0,0]
      cel.defaultAttributeValues.gather=[0,0,0]
    }
    layers.push({mesh,reference,cel,stroke:outline(T,mesh,width,tint,order),foot})
  }
  for(const foot of feet){
    const {front,sock}=foot
    layer(front.mesh,skin,[.48,.222,.29],-1,{},foot)
    layer(sock,silk,[.124,.09,.197],1,{embroidery,pin:{value:false},planted:front.mesh.material.uniforms.standing})
  }
  layer(skirt,pleats,[.12,.091,.195],1)
  return {
    resize(w,h,amount){width.value.set(2*amount/w,2*amount/h)},
    embroidery,
    set(enabled){
      if(enabled)for(const foot of feet)if(foot.sock.visible&&foot.model.visible)finishNormals(foot.sock.geometry)
      for(const {mesh,reference,cel,stroke,foot} of layers){
        mesh.material=enabled?cel:reference
        if(foot){
          const under=foot.sock.visible&&!foot.cloth.open
          stroke.material.uniforms.tint.value.set(under?.695:.48,under?.43:.222,under?.53:.29)
        }
        if(cel.uniforms.pin){
          const chalk=cel.uniforms.dye.value.r>.9
          stroke.material.uniforms.tint.value.set(...(chalk?[.306,.208,.382]:[.124,.09,.197]))
        }
        stroke.visible=enabled&&width.value.x>0
      }
    }
  }
}

// Keep the same projected footprint. Convert its height bands to a pale
// lavender cast shadow with a sharper contact core and a low, soft penumbra.
export function celFloor(T,plane){
  const original=plane.material
  const painted=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{shadow:original.uniforms.shadow},vertexShader:original.vertexShader,
    fragmentShader:`
      uniform sampler2D shadow;
      varying vec2 p;
      void main(){
        vec2 uv=.5+p/vec2(40.,36.);
        vec4 s=texture2D(shadow,uv);
        float light=smoothstep(.17,.21,s.a);
        float contact=dot(s,vec4(.54,.33,.17,.11));
        float inner=smoothstep(.068,.104,contact);
        float fade=1.-smoothstep(.402,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
        vec3 c=mix(vec3(.579,.454,.673),vec3(.233,.150,.365),smoothstep(.03,.59,contact));
        float alpha=.091*light+.102*inner+.157*s.a+contact*.75;
        gl_FragColor=vec4(c,fade*min(.95,alpha));
      }`
  })
  return enabled=>{plane.material=enabled?painted:original}
}
