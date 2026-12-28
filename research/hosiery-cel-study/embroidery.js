// Petals, sepals and slender stems in stocking coordinates. A complete
// repeat around the cuff and a single spray on the outer ankle.
export const embroideryShader=`
float star(vec2 p){
  vec2 q=sqrt(abs(p));
  return 1.-stepAA(1.,q.x+q.y);
}
float leaf(vec2 p,float a){
  vec2 u=vec2(cos(a),sin(a));
  vec2 q=vec2(dot(p,u),dot(p,vec2(-u.y,u.x)));
  return 1.-stepAA(1.,abs(q.y*3.4+.32*q.x*q.x)+q.x*q.x);
}
float flower(vec2 p,float angle){
  float a=atan(p.y,p.x)+angle;
  float lobes=.71+.265*cos(5.*a)-.18*pow(.5+.5*cos(5.*a),32.);
  return 1.-stepAA(lobes,length(p));
}
vec4 detail(vec2 p,vec3 tint){
  float r=length(p);
  float ray=cos(5.*atan(p.y,p.x)+1.86);
  float big=flower(p*.82,.37);
  float small=flower((p-vec2(1.12,1.57))*1.59,-.2);
  vec3 petals=tint+vec3(.10,.18,.18)*(smoothstep(.08,1.05,r)-.45);
  petals-=vec3(.043,.245,.184)*smoothstep(-.16,.93,ray)*(1.-smoothstep(.12,.74,r));
  petals+=.09*band(.7,r);
  vec2 q=p-vec2(1.12,1.57);
  petals=mix(petals,tint*vec3(1.,.84,.92),small*(1.-smoothstep(.04,.6,length(q))));
  float stem=.46-p.y*.41+.15*p.y*p.y;
  float curve=stripe(p.x-stem,.029)*smoothstep(-2.92,-2.32,p.y)*(1.-stepAA(.31,p.y));
  float twig=stripe(p.x+.41+.18*p.y-.19*p.y*p.y,.028)*stepAA(.2,p.y)*(1.-smoothstep(2.14,2.52,p.y));
  float leaves=leaf((p-vec2(.98,-1.58))*2.55,1.82)+leaf((p-vec2(1.65,-1.83))*3.66,-.3);
  leaves+=leaf((p-vec2(-.52,1.55))*2.9,2.01)+leaf((p-vec2(-.06,1.92))*3.6,.74);
  float spark=star((p-vec2(-.93,-.93))*vec2(3.1,1.78))+star((p-vec2(.49,2.54))*vec2(2.9,1.68));
  spark+=star((p-vec2(.41,-1.9))*vec2(4.72,2.5));
  float pollen=1.-stepAA(.108,r)+1.-stepAA(.072,length(q));
  pollen+=stripe(r-.26,.055)*band(.78,ray);
  vec3 gold=vec3(1.,.854,.57);
  vec3 col=mix(gold,tint*.93,leaves);
  col=mix(col,petals,max(big,small));
  col=mix(col,gold,clamp(pollen,0.,1.));
  return vec4(col,clamp(max(big,small)+curve+twig+leaves+spark,0.,1.));
}
`
