# Ivory 3D · V3.3

[下载离线演示](https://github.com/sleepy-zone/sleepy-character-lab/raw/refs/heads/main/research/ivory-3d/Ivory-V3.3.html) · [本地单文件网页](Ivory-V3.3.html)

用支持 WebGL 2 和 DecompressionStream 的现代浏览器打开下载的网页。模型、材质和 Three.js 已嵌入页面，首次打开需要解压约 94 MiB 的 GLB。

- 拖动旋转和俯仰，滚轮或双指缩放。按住 Shift 拖动可以上下平移。
- 顶部选择角度，底部切换镜头、光照和自动旋转。左右方向键每次转 5°，空格切换播放和暂停。
- 点击「下载 GLB」导出原始模型。页面只包含一份 V3.3，不需要联网。

## 校验与重建

在本目录使用 Node.js 22 或更高版本。导出和校验只需要 Node.js。构建使用锁文件指定的 Three.js 和 esbuild。

```sh
node extract.mjs
node --test
npm ci
npm run build
```

模型的 SHA-256 为 `94a1fda619f7d6a336d27aeff3957fa28122eec3ee6fac4192867743593761f4`。构建默认复用已提交网页中的模型。也可以用 `npm run build -- ./Ivory-Refined-V3.3.glb` 从导出的模型重新打包。构建会在覆盖网页前校验模型。

`sculpt.mjs` 保留了制作 V3.3 时对眼眶和鼻根的最后一次调整，包含睫毛、法线和局部遮蔽的同步处理。它只适用于当时的输入网格，已在清理前验证输出与成品逐字节一致。输入网格不随项目分发，日常构建直接使用成品。
