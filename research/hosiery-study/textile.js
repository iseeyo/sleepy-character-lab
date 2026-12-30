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
  const uniforms={
    standing:{value:false},polish:{value:false},instepGain:{value:instepGain},
    hemLift:{value:new T.Vector3()},
    plateSize:{value:plateSizes},flex:{value:new Float32Array(5)},
    map:{value:map},projection:{value:projection},
    start:{value:new Float32Array(20)},end:{value:new Float32Array(20)}
  }
  // The cel viewer supplies its own surface shaders, but shares the rig
  // and vertex attributes. Omit the realistic textures in that build.
  const skin=new T.ShaderMaterial({uniforms,vertexShader:skinVertex})
  if(typeof __CEL_ONLY__==='undefined'||!__CEL_ONLY__){
    uniforms.grainMap={value:skinNoise()}
    skin.fragmentShader=common+`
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
    vec2 visibility(vec3 N,vec3 L,float web,out float gap){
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
      // Keep the root shadow narrow. Two nearby toes also reflect light
      // back into the gap, especially on the sides facing each other.
      gap=smoothstep(.38,.84,second);
      float shelter=web*gap;
      ao=max(ao,.39*shelter);
      shade=max(shade,.29*shelter);
      vec2 visible=exp(-vec2(1.48*ao,1.45*shade));
      return mix(visible,vec2(1.),.27*web+vec2(.34,.21)*gap);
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
      float gap;
      vec2 light=visibility(N,L,web,gap);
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
      // Delicate silky relief around the nails and joint flexion creases,
      // plus ultra-fine isotropic micro-satin texture at macro zoom.
      float microGrain=noise(skin*44.5)*close;
      float crease=.50*folds(skin,f,top,pad,tissue)*(1.-.32*knuckle*(1.-smoothstep(.04,.52,abs(joint.z))));
      float h=.00072*tissue+.00060*grain*close+.00028*microGrain-.0072*crease+relief;
      vec3 Np=bump(N,h);
      float sockShadow=shade();

      // Anatomical skin tone map: luminous fair ivory-peach with restrained,
      // natural capillary warmth on pads, heel/sole border and knuckles, and
      // clearer creamy-ivory luminosity over taut bony/tendon landmarks.
      float heel=gauss((skin.x+1.65)/2.95)*gauss((skin.y-2.55)/2.25);
      float ankle=gauss((skin.y-8.1)/1.55)*gauss((skin.x-.55)/1.45);
      float latMal=gauss((skin.y-6.7)/1.25)*gauss((skin.x-.05)/1.25)*(1.-smoothstep(-2.4,-1.4,skin.z));
      float medMal=gauss((skin.y-8.0)/1.30)*gauss((skin.x-1.1)/1.30)*smoothstep(1.4,2.4,skin.z);
      float achillesRidge=gauss((skin.x+2.95)/.85)*gauss(skin.z/.75)*smoothstep(3.5,6.5,skin.y)*(1.-smoothstep(12.,16.,skin.y));
      float bony=clamp(latMal+medMal+.75*achillesRidge+.40*gauss((skin.x-9.5)/4.2)*smoothstep(2.4,4.2,skin.y),0.,1.);
      float ball=gauss((skin.x-14.45)/2.15)*gauss((skin.y-1.65)/1.85);
      float sole=1.-smoothstep(.55,2.55,skin.y);
      float borderBlush=gauss((skin.y-1.05)/.72)*smoothstep(1.8,3.2,abs(skin.z))*smoothstep(-2.,15.,skin.x);
      float blush=.42*heel+.08*ankle+.21*ball+.26*sole+.09*borderBlush+.09*knuckle
            +.72*gauss((f-.955)/.345)+.10*gauss((f-.08)/.28);
      vec3 base=vec3(.996,.929,.906)+vec3(.011,.015,.017)*bloom
            +.008*tint+.005*mottling+.004*tissue+.004*fine*grain;
      base+=vec3(.018,-.072,-.056)*blush+vec3(.010,.020,.028)*sole;
      base+=vec3(.009,.015,.017)*bony;
      base+=vec3(.020,.014,.010)*lip-vec3(.112,.140,.122)*bed;
      base-=vec3(.036,.060,.048)*crease;

      // Let a broad fill reach the sides of the ankle and the arch.
      // Trade some direct light for it to keep detail on the lit instep.
      float thin=clamp(pulp+.55*web+.40*achillesRidge+.25*borderBlush,0.,1.);
      vec3 wrap=vec3(.58,.43,.37)+vec3(.11,.065,.048)*thin;
      vec3 Ndiff=normalize(mix(N,Np,.48));
      float ndl=dot(Ndiff,L);
      vec3 D=clamp((ndl+wrap)/(1.+wrap),0.,1.);
      // Subtle warm hemoglobin scatter band right along the shadow terminator.
      float sssBand=gauss((ndl+.08)/.40)*(.45+.55*thin);
      vec3 sssGlow=vec3(.068,.026,.023)*sssBand*mix(.45,1.,light.y);
      vec3 key=vec3(.470,.468,.462)*D*mix(vec3(.58,.45,.43),vec3(1.),light.y);
      float fill=clamp(.48+.52*dot(Ndiff,F),0.,1.);
      vec3 bounce=vec3(.421,.416,.435)+vec3(.196,.196,.201)*fill;
      // Side walls facing away from the key pick up diffuse skin light.
      bounce+=vec3(.108,.095,.091)*gap*(1.-smoothstep(-.65,.30,ndl));
      float nDotV=clamp(abs(N.z),0.,1.);
      float slope=1.-nDotV;
      float edge=slope*slope;
      // At grazing angles keep a soft contour under the reflected rim.
      vec3 color=base*(key+bounce+sssGlow)*(1.-.12*edge);
      float skinFresnel=.022+.978*pow(slope,5.);

      // Soft matte-satin skin reflection (no waxy plastic glare) + silky velvet rim.
      float satin=(.68+.12*top+.05*forefoot)*(1.-.32*pad-.30*crease);
      float spec=pow(max(0.,dot(Np,normalize(L+V))),15.);
      float broad=pow(max(0.,dot(Np,normalize(L+V))),8.);
      float soft=pow(max(0.,dot(Np,normalize(F+V))),16.);
      float strip=pow(max(0.,dot(Np,normalize(vec3(-.32,.22,1.)))),32.);
      vec3 rimDir=normalize(vec3(.66,.68,-.37));
      float rim=pow(max(0.,dot(Np,normalize(rimDir+V))),13.);
      float velvet=pow(slope,3.6);
      vec3 shine=vec3(1.,.992,.986)*((.042*spec+.020*broad+.014*strip)*light.y+.028*soft)
            +vec3(.952,.964,1.)*(.082*rim+.048*velvet+.036*skinFresnel);
      color+=shine*satin*(1.-.64*web)*(1.-.38*knuckle);
      // Delicate warm backlit translucency on thin toe edges (never sunburned).
      color+=vec3(.062,.038,.032)*edge*(.55+.35*thin+.18*blush)*(1.-.72*web);

      // Tint only the occluded fraction. Fully visible skin must receive
      // the full diffuse and reflected light, even far from the toe gaps.
      vec3 aoBounce=pow(vec3(max(.001,light.x)),vec3(.75,.98,1.04));
      color*=mix(vec3(.19,.13,.14),vec3(1.),aoBounce);
      color+=vec3(.112,.068,.052)*web*(1.-light.x)*smoothstep(.08,.65,light.x);
      float sideLight=max(0.,dot(Ndiff,normalize(vec3(-.85,.54,.15))));
      color+=(standing?.050:.040)*(sideLight-.46)*vec3(1.,.944,.88)*light.x;
      if(standing){
        // Subtle warm studio floor bounce near the contact rim.
        color+=vec3(.026,.017,.010)*(1.-smoothstep(.18,1.5,local.y))*(1.-.5*pad);
        color+=vec3(.034,.012,.005)*slope*blush;
        color+=vec3(.016,.024,.032)*smoothstep(.52,.94,slope)*(1.-pad);
        // Ground contact AO deepening crisply right where the sole meets y=0.
        color*=mix(vec3(.74,.58,.56),vec3(1.),smoothstep(-.15,.62,local.y));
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
      // Share part of the highlight roll-off across channels so the
      // brightest reflections lighten gradually without losing all hue.
      float peak=max(color.r,max(color.g,color.b));
      vec3 excess=max(mix(color,vec3(peak),.33)-.90,vec3(0.));
      color+=.10*(1.-exp(-excess/.10))-excess;
      color*=1.-vec3(.135,.152,.16)*sockShadow;
      ${nailShader}
      gl_FragColor=vec4(color,1.);
    }
`
  }
  return skin
}

const knitVertex=vertexShader.replace('void main()',`
attribute vec3 deformation;
attribute vec3 wale;
varying vec3 strain,threadDir;
void main()`).replace('st=uv;', 'strain=deformation;threadDir=normalMatrix*wale;st=uv;')
export function textile(settings){
  const uniforms={gloss:{value:settings.gloss/50},dye:{value:new T.Color().setStyle(settings.color).convertLinearToSRGB()},denier:{value:settings.denier}}
  const fabric=new T.ShaderMaterial({vertexShader:knitVertex,uniforms,side:T.DoubleSide,transparent:true,depthWrite:false})
  if(typeof __CEL_ONLY__==='undefined'||!__CEL_ONLY__){
    uniforms.yarn={value:yarnMap()}
    fabric.fragmentShader=common+knitShader()+`
      void main(){ gl_FragColor=nylon(); }`
  }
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
