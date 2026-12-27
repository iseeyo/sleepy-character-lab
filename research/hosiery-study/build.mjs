import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const {outputFiles:[bundle]}=await build({
  entryPoints:['main.js'],format:'iife',bundle:true,minify:true,write:false,
  banner:{js:'/*\nFoot adapted from MakeHuman hm08 base.obj and asian-female-young.target (CC0).\nhttps://github.com/makehumancommunity/makehuman/tree/master/makehuman/data\n\n'+readFileSync('node_modules/three/LICENSE','utf8')+'*/'}
})
const page=readFileSync('viewer.html','utf8').replace('@@SCRIPT@@',()=>bundle.text.replace(/<\/script/gi,'<\\/script'))
writeFileSync('Filament-II.html',page)
