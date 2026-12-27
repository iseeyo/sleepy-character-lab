// Unpack the source at build time so a local file needs no workers or network access.
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {crc32,deflateSync} from 'node:zlib'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

const word = n => {const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function png(w,h,rgba){
  function chunk(type,bytes){
    const data=Buffer.concat([Buffer.from(type),bytes])
    return Buffer.concat([word(bytes.length),data,word(crc32(data))])
  }
  const rows=Buffer.alloc((1+w*3)*h)
  for(let y=0,p=0,t=0;y<h;y++){
    rows[t++]=1 // PNG Sub
    for(let x=0;x<w;x++,p+=4)for(let c=0;c<3;c++)
      rows[t++]=rgba[p+c]-(x?rgba[p+c-4]:0)
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(w),word(h),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
async function textures(){
  const dir='./node_modules/three/examples/jsm/libs/basis/'
  const require=createRequire(import.meta.url)
  const basis=Function('require','__dirname',readFileSync(dir+'basis_transcoder.js','utf8')+';return BASIS')(require,dir)
  const api=await basis({wasmBinary:readFileSync(dir+'basis_transcoder.wasm')})
  api.initializeBasis()
  return bytes=>{
    const k=new api.KTX2File(new Uint8Array(bytes))
    try{
      const mip=Math.max(0,Math.ceil(Math.log2(k.getWidth()/1024)))
      const dst=new Uint8Array(k.getImageTranscodedSizeInBytes(mip,0,0,13))
      if(!k.startTranscoding()||!k.transcodeImage(dst,mip,0,0,13,0,-1,-1))throw Error('KTX2 decode failed')
      return png(k.getWidth()>>mip,k.getHeight()>>mip,dst)
    }finally{k.close();k.delete()}
  }
}
export async function unpack(withMaps=true){
  const source=readFileSync('casual.glb')
  if(source.readUInt32LE(8)!==source.length)throw Error('incomplete model')
  const end=20+source.readUInt32LE(12)
  const g=JSON.parse(source.subarray(20,end)),bin=source.subarray(end+8)
  await MeshoptDecoder.ready
  const decode=withMaps?await textures():null
  const data=[]
  let size=0
  for(const view of g.bufferViews){
    let bytes
    const ext=view.extensions?.EXT_meshopt_compression
    if(ext){
      bytes=Buffer.alloc(view.byteLength)
      MeshoptDecoder.decodeGltfBuffer(bytes,ext.count,ext.byteStride,bin.subarray(ext.byteOffset,ext.byteOffset+ext.byteLength),ext.mode,ext.filter)
      delete view.extensions
    }else{
      bytes=decode?decode(bin.subarray(view.byteOffset,view.byteOffset+view.byteLength)):Buffer.alloc(4)
    }
    view.buffer=0;view.byteOffset=size;view.byteLength=bytes.length
    const pad=Buffer.alloc((4-bytes.length%4)%4)
    data.push(bytes,pad);size+=bytes.length+pad.length
  }
  for(const image of g.images)image.mimeType='image/png'
  for(const tex of g.textures){tex.source=tex.extensions.KHR_texture_basisu.source;delete tex.extensions}
  if(!withMaps){g.materials=[{}];delete g.textures;delete g.images}
  g.extensionsRequired=g.extensionsUsed=['KHR_mesh_quantization']
  g.buffers=[{byteLength:size}]
  g.animations=g.animations.filter(a=>a.name==='idle')
  const json=Buffer.from(JSON.stringify(g))
  const meta=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
  const head=Buffer.alloc(20),tail=Buffer.alloc(8)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+meta.length+size,8)
  head.writeUInt32LE(meta.length,12);head.write('JSON',16)
  tail.writeUInt32LE(size);tail.write('BIN\0',4)
  return Buffer.concat([head,meta,tail,...data])
}
