import * as T from 'three'

// A shared, tileable noise volume replaces hundreds of per-pixel hash
// operations. The shader samples it in cm, in the undeformed skin frame.
export function skinNoise(){
  const size=64,values=new Uint8Array(size**3)
  let s=38729
  for(let k=0;k<values.length;k++){
    s=(Math.imul(s,1664525)+1013904223)>>>0
    values[k]=s>>>24
  }
  const tex=new T.Data3DTexture(values,size,size,size)
  tex.format=T.RedFormat
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

export const skinMaterial=`
    uniform highp sampler3D grainMap;
    varying vec3 joint;

    float noise(vec3 p){
      vec3 f=fract(p);
      vec3 pos=floor(p)+f*f*(3.-2.*f);
      return texture(grainMap,(pos+.5)/64.).r-.5;
    }

    // Delicate living skin micro-folds: dorsal IP/PIP/DIP compression lines,
    // plantar toe-root flexion creases, anterior ankle standing folds, and
    // fine arch tension lines. Depth responds naturally to toe flexion/extension.
    float folds(vec3 P,float f,float top,float pad,float fine){
      float side=joint.y;
      float bend=joint.z;
      float isBig=step(3.5,joint.x);
      float arch=.006*sin(P.z*7.2+joint.x)+.0085*noise(9.4*P)+.0038*noise(18.6*P);
      // Relaxed skin retains delicate, silky, broken dorsal joint creases.
      // Extension bunches the dorsal skin; curling stretches it smooth.
      float d=(toe.y+arch)*(1.+.18*bend);
      float compress=smoothstep(.01,.66,bend);
      float relax=smoothstep(-.70,.05,bend);
      float trace=gauss(d/.0135)*gauss((side-.07)/.68)
          +.66*gauss((d-.038+.007*sin(P.z*11.))/.0105)*gauss((side+.18)/.56)
          +(.30+.36*compress)*gauss((d+.032+.010*side)/.0095)*gauss((side-.15)/.55);
      float h=trace*top*smoothstep(.10,.26,f)*(.28+.42*relax+.48*compress);
      // Subtle pre-nail DIP crease on toes 2-4 (and faint distal line on hallux).
      float dipDist=f-(isBig>.5?.54:.605)+.028*side*side+arch*.8;
      h+=(.18+.18*compress)*(1.-.32*isBig)*top*gauss(dipDist/.0125)*gauss(side/.64)*relax;
      // Subtle dorsal MTP root skin curve where the toes emerge from the forefoot.
      h+=.17*top*gauss((f-.038+.075*side*side+arch)/.019)*gauss(side/.78);
      // Clean plantar digital flexion creases (sub-digital sulcus & IP pad fold).
      float a=f-.115+.025*sin(4.3*P.z)+arch;
      float b=f-.548+.030*sin(2.6*P.z)+arch;
      h+=pad*(.82-.42*bend)*(1.22*gauss(a/.026)+.74*gauss(b/.019)+.42*gauss((b+.048)/.011));
      // Fine tension lines curving softly across the medial arch (gated to
      // the medial side so the smooth lateral border stays unwrinkled).
      float archZone=gauss((P.x-6.71)/4.03)*gauss((P.y-1.52)/1.32)*smoothstep(-1.1,1.3,P.z);
      float ball=gauss((P.x-14.21)/1.91)*gauss((P.y-1.96)/1.73)*smoothstep(2.75,4.,abs(P.z));
      float path=P.x+.132*sin(P.x*1.93)+.16*sin(P.z*2.31+.6)
                    -.32*P.y+.186*noise(1.48*P)+.032*noise(5.6*P);
      float strokes=gauss(sin(10.63*path)/.235)*(.44+.95*noise(2.1*P));
      strokes+=.18*gauss(sin(13.16*path-.49*P.y+.3*sin(P.x*2.65))/.23);
      h+=(archZone*.72+ball*.48)*strokes*(.32+.68*fine);
      // Ultra-delicate anterior ankle flexion hint visible only up close.
      float ankle=P.y+.135*sin(P.z*2.1)-.31*P.x+.058*noise(P*3.1);
      float anklePose=standing?.24:.10;
      h+=anklePose*fine*(.22+.24*noise(P*2.45))*gauss((P.y-9.4)/1.45)*gauss((P.x-3.75)/1.35)
        *gauss(P.z/2.0)*gauss(sin(5.2*ankle)/.48);
      return h*(.88+.72*fine+.38*noise(P*4.71));
    }
`
