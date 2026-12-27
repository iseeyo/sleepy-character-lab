import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {unpack} from './model.mjs'
const read=p=>readFileSync(p,'utf8')
const model=await unpack()
const {outputFiles:[bundle]}=await build({
  entryPoints:['main.js'],format:'iife',bundle:true,minify:true,write:false,
  banner:{js:'/*\n'+read('../../LICENSE')+'\nCasual Walker v1 · tevy · CC0 1.0 · https://tevy.dev/models/casual-walker\n'+read('node_modules/three/LICENSE')+'*/'}
})
writeFileSync('Tug.html',read('viewer.html').replace('@@MODEL@@',()=>model.toString('base64'))
  .replace('@@SCRIPT@@',()=>bundle.text.replace(/<\/script/gi,'<\\/script')))
