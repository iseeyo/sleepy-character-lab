import * as T from 'three'

// Project the posed geometry from below. Four height bands give the
// contact edge a fine penumbra and the ankle a much broader shadow.
// XZ covers the same 40 x 36 cm rectangle in all passes.
export function ground(){
  const size=new T.Vector2(640,576)
  const mask=new T.WebGLRenderTarget(size.x,size.y)
  const temp=new T.WebGLRenderTarget(size.x,size.y,{depthBuffer:false})
  const depth=new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{toFloor:{value:new T.Matrix4()}},
    vertexShader:`
      varying float h;
      uniform mat4 toFloor;
      void main(){
        vec3 q=(toFloor*modelMatrix*vec4(position,1.)).xyz;
        h=q.y;
        vec2 p=q.xz-vec2(9.,0.)-h*vec2(.24,.19);
        gl_Position=vec4(p/vec2(20.,18.),h/9.-.99,1.);
      }`,
    fragmentShader:`
      varying float h;
      void main(){
        gl_FragColor=1.-smoothstep(vec4(.015,.14,.68,2.),vec4(.21,.75,2.92,11.),vec4(h));
      }`
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{src:{value:null},stepUV:{value:new T.Vector2()}},
    vertexShader:`
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D src;
      uniform vec2 stepUV;
      varying vec2 st;
      vec4 tap(float k){
        vec2 delta=stepUV*k;
        return vec4(texture2D(src,st+delta*.87).r,
                    texture2D(src,st+delta*2.15).g,
                    texture2D(src,st+delta*5.6).b,
                    texture2D(src,st+delta*12.).a);
      }
      void main(){
        gl_FragColor=.266*texture2D(src,st)+.213*(tap(-1.)+tap(1.))
                    +.109*(tap(-2.)+tap(2.))+.045*(tap(-3.)+tap(3.));
      }`
  }))
  quad.frustumCulled=false
  // Extend the paper to the horizon without stretching the contact mask.
  const plane=new T.Mesh(new T.PlaneGeometry(1100,1100),new T.ShaderMaterial({
    uniforms:{shadow:{value:mask.texture},studio:{value:false}},
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=vec2(position.x,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D shadow;
      uniform bool studio;
      varying vec2 p;
      void main(){
        vec2 uv=.5+p/vec2(40.,36.);
        vec4 s=texture2D(shadow,uv);
        float occlusion=dot(s,vec4(.47,.27,.19,.14));
        occlusion*=1.-smoothstep(.39,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
        float light=.8+.2*smoothstep(-14.,10.,p.x+.67*p.y);
        float grain=fract(sin(dot(gl_FragCoord.xy,vec2(13.939,34.323)))*12353.19);
        vec3 paper=vec3(.901,.851,.791)*light;
        vec3 color=mix(paper,vec3(.228,.132,.107),min(1.,occlusion));
        gl_FragColor=studio ? vec4(.132,.09,.16,min(.93,1.1*occlusion)) : vec4(color+.012*(grain-.5),1.);
      }`
  }))
  plane.rotation.x=-Math.PI/2
  plane.renderOrder=-2
  plane.position.set(9,-.002,0)
  // The mask depends on pose and cloth, never on camera orbit or zoom.
  const camera=new T.Camera()
  function update(renderer,scene){
    plane.parent.updateWorldMatrix(true,false)
    depth.uniforms.toFloor.value.copy(plane.parent.matrixWorld).invert()
    renderer.setRenderTarget(mask)
    camera.layers.set(2)
    scene.overrideMaterial=depth
    renderer.render(scene,camera)
    scene.overrideMaterial=null
    camera.layers.set(0)
    const {src,stepUV}=quad.material.uniforms
    // A shorter second pass smooths the wide taps of the ankle shadow.
    for(const step of [1,-1,.42,-.42]){
      const horizontal=step>0
      src.value=horizontal?mask.texture:temp.texture
      stepUV.value.set(horizontal?step/size.x:0,horizontal?0:-step/size.y)
      renderer.setRenderTarget(horizontal?temp:mask)
      renderer.render(quad,camera)
    }
    renderer.setRenderTarget(null)
  }
  return {plane,update}
}
