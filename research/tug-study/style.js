import * as T from 'three'

// Project the print in the bind pose. The ink then stretches with the same triangles as the fabric.
export function printSweatshirt(cloth){
  const paper=document.createElement('canvas')
  paper.width=768;paper.height=448
  const c=paper.getContext('2d')
  c.fillStyle='#fff4d9'
  c.textAlign='center';c.textBaseline='middle'
  c.translate(384,206)
  for(let i=0;i<3;i++){
    c.save()
    const theta=(i-1)*.13
    c.translate((i-1)*195,i===1?-17:0)
    c.rotate(theta)
    c.font='900 286px Georgia,serif'
    c.fillText('TUG'[i],0,0,215)
    c.restore()
  }
  c.font='bold 42px Arial,sans-serif'
  c.fillText('A T H L E T I C   C L U B',0,157)
  c.fillRect(-292,154,42,5);c.fillRect(250,154,42,5)
  const ink=new T.CanvasTexture(paper)
  ink.anisotropy=4
  const uv=new T.BufferAttribute(new Float32Array(cloth.renderMap.length*2),2)
  cloth.renderMap.forEach((id,i)=>{
    const {x,y,z}=cloth.nodes[id].rest
    uv.setXY(i,z>0?.5+x/.314:-1,.5+(y-1.253)/.183)
  })
  cloth.mesh.geometry.setAttribute('printUv',uv)
  cloth.mesh.material.onBeforeCompile=s=>{
    s.uniforms.ink={value:ink}
    s.vertexShader='attribute vec2 printUv; varying vec2 stamp;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstamp=printUv;')
    s.fragmentShader='uniform sampler2D ink; varying vec2 stamp;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec4 dye=texture2D(ink,stamp);
      diffuseColor.rgb=mix(diffuseColor.rgb,dye.rgb,dye.a*.88);
    `)
  }
}
