import {yarnMap,knitShader} from './knit.js'
import {skinMaterial,skinNoise} from './dermis.js'
import {plateSizes} from './plates.js'
import {instepGain} from './sculpt.js'
import {cuffHeight,hemHeight} from './leg.js'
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
    hemLift:{value:new T.Vector3()},
    plateSize:{value:plateSizes},grainMap:{value:skinNoise()},flex:{value:new Float32Array(5)},
    map:{value:map},projection:{value:projection},
    start:{value:new Float32Array(20)},end:{value:new Float32Array(20)}
  },vertexShader:skinVertex,
    fragmentShader:common+`
    uniform sampler2D map;
    uniform bool standing,polish;
    uniform vec3 hemLift;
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
        vec4 v=texture2D(map,q.xy+.00172*vec2(i,j));
        sum+=(v.y+.83*v.a)*smoothstep(-.00048,.00013,q.z-v.x-v.z/255.);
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
        // Shadow beneath the pleats, warmth over the knee and soft
        // occlusion on the facing surfaces of the thighs.
        float thigh=smoothstep(51.,70.,local.y);
        float drop=mix(hemLift.y,hemLift.x,smoothstep(-7.,5.,local.x));
        drop=mix(drop,hemLift.z,smoothstep(5.,12.,-local.z));
        float hem=smoothstep(${hemHeight-9},${hemHeight+1},local.y-drop);
        color*=1.-hem*vec3(.34,.388,.355);
        color*=1.-thigh*smoothstep(1.1,5.9,local.z)*vec3(.15,.19,.19);
        color+=vec3(.019,-.049,-.044)*gauss((local.y-47.7)/3.6)*smoothstep(.5,5.,local.x);
        color+=vec3(.005,-.023,-.019)*gauss((local.y-${cuffHeight})/.76)*sockShadow;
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
attribute vec3 deformation;
attribute vec3 wale;
varying vec3 strain,threadDir;
void main()`).replace('st=uv;', 'strain=deformation;threadDir=normalMatrix*wale;st=uv;')
const knitCode=common+knitShader
export function textile(settings){
  const uniforms={yarn:{value:yarnMap()},gloss:{value:settings.gloss/50},dye:{value:new T.Color().setStyle(settings.color).convertLinearToSRGB()},denier:{value:settings.denier}}
  const fabric=new T.ShaderMaterial({vertexShader:knitVertex,uniforms,fragmentShader:knitCode+`
    void main(){ gl_FragColor=nylon(); }`,side:T.DoubleSide,transparent:true,depthWrite:false})
  // Average transmission is enough for the light pass. Reserve alpha
  // for the contact shadow of the rolled lip on the exposed surface.
  const shade=new T.ShaderMaterial({vertexShader:knitVertex,uniforms,fragmentShader:common+`
    varying vec3 strain;
    uniform float denier;
    void main(){
      float density=.087+.84*pow(denier/30.,.76)+.54*(1.-smoothstep(8.,9.,st.y));
      float opacity=1.-exp(-density/((1.+strain.x)*max(.16,abs(normalize(n).z))));
      float depth=gl_FragCoord.z*255.;
      gl_FragColor=vec4(floor(depth)/255.,opacity,fract(depth),smoothstep(.38,1.,strain.y));
    }`,side:T.DoubleSide})
  return {fabric,shade,uniforms}
}
