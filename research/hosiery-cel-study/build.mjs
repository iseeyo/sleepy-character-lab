import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname} from 'node:path'

// Resolve both the baseline and the experiment against the same locked Three.js.
const baseline=createRequire(new URL('../hosiery-study/package.json',import.meta.url))
const {build}=baseline('esbuild')
const three=dirname(dirname(baseline.resolve('three')))
const dir=fileURLToPath(new URL('.',import.meta.url))
const {outputFiles:[bundle]}=await build({
  absWorkingDir:dir,entryPoints:['main.js'],format:'iife',bundle:true,minify:true,write:false,
  nodePaths:[dirname(three)],
  banner:{js:'/*\nFoot adapted from MakeHuman hm08 base.obj and asian-female-young.target (CC0).\nhttps://github.com/makehumancommunity/makehuman/tree/master/makehuman/data\n\n'+readFileSync(three+'/LICENSE','utf8')+'*/'}
})
const template=readFileSync(dir+'viewer.html','utf8')
if(!template.includes('<!-- entry -->'))throw Error('Missing script placeholder')
writeFileSync(dir+'Filament-Cel.html',template.replace('<!-- entry -->',
  ()=>'<script>'+bundle.text.replace(/<\/script/gi,'<\\/script')+'</script>'))
