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

    // Paired shallow compression lines. Width and contrast depend on
    // extension, and the neighbouring lines fade at different distances.
    float folds(vec3 P,float f,float top,float pad,float fine){
      float side=joint.y;
      float bend=joint.z;
      float arch=.006*sin(P.z*7.2+joint.x)+.009*noise(9.4*P)+.004*noise(18.6*P);
      // Relaxed skin retains only a shallow, broken fold. Extension
      // bunches the dorsal surface, while curling stretches it smooth.
      float d=(toe.y+arch)*(1.+.18*bend);
      float compress=smoothstep(.01,.68,bend);
      float relax=smoothstep(-.72,.04,bend);
      float trace=gauss(d/.011)*gauss((side-.09)/.62)
          +.56*gauss((d-.04+.008*sin(P.z*11.))/.009)*gauss((side+.21)/.51)
          +(.22+.27*compress)*gauss((d+.033+.011*side)/.008)*gauss((side-.17)/.5);
      float h=trace*top*smoothstep(.11,.27,f)*(.125+.298*relax+.302*compress);
      h+=.14*top*gauss((f-.037+.077*side*side+arch)/.019)*gauss(side/.79);
      float a=f-.119+.027*sin(4.3*P.z)+arch;
      float b=f-.553+.032*sin(2.6*P.z)+arch;
      h+=pad*(.75-.42*bend)*(1.14*gauss(a/.028)+.7*gauss(b/.019)+.44*gauss((b+.05)/.011));
      // Fine folds cross the arch and wrap around the ball of the foot.
      float archZone=gauss((P.x-6.71)/4.03)*gauss((P.y-1.52)/1.32);
      float ball=gauss((P.x-14.21)/1.91)*gauss((P.y-1.96)/1.73)*smoothstep(2.75,4.,abs(P.z));
      float path=P.x+.132*sin(P.x*1.93)+.16*sin(P.z*2.31+.6)
                    -.32*P.y+.186*noise(1.48*P)+.032*noise(5.6*P);
      float strokes=gauss(sin(10.63*path)/.235)*(.44+.99*noise(2.1*P));
      strokes+=.18*gauss(sin(13.16*path-.49*P.y+.3*sin(P.x*2.65))/.23);
      h+=(archZone*.78+ball*.58)*strokes;
      float ankle=P.y+.138*sin(P.z*2.)-.32*P.x+.069*noise(P*3.1);
      h+=(.23+.36*noise(P*2.45))*gauss((P.y-11.59)/1.28)*gauss((P.x-3.34)/1.36)*gauss(sin(7.*ankle)/.32);
      return h*(.86+.73*fine+.43*noise(P*4.71));
    }
`
