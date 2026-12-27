// The plate and the periungual skin use the same signed distance in cm.
// Evaluate this before branching so even the narrowest edge is filtered.
export const nailContour=`
      vec2 size=plateSize[int(joint.x+.5)];
      float width=size.x;
      float inside=width*(1.-sqrt(length(a*a)));
      float depth=min(inside,(contact-.5)*.28+.014);
      float aa=min(.027,.46*fwidth(depth));
      float side=abs(a.y);
      float distal=smoothstep(.54,.96,a.x)*(1.-smoothstep(.77,1.12,side));
      float proximal=1.-smoothstep(-.96,-.43,a.x);
      float fold=depth+.005*tissue+.002*grain;
      float nail=smoothstep(-.008-aa,.008+aa,fold);
      // The root and sidewalls cover the edge of the plate. Under the
      // free edge the shadow sits farther forward on the pad.
      float groove=gauss((fold+.006)/(.018+aa));
      float underside=gauss((fold+.023)/(.027+aa));
      float bed=mix((.74+.29*proximal)*groove+.17*underside,1.18*underside,distal);
      float lip=gauss((fold+.069)/.044)*(1.-distal);
      float ledge=smoothstep(-.013-aa,.014+aa,fold)*distal;
      float relief=.004*lip-.0039*bed+.006*ledge;
`

export const nailShader=`
      if(nail>.001){
        float big=smoothstep(.44,.63,width);
        float lateral=smoothstep(.65,1.,side);
        float seed=joint.x*7.17;
        // Keratin fibres follow the length of the plate. At distance they
        // merge into the softer sheen instead of aliasing into stripes.
        float track=width*(a.y+.009*tissue+.014*a.x*a.y);
        float ridge=noise(vec3(track*46.,a.x*1.31,seed));
        float strand=noise(vec3(track*93.,a.x*3.,seed+.78));
        float fibres=(.17+.52*fine)*ridge+.44*close*strand;
        float cloudy=noise(vec3(6.*a.y,a.x*3.,seed));
        float cuticle=(proximal+.28*lateral)*gauss((fold-.013-.011*cloudy)/(.036+aa));
        float wall=gauss(fold/(.041+aa))*(1.-distal);
        float moonLine=-.783-.59*a.y*a.y+.048*cloudy+.012*ridge+.057*a.y;
        float moon=(1.-smoothstep(moonLine-.078,moonLine+.063,a.x))*(.1+.86*big);
        // The transition from attached bed to ivory keratin follows the
        // cut, tapering at the corners. A warmer band shows through it.
        float margin=size.y*(1.-.69*a.y*a.y+.12*a.y*sin(seed)+.36*cloudy+.14*ridge);
        float free=distal*(1.-smoothstep(margin-.013-aa,margin+.022+aa,depth));
        float pink=distal*gauss((depth-margin-.021)/(.028+aa));
        float edge=distal*gauss((depth-.008)/(.011+aa));
        float perfusion=gauss((a.x-.19)/.72)*gauss((a.y+.12+.086*tint)/.88);
        vec3 tissueColor=mix(base,vec3(.981,.665,.716),.65);
        tissueColor-=vec3(-.009,.077,.054)*perfusion+vec3(.009,.059,.046)*pink;
        tissueColor+=vec3(.02,.033,.03)*(mottling+.57*tissue+.38*cloudy+.27*sin(seed));
        tissueColor=mix(tissueColor,vec3(.974,.858,.807),moon*.54);
        vec3 keratin=vec3(.975,.905,.831)+.029*cloudy+.012*fibres;
        vec3 plate=mix(tissueColor,keratin,.158+.063*lateral+(.46+.11*cloudy)*free);
        plate+=.013*fibres+.007*grain+vec3(.038,.04,.034)*edge;
        plate-=vec3(.086,.074,.072)*wall+vec3(.023,.042,.036)*lateral;
        plate=mix(plate,base+.025*tissue,.68*cuticle);

        vec3 R=reflect(-V,N);
        R.xy+=vec2(.055*fibres+.014*grain,.036*cloudy+.016*fibres);
        float haze=windowLight(R,vec2(-.29,.53),vec2(.062,.135),.42);
        float keyLight=windowLight(R,vec2(-.208,.578),vec2(.015,.083),.129);
        float fillLight=windowLight(R,vec2(.56,.12),vec2(.06,.22),.38);
        float specular=pow(max(0.,dot(N,normalize(L+V))),39.);
        float diffuse=.755+.195*dot(N,L)+.084*dot(N,F);
        vec3 col=plate*diffuse*(.48+.52*light.x)*(.73+.27*light.y);
        float gloss=(.88+.135*fibres+.088*cloudy-.4*free-.27*lateral)
                     *(1.-.57*wall)*(1.-.75*cuticle);
        col+=vec3(1.,.983,.953)*gloss*(.088*specular+.068*haze
                    +.165*keyLight+.081*fillLight+.026*soft+.021);
        if(polish){
          vec3 ray=reflect(-V,N);
          float glaze=windowLight(ray,vec2(-.24,.6),vec2(.023,.065),.112)
                    +.34*windowLight(ray,vec2(.34,.72),vec2(.048,.21),.205)
                    +.36*windowLight(ray,vec2(-.39,.21),vec2(.11,.34),.47);
          float reflectance=pow(1.-max(0.,dot(N,V)),3.);
          vec3 wine=vec3(.455,.042,.122)*(.69+.33*dot(N,L)+.11*soft);
          wine+=vec3(.057,.021,.017)*(tissue+gauss(a.x-.12));
          wine+=vec3(.95,.92,.87)*(.49*glaze+.105*specular+.32*reflectance+.065*edge);
          wine*=(.54+.46*light.x)*(1.-.23*wall-.084*lateral);
          // Leave the cuticle, side grooves and sliver of keratin at the
          // front visible through the gap around the polish.
          float inset=.004+.014*proximal+.003*cloudy-.006*distal;
          col=mix(col,wine,smoothstep(inset-.013-aa,inset+.013+aa,fold));
        }
        color=mix(color,col*(1.-.29*sockShadow),nail);
      }
`
