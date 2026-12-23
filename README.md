# BTB（Beat The Bedrock）

[English](README.en.md) · 简体中文

BTB 是面向 Minecraft 基岩版的浏览器任务编辑器，灵感来自 Java 版 FTB Quests。可以制作章节式任务图、编辑依赖与奖励，用玩家视角核对任务书，并导出包含行为包、资源包和运行脚本的 `.mcaddon`。无需安装，打开网页即可使用。

**[打开正式站](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/)** · [更新日志](CHANGELOG.md)

当前版本 **v1.10.1**。游戏内编辑计划在 v2.0.0 推出。

## 功能一览

- **任务图**　拖动排版、连线依赖、计数依赖、章节解锁、可选、隐藏、可重复和组队任务。连线可以隐藏（依赖仍生效），也可以设为只画线不算前置的装饰连线。
- **条件**　收集、提交、击杀、破坏和放置方块、使用物品、与实体互动、到达区域、群系、维度或高度、标签、计分板、脚本事件和手动勾选，可按地点、昼夜、手持物品过滤；使用物品可指定目标方块并要求潜行；支持多选一，收集可要求同一种物品凑齐。
- **奖励**　物品、经验、命令、战利品表、随机奖励（带抽奖动画）和自选奖励，自选和随机奖励可放入物品组（礼包）。可设置自动领取、排除「全部领取」，详情内可一键领取全部。
- **图标轮播**　任务图标可在选择器中多选，或用逗号分隔多个 ID，在游戏中逐帧轮播。
- **悬赏榜**　单人悬赏，可配置悬赏池和刷新规则。
- **游戏内界面**　仿 FTB 的箱子界面任务书，自动适配 WUPO、BedrockAdvancements 或自带的完成通知。
- **底图与音效**　全书、章节、页面三级多层底图；任务完成、章节完成和领奖音效可用原版、内置或导入的 OGG。
- **8 种语言**　编辑器和游戏包支持简中、英、越、日、韩、俄、法、葡（巴西）；项目内容可多语言编写，并通过 CSV 交给译者。
- **新手引导**　电脑端首次打开会询问是否开始，有示范光标和动手练习；也可以从菜单重新开始。
- **任务书道具与包图标**　自定义任务书的名称（8 种语言）、贴图、附魔光效、合成配方与解锁条件；导出包的图标可上传或由任务书贴图生成。
- **社区**　在[社区页](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/community/)浏览、下载任务书作品，或把他人公开的模板直接用作起点；在编辑器「文件 → 投稿到社区」上传自己的作品或模板，审核通过后公开。
- **手机编辑**　竖屏为画布在上、「章节总览 / 章节详情」切换在下；横屏为画布在左、标签面板在右。单指平移、双指缩放，选中节点后用浮动工具条连线、添加后继和删除。

## 从编辑到进游戏

1. 在「文件」中新建空白项目、从示例模板开始，或导入已有备份 JSON。
2. 在「编辑」视角双击画布添加任务，拖动节点排版。选中任务后，在右侧设置标题、说明、条件、奖励和外观。拖动节点的连接点可建立依赖，也可以在「依赖」属性中编辑。
3. 切换到「玩家视角」，点击任务查看详情，并用「模拟进度」查看锁定、进行中、可领取或已完成的状态。分辨率、GUI 缩放、控件边界和参考底图都在「校对工具」中。「视图」菜单中可以切换列表。
4. 点击顶栏的校验状态查看问题。错误会阻止导出，警告可在确认后继续。导出 `.mcaddon` 后，在基岩版导入并为世界启用对应的行为包和资源包。测试世界中可用 `/give @s tzgq:quest_book` 获取任务书，手持并使用它打开任务界面。

节点底框支持圆形、方形和菱形，旧备份中的星形会按菱形显示和导出。选中节点后按 `Tab` 可添加后继任务。更多按键见「文件 → 快捷键说明」。

顶栏的语言下拉框只切换网站界面语言，默认跟随浏览器。画布工具栏中的「预览语言」决定当前查看和编辑的项目语言，切换后再编辑即可填写对应语言的文案。也可以在右侧「语言」面板导出 CSV，交给译者填写 translation 列后导入。

越南语需要玩家先在全局资源中启用越南语资源包，再在游戏语言设置中手动选择 vi_VN。

## 底图与音效

- **底图**　全书、章节、页面都可以放多张图层，下级未设置时继承上级。每层可选「固定」或「随画布滚动」，放在节点下方或上方，支持透明 PNG 和等比缩放。超出页面的部分在编辑器中会标出，导出时裁切。单张不超过 1024×1024、1 MiB，全书合计不超过 20 MiB。
- **音效**　在「皮肤」面板的「音效」中设置任务完成、章节完成和领取奖励的音效，章节和单个任务可以覆盖或静音。可选原版音效、内置的 WUPO `challenge.ogg`，或导入 Ogg Vorbis 文件（单个不超过 500 KiB，合计不超过 5 MiB）。只有触发的玩家能听到。

## 主包、素材和备份

- **主包物品**　在「文件」菜单中选择「导入主包」，选择 `.mcaddon`、`.mcpack` 或 `.zip`。物品选择器会显示识别到的物品或方块名称，选中后在下方显示标识符。进游戏测试时，仍需启用提供这些物品的主包。
- **附属包依赖**　导出时可选「全部必需」（写入 manifest 依赖，缺包时任务包无法启用）或「按章节可选」（默认）。选「按章节可选」时，任务包在进入世界时检测附属包，依赖缺失附属包的章节显示为锁定并提示需要哪个附属包，其余章节照常使用。
- **皮肤和素材**　可直接使用「默认」皮肤，也可在「皮肤」面板导入自己有权使用的素材。编辑器界面的西文使用 mac's Minecraft，其他文字及浏览器内的玩家预览使用 Unifont 16.0.04，两者均为 SIL OFL 1.1。
- **本地保存**　项目保存在当前浏览器中。通过「文件 → 导出备份 JSON」保存可迁移的副本，通过「导入备份」将它恢复为一个独立的本地项目。复制项目会生成新的附加包 UUID。

### 进入结构

导入行为包后，在条件中选择「进入结构」，选定目标并设置半径（默认 32 格，可填 16–64 格）。使用本条件的世界需安装提供结构的包，并支持稳定版 `@minecraft/server` 2.6.0。每名玩家约每 3 秒检查一次。

1. 仅支持主包和附属包里的自定义结构。村庄、要塞、远古城市等原版结构可用特有生物或物品间接判断。
2. 只列出使用 `minecraft:random_spread` 的结构集成员。
3. 判定依据是到候选区块中心的水平距离。经过地下结构正上方也会触发。大结构的边缘可能在半径外，小结构可能还没进去就完成，请按实测调整。
4. 选点只能预测位置。地形、结构冲突、加权随机选择或无法解析的群系规则可能让该位置没有结构，仍有误判风险。
5. 位置依赖世界种子、盐值和间距。主包更新后请重新导入并重新导出任务包。
6. 首次测试请在新世界使用 `/locate structure <id>` 对照实际生成位置，走近检查触发距离。

## 示例下载

| 文件 | 用途 |
| --- | --- |
| [任务树示例备份](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/downloads/tzgq-tree-preview-backup.json) · [示例附加包](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/downloads/tzgq-tree-preview.mcaddon) | 对照编辑器和游戏中的任务树 |
| [武破方穹任务备份](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/downloads/tzgq-wupo-quest-backup.json) · [测试附加包 1.0.2](https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/downloads/tzgq-wupo-quest-test.mcaddon) | 编辑七章任务，或搭配武破方穹主包在测试世界中使用 |

## 本地开发

使用 Node.js 22。

```bash
npm ci
npm run dev
```

```bash
npm run typecheck
npm test
npm run build
npm run test:browser
```

浏览器测试使用生产构建，默认读取 `/usr/bin/chromium`。可设置 `CHROMIUM_PATH` 使用其他 Chromium 路径。

- 附加包模板位于 `public/template/`。容器界面和预览实现见 [任务书容器界面](docs/chest-screen.md)及 [UI 对照记录](docs/ui-parity.md)。
- 授权允许的本地素材可放入 `public/assets/quests/` 或 `public/assets/vanilla/`，分别用 `npm run assets` 和 `npm run vanilla-icons` 生成索引。生产构建默认从 `dist` 排除 `public/assets/`，仅在明确需要发布这些素材时设置 `COPY_PUBLIC_ASSETS=1`。
- 正式站由 [GitHub Actions](.github/workflows/pages.yml) 构建 `dist` 并发布到 GitHub Pages。构建路径为 `/FTB-Bedrock-Inspired/`，仓库的 Pages Source 设为 GitHub Actions。
- 各语言的人工校对表在 `docs/i18n/review/`。用 `node scripts/i18n-apply.mjs <文件>` 预览导回（加 `--write` 写入），再运行 `node scripts/i18n-review.mjs`。

### 更新原版中英文名称

生成器读取 Mojang Bedrock Samples 的 `resource_pack`，需要其中的 `textures/item_texture.json`、`textures/terrain_texture.json`、`texts/en_US.lang` 和 `texts/zh_CN.lang`。先生成 Release 图标索引，再运行：

```sh
npm run vanilla-icons -- /path/to/bedrock-samples/resource_pack dist/editor-art/index.json
```

村民和僵尸村民在编辑器中轮播群系图，导出附加包时每种实体固定使用一张沙漠图。

覆盖率测试会列出缺少官方双语名称的已知文件 ID。Pages 构建会用本次下载的 Release 索引重新验证。

## 外部附加包接入

需要在其他基岩版附加包中联动 BTB 任务进度或共存任务系统，请参见 [外部附加包接入指南](docs/integration.md)。

## 版本与更新日志

版本号遵循语义化版本，变更记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

本项目代码采用 [MIT 协议](LICENSE) 开源。第三方素材（Minecraft 原版贴图及衍生图标、mac's Minecraft 与 Unifont 字体、WUPO 音效等）的版权与使用说明见 [NOTICE.md](NOTICE.md)。

