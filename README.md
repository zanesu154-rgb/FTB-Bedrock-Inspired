# TZGQ 任务图编辑器

在浏览器里编辑基岩版图形任务，并导出 `Quests_BP` / `Quests_RP` 附加包。不实现游戏运行时。模板脚本来自 Sample 发布里的 Graph Quests 包，放在 `public/template/`。

```bash
npm install
npm test
npm run dev
```

响应式布局可以用 `npm run build` 后执行 `npm run test:browser` 验证。测试默认使用 `/usr/bin/chromium`，也可用 `CHROMIUM_PATH` 指定 Chromium 路径。

GitHub Pages 由 `.github/workflows/pages.yml` 构建 Vite `dist` 再发布。站点地址带仓库名，生产构建的 `base` 是 `/FTB-Bedrock-Inspired/`。仓库设置里 Pages 的 Source 需要是 GitHub Actions，不能再从 `main` 根目录直接发源码。

## 素材

`public/assets/` 由你在本机放入，**不要提交到公开仓库**，网站也不会联网下载。

- `public/assets/quests/`：漂泊世界 `rp0/textures/vatonage/raft/ui/quests/` 的 573 项。放好后运行 `npm run assets`。
- `public/assets/vanilla/`：原版 `textures/items`、`textures/blocks`、`item_texture.json`、`terrain_texture.json`。放好后运行 `npm run vanilla-icons`。

公开部署前先确认这些素材的授权。没有授权时，用编辑器里的 zip / 文件夹导入，文件只进本机 IndexedDB。生产构建默认不把 `public/assets/` 拷进 `dist`。需要临时打进站点时才设置 `COPY_PUBLIC_ASSETS=1`。

首次打开直接进入内置示例，使用内置底框即可编辑和导出。素材可以在皮肤面板按需导入。

「备份 JSON」保存项目配置、语言、导出身份、皮肤及素材、当前视图。通过「导入备份」恢复成另一个本地项目，原项目和原文件仍然保留。导入时会检查项目及素材引用。复制项目会连同素材一起复制，分配新的附加包 UUID 并解除进度模式冻结。

## 待实测项

- ActionForm 是否按 `collection_index` 回传独立按钮下标。
- ActionForm 在目标客户端的按钮上限。编辑器的每页 24 个节点、32 条边预算超限时，导出需要确认。
- 目标客户端的动态属性键长上限。`src/schema/limits.ts` 的 `DP_KEY_MAX` 和配置 ID 长度上限目前采用临时值。

## 编辑和包内预览

- 「包内预览」渲染与导出相同的 JSON UI 和贴图。宽页按可用宽度等比缩放，可切换「显示控件边界」。参考底图仅存在本次编辑器会话中。
- 选中节点后，Tab 向右加后继，Shift+Tab 向下加分支。可拖节点底部的连接点建立向上或向下的分支。
- 在空白处拖动框选，或按住 Shift 点选多个节点。属性栏提供复制、粘贴。多选后，画布工具栏的「对齐」菜单提供横向、纵向对齐及等距分布。双击连线可添加拐点。
- 在页面属性切换尺寸预设。横向宽页或自定义较大页面仍需基岩版实机验证。

新建页面和章节的首个页面默认使用 512×200。内置示例默认采用漂泊世界皮肤，可在「主世界的准备 → layout_demo」查看三排任务链和十字分叉。原型皮肤仍可手动选择。已有项目继续使用各自保存的任务和皮肤设置。
