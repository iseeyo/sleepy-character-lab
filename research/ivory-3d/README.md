# Ivory 3D · V3.9

[下载离线演示](https://github.com/sleepy-zone/sleepy-character-lab/raw/refs/heads/main/research/ivory-3d/Ivory-V3.9.html) · [本地单文件网页](Ivory-V3.9.html)

V3.9 调整了面部轮廓和肤质，重建了脚趾、甲面和鞋垫，并收小了袖口与鞋面的毛绒。用支持 WebGL 2 和 DecompressionStream 的现代浏览器打开下载的网页。模型、材质和 Three.js 已嵌入页面，首次打开需要解压约 104 MiB 的 GLB。

- 拖动旋转和俯仰，滚轮或双指缩放。按住 Shift 拖动可以上下平移。
- 顶部选择角度，底部切换镜头、光照和自动旋转。左右方向键每次转 5°，空格切换播放和暂停。
- 「袖口」「鞋履」「前脚」「后脚」可直接查看局部。点击「下载 GLB」导出页面里唯一的 V3.9 模型，全程无需联网。

## 校验与重建

在本目录使用 Node.js 22 或更高版本。导出和校验只需要 Node.js。构建使用锁文件指定的 Three.js 和 esbuild。

```sh
node extract.mjs
node --test
npm ci
npm run build
```

模型的 SHA-256 为 `8bd5615a7d91c77af2446b0d8181c7397a6c8d8cea7a7935f5a5af65d6ca4d2f`。构建默认复用已提交网页中的模型。也可以用 `npm run build -- ./Ivory-Refined-V3.9.glb` 从导出的模型重新打包。构建会在覆盖网页前校验模型。

## 可选的网格重建

`npm run refine` 从 Git 历史提交 `23d6a21` 读取起始模型，在临时目录依次运行 `refine/profile37` 的面部修整、`refine/feet38` 的脚部建模和 `refine/trim39` 的毛绒调整。每一步都校验输入和网格，最后核对成品的 SHA-256。临时文件在校验后清理。

完整重建需要安装依赖和 FFmpeg，验证时使用 Node.js 24.14.0 和 FFmpeg 8.1.1。不同的 PNG 编码器版本可能改变文件摘要。浅克隆也可用 `npm run refine -- /path/to/source.glb /path/to/result.glb` 指定原始 V3.3 输入和未占用的输出路径。直接使用 V3.9 网页、导出 GLB 和重新打包都不依赖旧版或 FFmpeg。
