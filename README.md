# TZGQ 任务图编辑器

在浏览器里编辑基岩版图形任务，并导出 `Quests_BP` / `Quests_RP` 附加包。不实现游戏运行时。模板脚本来自 Sample 发布里的 Graph Quests 包，放在 `public/template/`。

```bash
npm install
npm test
npm run dev
```

GitHub Pages 由 `.github/workflows/pages.yml` 构建 Vite `dist` 再发布。站点地址带仓库名，生产构建的 `base` 是 `/FTB-Bedrock-Inspired/`。仓库设置里 Pages 的 Source 需要是 GitHub Actions，不能再从 `main` 根目录直接发源码。

## 素材

`public/assets/` 由你在本机放入，**不要提交到公开仓库**，网站也不会联网下载。

- `public/assets/quests/`：漂泊世界 `rp0/textures/vatonage/raft/ui/quests/` 的 573 项。放好后运行 `npm run assets`。
- `public/assets/vanilla/`：原版 `textures/items`、`textures/blocks`、`item_texture.json`、`terrain_texture.json`。放好后运行 `npm run vanilla-icons`。

公开部署前先确认这些素材的授权。没有授权时，用编辑器里的 zip / 文件夹导入，文件只进本机 IndexedDB。生产构建默认不把 `public/assets/` 拷进 `dist`。需要临时打进站点时才设置 `COPY_PUBLIC_ASSETS=1`。

没有素材时，首页是导入引导。示例项目可以用模板里的原型皮肤直接编辑。

## 待实测项

- `src/schema/limits.ts` 里的 `DP_KEY_MAX` 是占位值，必须在目标基岩版客户端量过动态属性名的上限后再改。配置 ID 的 32 字符上限同样是临时值。
- ActionForm 是否按 `collection_index` 回传独立下标，以及按钮上限。页预算（24 个节点、32 条边）超限时导出必须勾选确认，这不是客户端实测结果。
