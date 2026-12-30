import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname} from 'node:path'

// Resolve both the baseline and the experiment against the same locked Three.js.
const baseline=createRequire(new URL('../hosiery-study/package.json',import.meta.url))
const {build}=baseline('esbuild')
const three=dirname(dirname(baseline.resolve('three')))
const dir=fileURLToPath(new URL('.',import.meta.url))
const options={
  absWorkingDir:dir,entryPoints:['main.js'],format:'iife',bundle:true,minify:true,write:false,
  nodePaths:[dirname(three)],
  banner:{js:'/*\nFoot adapted from MakeHuman hm08 base.obj and asian-female-young.target (CC0).\nhttps://github.com/makehumancommunity/makehuman/tree/master/makehuman/data\n\n'+readFileSync(three+'/LICENSE','utf8')+'*/'}
}
const template=readFileSync(dir+'viewer.html','utf8')
if(!template.includes('<!-- entry -->'))throw Error('Missing script placeholder')
for(const anime of [false,true]){
  const {outputFiles:[bundle]}=await build({...options,define:{__CEL_ONLY__:String(anime)}})
  const script=bundle.text.replace(/[ \t]+$/gm,'').replace(/<\/script/gi,'<\\/script')
  const page=template
    .replace(/^ *<!-- (anime|compare) -->\r?\n([\s\S]*?)^ *<!-- \/\1 -->\r?\n/gm,
      (_,variant,content)=>(variant==='anime')===anime?content:'')
    .replace('{{title}}',anime?'月白樱花 · Filament Cel':'Filament Cel · 丝袜动漫渲染研究')
    .replace('{{subtitle}}',anime?'月白樱花 · 二次元':'丝袜材质研究 · 动漫渲染')
    .replace('<!-- entry -->',()=>'<script>'+script+'</script>')
  if(anime&&/data-style=|id="divider"|grainMap|sampler2D yarn/.test(page)){
    throw Error('The anime page includes comparison controls or realistic shaders')
  }
  writeFileSync(dir+(anime?'Filament-Anime.html':'Filament-Cel.html'),page)
}
