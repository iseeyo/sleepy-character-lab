// The plate and the periungual skin use the same signed distance in cm.
// Evaluate this before branching so even the narrowest edge is filtered.
export const nailContour=`
      vec2 size=plateSize[int(joint.x+.5)];
      float width=size.x;
      float inside=width*(1.-sqrt(length(a*a)));
      float depth=min(inside,(contact-.5)*.28+.014);
      float aa=min(.024,.45*fwidth(depth));
      float side=abs(a.y);
      float distal=smoothstep(.54,.95,a.x)*(1.-smoothstep(.76,1.10,side));
      float proximal=1.-smoothstep(-.96,-.42,a.x);
      float fold=depth+.004*tissue+.0015*grain;
      float nail=smoothstep(-.007-aa,.007+aa,fold);
      // Crisp proximal/lateral sulcus shadow and delicate hyponychium
      // occlusion tucked directly under the overhanging distal free edge.
      float groove=gauss((fold+.004)/(.015+aa));
      float underside=gauss((fold+.020)/(.024+aa));
      float bed=mix((.72+.34*proximal)*groove+.14*underside,1.22*underside,distal);
      float lip=gauss((fold+.062)/.038)*(1.-distal);
      float ledge=smoothstep(-.011-aa,.012+aa,fold)*distal;
      float relief=.0048*lip-.0046*bed+.0068*ledge;
`

export const nailShader=`
      if(nail>.001){
        float big=smoothstep(.44,.63,width);
        float second=smoothstep(.36,.48,width)*(1.-big);
        float lateral=smoothstep(.64,1.,side);
        float seed=joint.x*7.17;
        // Longitudinal keratin fibres follow the length of the plate;
        // filtered cleanly with texel LOD so close-ups shimmer naturally.
        float track=width*(a.y+.008*tissue+.013*a.x*a.y);
        float ridge=noise(vec3(track*48.,a.x*1.35,seed));
        float strand=noise(vec3(track*96.,a.x*3.1,seed+.78));
        float fibres=(.16+.50*fine)*ridge+.40*close*strand;
        float cloudy=noise(vec3(5.8*a.y,a.x*2.9,seed));
        // Fine translucent eponychium cuticle veil hugging the proximal root.
        float cuticle=(proximal+.22*lateral)*gauss((fold-.009-.008*cloudy)/(.026+aa));
        float wall=gauss(fold/(.034+aa))*(1.-distal);
        // Opalescent lunula (half-moon): clearly visible on the hallux,
        // whisper-soft on the second toe, delicately feathered into the bed.
        float moonLine=-.745-.56*a.y*a.y+.042*cloudy+.011*ridge+.044*a.y;
        float moonMask=1.-smoothstep(moonLine-.095,moonLine+.085,a.x);
        float moon=moonMask*(.06+.24*second+.88*big);
        // Natural ivory keratin free edge tapering gracefully at the corners,
        // backed by the warm translucent onychocorneal transition band.
        float margin=size.y*(1.-.68*a.y*a.y+.10*a.y*sin(seed)+.28*cloudy+.11*ridge);
        float free=distal*(1.-smoothstep(margin-.012-aa,margin+.022+aa,depth));
        float onycho=distal*gauss((depth-margin-.020)/(.026+aa));
        float edge=distal*gauss((depth-.006)/(.010+aa));
        float perfusion=gauss((a.x-.16)/.68)*gauss((a.y+.08+.07*tint)/.84);

        // Translucent living nail bed: warm rose-petal perfusion harmonizing
        // with fair skin instead of flat pink plastic.
        vec3 tissueColor=mix(base,vec3(.945,.668,.672),.50);
        tissueColor-=vec3(-.010,.060,.046)*perfusion+vec3(.006,.058,.046)*onycho;
        tissueColor+=vec3(.018,.028,.026)*(mottling+.50*tissue+.34*cloudy+.20*sin(seed));
        // Milky opalescent lunula emerging cleanly beneath the proximal fold.
        tissueColor=mix(tissueColor,vec3(.982,.928,.892),moon*.56);
        vec3 keratin=vec3(.972,.928,.870)+.022*cloudy+.010*fibres;
        vec3 plate=mix(tissueColor,keratin,.15+.068*lateral+(.48+.09*cloudy)*free);
        plate+=.011*fibres+.005*grain+vec3(.026,.027,.022)*edge;
        // Subtle recessed sulcus depth along lateral/proximal walls.
        plate-=vec3(.088,.076,.072)*wall+vec3(.020,.034,.030)*lateral;
        plate=mix(plate,mix(base,vec3(.968,.932,.905),.26)+.016*tissue,.60*cuticle);

        // Perturb reflection gently along keratin striations for natural sheen.
        vec3 Nn=normalize(N+vec3(.032*fibres+.009*grain,.022*cloudy+.012*fibres,0.));
        vec3 R=reflect(-V,Nn);
        float nDotV=max(0.,dot(Nn,V));
        float fresnel=.042+.958*pow(1.-nDotV,5.);
        // Offset key softbox slightly forward onto the central dome so it
        // curves gracefully without washing out the proximal lunula.
        float keyBox=windowLight(R,vec2(-.19,.47),vec2(.017,.074),.112);
        float softBox=windowLight(R,vec2(-.26,.44),vec2(.068,.138),.38);
        float fillBox=windowLight(R,vec2(.54,.16),vec2(.055,.19),.34);
        float rimBox=windowLight(R,vec2(.32,.66),vec2(.042,.15),.25);
        float specTight=pow(max(0.,dot(Nn,normalize(L+V))),58.);
        float specBroad=pow(max(0.,dot(Nn,normalize(L+V))),20.);
        float diffuse=.765+.205*max(-.15,dot(N,L))+.082*max(0.,dot(N,F));
        vec3 nailAO=mix(vec3(.60,.44,.43),vec3(1.),light.x);
        vec3 col=plate*diffuse*nailAO*(.78+.22*light.y);
        float gloss=(.88+.12*fibres+.07*cloudy-.46*free-.24*lateral)
                     *(1.-.58*wall)*(1.-.78*cuticle);
        float coat=(.62+2.9*fresnel)*gloss;
        col+=vec3(1.,.986,.965)*coat*(.095*specTight+.038*specBroad+.052*softBox
                    +.175*keyBox+.068*fillBox+.045*rimBox+.014);
        if(polish){
          vec3 ray=reflect(-V,N);
          float pFres=.055+.945*pow(1.-max(0.,dot(N,V)),5.);
          float glaze=windowLight(ray,vec2(-.23,.59),vec2(.022,.064),.092)
                    +.38*windowLight(ray,vec2(.35,.71),vec2(.044,.19),.185)
                    +.34*windowLight(ray,vec2(-.40,.22),vec2(.10,.32),.42);
          float gSpec=pow(max(0.,dot(N,normalize(L+V))),96.);
          // Deep garnet-claret lacquer with subtle ruby subsurface depth.
          float ndl=max(0.,dot(N,L));
          float depthFade=.62+.38*gauss(a.y*1.15)*gauss(a.x-.08);
          vec3 wine=vec3(.345,.020,.068)*(.56+.46*ndl+.10*soft);
          wine+=vec3(.145,.014,.026)*pow(ndl,2.2)*depthFade;
          wine+=vec3(.032,.010,.009)*tissue;
          // Crisp gel meniscus edge glint right inside the painted margin.
          float inset=.003+.013*proximal+.0025*cloudy-.005*distal;
          float meniscus=gauss((fold-inset-.016)/(.018+aa))*(1.-.45*wall);
          wine+=vec3(.98,.95,.92)*((.58+3.6*pFres)*(.44*glaze+.14*gSpec)+.12*meniscus+.055*edge);
          wine*=mix(vec3(.48,.34,.36),vec3(1.),light.x)*(1.-.22*wall-.075*lateral);
          col=mix(col,wine,smoothstep(inset-.010-aa,inset+.010+aa,fold));
        }
        color=mix(color,col*(1.-.28*sockShadow),nail);
      }
`
