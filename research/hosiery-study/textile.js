import {skinMaterial,skinNoise} from './dermis.js'
import {plateSizes} from './plates.js'
import {instepGain} from './sculpt.js'
import {nailContour,nailShader} from './nails.js'
import * as T from 'three'

const vertexShader=`
varying vec3 n,local,world;
varying vec2 st;
void main(){
  n=normalMatrix*normal; local=position;
  st=uv;
  vec4 w=modelMatrix*vec4(position,1.);
  world=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const common=`
varying vec3 n,local,world;
varying vec2 st;
float hash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float gauss(float x){return exp(-x*x);}
`

export function mannequin(map,projection){
  const skinVertex=vertexShader.replace('void main()', `
    attribute vec4 digit;
    attribute vec2 zone;
    uniform float flex[5];
    varying vec3 joint;
    attribute float nailMask;
    attribute vec3 bind;
    varying vec4 toe;
    varying float contact;
    varying vec3 neutral;
    void main()`).replace('st=uv;', 'toe=digit;neutral=bind;contact=nailMask;joint=vec3(zone,flex[int(zone.x)]);')
  return new T.ShaderMaterial({uniforms:{
    standing:{value:false},polish:{value:false},instepGain:{value:instepGain},
    plateSize:{value:plateSizes},grainMap:{value:skinNoise()},flex:{value:new Float32Array(5)},
    map:{value:map},projection:{value:projection},
    start:{value:new Float32Array(20)},end:{value:new Float32Array(20)}
  },vertexShader:skinVertex,
    fragmentShader:common+`
    uniform sampler2D map;
    uniform bool standing,polish;
    uniform float instepGain;
    uniform vec2 plateSize[5];
    uniform mat4 projection;
    varying vec4 toe;
    varying float contact;
    varying vec3 neutral;
    float shade(){
      vec3 q=(projection*vec4(world,1.)).xyz*.5+.5;
      if(max(abs(q.x-.5),abs(q.y-.5))>.495)return 0.;
      float sum=0.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec3 v=texture2D(map,q.xy+.0012*vec2(i,j)).rgb;
        sum+=v.y*smoothstep(-.00048,.00013,q.z-v.x-v.z/255.);
      }
      return sum/9.;
    }
    // Occlusion by the other four digits, sampled along their moving
    // centre lines. Use the solid angle of the nearest spherical section.
    uniform vec4 start[5],end[5];
    vec2 visibility(vec3 N,vec3 L,float web){
      float ao=0.,shade=0.;
      float nearest=0.,second=0.;
      for(int i=0;i<5;i++){
        vec3 A=start[i].xyz-world,B=end[i].xyz-start[i].xyz;
        float t=clamp(-dot(A,B)/dot(B,B),0.,1.);
        vec3 D=A+B*t;
        float d=max(.001,length(D));
        float r=mix(start[i].w,end[i].w,t);
        float size=min(.995,r/d);
        second=max(second,min(nearest,size));
        nearest=max(nearest,size);
        float elevation=dot(N,D)/d;
        ao+=size*size*max(0.,elevation+.15*size);
        float alongLight=dot(D,L);
        float miss=length(D-alongLight*L);
        shade+=smoothstep(.12,.55,alongLight)*(1.-smoothstep(r-.06,r+.54*max(0.,alongLight),miss))
          *smoothstep(-.13,.54,elevation);
      }
      // At the bottom of a narrow cleft the normal faces the sky again.
      // Both adjacent toes still screen the light, even when flexed.
      float shelter=web*smoothstep(.38,.8,second);
      ao=max(ao,.66*shelter);
      shade=max(shade,.43*shelter);
      return vec2(exp(-1.48*ao),exp(-1.45*shade));
    }
    // Filtered microrelief expressed in surface rather than screen units.
    vec3 bump(vec3 N,float h){
      vec3 pu=dFdx(world),pv=dFdy(world);
      vec3 a=cross(pv,N),b=cross(N,pu);
      float det=dot(pu,a);
      return normalize(N-sign(det)*(a*dFdx(h)+b*dFdy(h))/max(.0000001,abs(det)));
    }
    float windowLight(vec3 r,vec2 origin,vec2 size,float blur){
      vec2 d=abs(r.xy-origin)-size;
      return (1.-smoothstep(0.,blur,max(d.x,d.y)))*smoothstep(-.05,.35,r.z);
    }
    ${skinMaterial}
    void main(){
      vec3 N=normalize(n);
      vec3 V=vec3(0.,0.,1.);
      vec3 L=normalize(vec3(-.68,.72,.77));
      vec3 F=normalize(vec3(.86,-.27,.48));
      vec3 skin=neutral;
      // Keep the folds and blush attached to the ball as the instep changes.
      skin.x-=instepGain*smoothstep(3.75,14.6+instepGain,neutral.x);
      float along=skin.x-.37*min(skin.z,1.);
      float web=smoothstep(.62,1.65,skin.y)*smoothstep(13.9,16.05,along)
               *(1.-smoothstep(17.45,19.32,along));
      vec2 light=mix(visibility(N,L,web),vec2(1.),.27*web);
      float f=toe.x;
      vec2 a=toe.zw;
      float texel=max(length(dFdx(skin)),length(dFdy(skin)));
      float fine=1.-smoothstep(.021,.06,texel);
      float close=1.-smoothstep(.008,.033,texel);
      float bloom=noise(skin*.724);
      float tint=noise(skin*1.86);
      float mottling=noise(skin*4.94);
      float tissue=noise(skin*8.3);
      float grain=noise(skin*26.12);
      ${nailContour}
      float top=smoothstep(1.22,1.88,skin.y);
      float pad=1.-smoothstep(.61,1.51,skin.y);
      float forefoot=smoothstep(8.,16.3,skin.x);
      float pulp=smoothstep(.065,.79,f);
      float knuckle=gauss(toe.y/.174)*top*smoothstep(.04,.23,f);
      // Keep the relief around the nails and the folds that describe
      // flexion. The broader skin surface has a soft satin finish.
      float crease=.36*folds(skin,f,top,pad,tissue)*(1.-.52*knuckle*(1.-smoothstep(.04,.52,abs(joint.z))));
      float h=.00064*tissue+.00055*grain*close-.0048*crease+relief;
      vec3 Np=bump(N,h);
      float sockShadow=shade();

      float heel=gauss((skin.x+1.61)/2.95)*gauss((skin.y-2.76)/2.31);
      float ankle=gauss((skin.y-8.5)/1.66)*gauss((skin.x-.49)/1.44);
      float ball=gauss((skin.x-14.49)/2.08)*gauss((skin.y-1.76)/1.97);
      float sole=1.-smoothstep(.66,2.89,skin.y);
      float blush=.34*heel+.10*ankle+.2*ball+.28*sole+.06*knuckle
            +.91*gauss((f-.959)/.345)+.1*gauss((f-.08)/.28);
      vec3 base=vec3(.996,.928,.907)+vec3(.012,.017,.019)*bloom
            +.009*tint+.006*mottling+.004*tissue+.005*fine*grain;
      base+=vec3(.027,-.088,-.066)*blush+vec3(.012,.023,.034)*sole;
      base+=vec3(.019,.014,.011)*lip-vec3(.108,.134,.116)*bed;
      base-=vec3(.038,.062,.049)*crease;

      // Soft diffuse transport through the pads and a smoother outer
      // layer. Use the full relief normal only for surface reflections.
      vec3 wrap=vec3(.723,.55,.505)+.11*pulp;
      float lighting=dot(normalize(mix(N,Np,.24)),L);
      vec3 D=clamp((lighting+wrap)/(1.+wrap),0.,1.);
      vec3 key=vec3(.516,.522,.516)*D*mix(vec3(.56,.44,.43),vec3(1.),light.y);
      float fill=clamp(.49+.51*dot(N,F),0.,1.);
      vec3 bounce=vec3(.363,.358,.379)+vec3(.187,.195,.2)*fill;
      vec3 color=base*(key+bounce);
      float slope=1.-clamp(abs(N.z),0.,1.);
      float edge=slope*slope;

      // A broad satin reflection under a finer, grazing-angle sheen.
      // The creases, sole and contact shadows retain more diffuse light.
      float satin=(.72+.14*top+.05*forefoot)*(1.-.29*pad-.28*crease);
      float spec=pow(max(0.,dot(Np,normalize(L+V))),14.);
      float soft=pow(max(0.,dot(Np,normalize(F+V))),18.);
      float strip=pow(max(0.,dot(Np,normalize(vec3(-.32,.22,1.)))),34.);
      vec3 rimDir=normalize(vec3(.66,.68,-.37));
      float rim=pow(max(0.,dot(Np,normalize(rimDir+V))),14.);
      vec3 shine=vec3(1.,.991,.987)*((.056*spec+.023*strip)*light.y+.036*soft)
            +vec3(.937,.956,1.)*(.111*rim+.056*edge);
      color+=shine*satin*(1.-.64*web)*(1.-.43*knuckle);
      color+=vec3(.081,.057,.051)*edge*(.65+.31*blush)*(1.-.74*web);
      color*=mix(vec3(.659,.516,.539),vec3(1.),light.x);
      // Scatter warm light across the shared web, retaining a darker
      // occlusion line farther down each separate toe.
      color+=vec3(.123,.081,.063)*web*(1.-light.x);
      float sideLight=max(0.,dot(N,normalize(vec3(-.85,.54,.15))));
      color+=(standing?.052:.04)*(sideLight-.47)*vec3(1.,.944,.88)*light.x;
      if(standing){
        color*=vec3(.997,.994,.968);
        color+=vec3(.041,.012,.004)*slope*blush;
        color+=vec3(.017,.028,.038)*smoothstep(.52,.94,slope)*(1.-pad);
        color*=mix(vec3(.76,.59,.57),vec3(1.),smoothstep(-.18,.65,local.y));
      }
      // Compress highlights before the display clamp to retain curvature.
      vec3 excess=max(color-.92,vec3(0.));
      color=min(color,vec3(.92))+.08*(1.-exp(-excess/.08));
      color*=1.-vec3(.176,.207,.225)*sockShadow;
      ${nailShader}
      gl_FragColor=vec4(color,1.);
    }
`})
}

const knitVertex=vertexShader.replace('void main()',`
attribute vec3 original;
varying vec3 base;
void main()`).replace('st=uv;', 'base=original;st=uv;')
const knitCode=common+`
varying vec3 base;
uniform float denier;
uniform vec3 dye;
const float TAU=6.283185307;
float stitch(float t,float width,float aa){
  float edge=abs(fract(t)-.5);
  return mix(1.-smoothstep(width-aa*.46,width+aa*.46,edge),2.*width,smoothstep(.36,1.,aa));
}
vec4 nylon(){
  vec3 N=normalize(n);
  float theta=TAU*(st.x-.5);
  // Differential area ratio controls how much skin shows when pulled.
  float stretch=clamp(length(cross(dFdx(local),dFdy(local)))/max(.0000001,length(cross(dFdx(base),dFdy(base)))),1.,5.);
  vec2 knit=vec2(st.x*298.,st.y*6.7);
  vec2 aa=fwidth(knit);
  float t=knit.y-.42*abs(fract(knit.x)-.5);
  float w=.077+denier*.00063;
  float loops=stitch(t,w,aa.y+.4*aa.x);
  float rib=stitch(knit.x+.115*sin(knit.y*TAU),w*.74,aa.x+.39*aa.y);
  float fuzz=hash(floor(base*36.))-.5;
  float yarn=loops+.79*rib-.8*loops*rib+fuzz*.27;
  float toe=st.y+.88*sin(theta+1.);
  float band=1.-smoothstep(8.6,9.05,toe);
  float seam=1.-smoothstep(.25,.5,st.y);
  float piping=gauss((toe-9.08)/.17)+.58*gauss((toe-9.62)/.105);
  float heel=length(vec2((st.y-48.)/10.4,cos(theta)*1.21));
  float back=step(sin(theta),0.);
  float heelCup=(1.-smoothstep(.95,1.02,heel))*back;
  float line=gauss((heel-.99)/.028)*back;
  float gather=gauss((st.y-46.)/7.)*smoothstep(.38,1.,sin(theta));
  float fold=gather*sin(st.y*2.52+sin(theta*4.)*1.14);
  float mass=.142+pow(denier/40.,.78)*.795+.321*band+.35*heelCup+.77*seam+.5*piping+.23*line;
  float incidence=max(.115,abs(N.z));
  float a=1.-exp(-mass*(.85+.46*yarn+.10*fold)/(pow(incidence,.66)*pow(stretch,.74)));
  float key=max(0.,dot(N,normalize(vec3(-.34,.48,1.))));
  float rim=pow(1.-abs(N.z),3.);
  float softbox=pow(max(0.,dot(N,normalize(vec3(-.38,.37,.95)))),11.);
  float glint=pow(max(0.,dot(N,normalize(vec3(.82,.21,.44)))),7.);
  float sheen=pow(max(0.,dot(N,normalize(vec3(-.57,.43,.79)))),36.);
  float spec=(.395+smoothstep(.14,.7,a)*.58)*(.244*softbox+.11*sheen+.146*glint+.205*rim);
  vec3 coat=dye*(.49+.57*key)+vec3(.95,.92,1.)*spec*(.82+yarn*.47);
  coat+=.043*fuzz+.023*fold;
  coat*=1.-.27*piping-.21*seam-.12*line;
  return vec4(coat,clamp(a,.035,.995));
}`
export function textile(settings){
  const uniforms={dye:{value:new T.Color().setStyle(settings.color).convertLinearToSRGB()},denier:{value:settings.denier}}
  const fabric=new T.ShaderMaterial({vertexShader:knitVertex,uniforms,fragmentShader:knitCode+`
    void main(){ gl_FragColor=nylon(); }`,side:T.DoubleSide,transparent:true,depthWrite:false})
  const shade=new T.ShaderMaterial({vertexShader:knitVertex,uniforms,fragmentShader:knitCode+`
    void main(){gl_FragColor=vec4(floor(gl_FragCoord.z*255.)/255.,nylon().a,fract(gl_FragCoord.z*255.),1.);}`,side:T.DoubleSide})
  return {fabric,shade,uniforms}
}
