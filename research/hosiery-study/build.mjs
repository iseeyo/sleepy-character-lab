import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const {outputFiles:[bundle]}=await build({
  entryPoints:['main.js'],format:'iife',bundle:true,minify:true,write:false,
  banner:{js:'/*\nFoot adapted from MakeHuman hm08 base.obj and asian-female-young.target (CC0).\nhttps://github.com/makehumancommunity/makehuman/tree/master/makehuman/data\n\n'+readFileSync('node_modules/three/LICENSE','utf8')+'*/'}
})
const template=readFileSync('viewer.html','utf8')
const entry=/<script data-entry>[\s\S]*?<\/script>/
if(!entry.test(template))throw new Error('Missing entry script in viewer.html')
const page=template.replace(entry,()=>'<script>'+bundle.text.replace(/<\/script/gi,'<\\/script')+'</script>')
writeFileSync('Filament-II.html',page)
