# 电脑端新手引导

> 手机引导和电脑的「更多功能」一章见 [phone-tour.md](phone-tour.md)（v1.15.0）。

## 范围与入口

仅在编辑器使用 wide 布局、视口宽度至少 1101 CSS 像素且主指针精细时启用。窄屏、手机和触屏模式不显示提示或入口，也不写看过标记。手机版另行设计。本期包含分章示范与交互式练习，不做视频或手机版。

首次加载用户项目成功并且没有其他对话框时，询问“要不要看引导？我们会用示例项目演示，你的项目会保持原样。” / “Take a quick tour? We’ll use a sample project and leave yours untouched.” 提供“开始 / Start”和“跳过 / Skip”。在“文件 → 新手引导 / File → Take a tour”可随时重看。完成、跳过、拒绝提示或按 Esc 时记录 localStorage 的 btb.tour.v1.seen；读取与写入分别使用 try/catch，存储不可用时退回当前会话内存标记，禁止反复弹窗。界面文案跟随网站语言，统一放入 siteLanguage 翻译表。

## 演示隔离

选定章节后才加载内置备份 `public/tour/demo-project.json`（作者本次上传，SHA-256 为 `0748e0a1d11c1b132efda23d7f308ca1289130ce8cc0c4d07f5abc1146adcc89`，系列 beat_the_bedrock，84 个任务，含悬赏）。按需载入。文件上限 2 MB（2,000,000 字节），超出就去掉背景图。用正常备份解析和校验流程创建独立的内存项目和独立撤销栈，禁止调用会写项目列表或切换持久项目的导入操作。用户工作区保留原项目、未保存编辑、选中项、缩放、模式、偏好和历史。演示不注册自动保存、不写 IndexedDB、不改变用户备份或偏好，不执行真实导出。

结束、跳过、切换为不支持的布局、示例解析失败和组件卸载统一取消异步步骤、关闭演示对话框、回收临时资源并恢复原工作区和焦点。丢弃所有示例更改。异常退出不标记完成。刷新时只加载真实项目。

练习也在同一隔离环境内运行。进入前等待用户工作区待写操作完成；引导中的新建、切换、自动保存、资源目录、网站语言和主题均使用独立内存适配器，不向父工作区发送写入。备份只在内存生成 JSON 并验证可读，导入仅使用示例备份。导出附加包只打开对话框，禁止提交、下载、修改版本号或启动游戏。

### 资源样例

资源章按需加载项目自制的微型主包和两个可批量追加的附属样例，三个文件合计不超过 200 KB（200,000 字节）。使用原创标识、贴图和定义，合计几个物品和方块，记录来源与大小。不含第三方包、脚本或外部下载。示范从内置文件走真实导入解析、索引及图标选择流程，不唤起系统文件框。练习可选“使用示例 / Use sample”或“选择自己的包 / Choose your own pack”。后者仅响应本人点击，文件不上传、不执行脚本。取消或解析失败保留上次有效目录，可重试或改用示例。

示例项目的资源库、缓存和启用列表与用户完全隔离。只在本次练习中持有文件、贴图 URL 和索引。退出或重置时取消读取，撤销对象 URL，清空临时引用；丢弃迟到结果。不得更新用户项目、资源库或最近使用记录。

## 章节和导航

开始和重看都先显示“选择章节 / Choose a chapter”。共六章。各章独立，任选一章从头播放，无前置进度。显示章名、章内进度条及序号（如“资源 2/6 / Resources 2/6”）。首步禁用“上一步 / Previous”，末步“完成 / Complete”清理示例后回到选章，可重看或退出。随时可“返回章节 / Chapters”丢弃本章更改。“跳过引导 / Skip tour”和 Esc 退出整个引导，优先于编辑器快捷键和弹窗默认行为。原生文件框由系统先处理 Esc。点击遮罩不关闭。

实现放在 `src/editor/tour/`。每步保存独立的准备函数、目标序列、示范脚本、双语文案和完成谓词。前进、后退及单章重看均能独立准备所需项目和界面。沿用本章已完成的有效操作；缺少前置数据时从示例补齐（如跳过主包后追加附属）。记录每步开始时的项目、资源和界面快照，回退时丢弃后续步骤的改动。

## 示例语言

进入时以当前网站语言为准。手动选过就用所选值，否则沿用浏览器语言判定。首次渲染前将示例网站界面、任务预览和气泡统一为该语言，即使用户项目的预览语言不同也不读取它作为示例偏好。所有切换只作用于示例内存，退出后用户的两项语言设置保持原样。

仅“预览与导出”第 3、4 步可暂时不一致。每一步分别保存步首网站和预览语言，气泡正文、控件和 lang 锁定步首语言。第 3 步只切换网站，第 4 步只切换预览。下一步、上一步、返回章节、跳过、Esc 或异常退出时，先取消在途操作并同步恢复该步的两个值，再显示下一状态。两步相邻也必须先恢复。其余步骤包括换步和等待期间，三者每一帧都一致。

## 换步和动效

旧版 Tour.tsx 在每次换步时先执行 `outline.hidden = true`，等新目标连续两帧几何位置相同才恢复。菜单切换和预览生成会延长空窗，出现只有压暗层的闪帧。

1. 首次加载显示选章或加载卡，首个目标就绪后一起显示框和遮罩。此后始终复用同一高亮框和挖空遮罩。切步时立即锁定内容输入，保留最后有效矩形，操作完成后的目标消失按下节交接。等待期间不隐藏框、不重绘或重新挂载压暗层。
2. 只用 `data-tour` 定位，不依赖文案和类名。自动切换页面、展开菜单或对话框，滚入可见范围。计入示例 iframe 偏移和裁切，取可见元素的 getBoundingClientRect，连续两帧非空且稳定再交接。目标最多等 3 秒，超时沿当前方向跳过，边界无可用目标则回选章并提示；保留旧框到交接完成。取消过期步骤的回调和计时器。
3. 用同一插值矩形驱动开孔和边框，约 300 ms ease-out 平移和缩放。气泡原位淡出，到新位置淡入，避开目标、翻转防越界。监听窗口缩放、捕获阶段滚动及 ResizeObserver，每帧合并校正。中途改向从当前显示矩形继续。原生对话框在示例内，引导控件始终在其上方。
4. `prefers-reduced-motion: reduce`（含运行时切换）只保留淡入淡出。框和开孔同帧直接切换，指针直接定位，无移动、缩放、扩散波纹、平滑滚动或逐字动画。点击用静态光点淡出，输入一次填入，操作效果相同。

### 编辑器连续性

在同一次引导内保留 Shell 和预览视口的 DOM 身份。前进、后退和跳步均按目标步恢复示例选中项、悬赏榜、菜单、导出弹窗和属性分区，仅在目标视图改变时切换 display。现有 13 步流程在预览视口写入随机标记，逐步和逐帧检查标记不变，换步每帧至少有一个可见画布节点或预览控件。

## 示范和练习

- 准备完成后播放示范。假指针绘在最上层，`pointer-events: none`，对读屏隐藏。动作包括 move(目标)、click(目标，支持右键和双击，显示波纹)、type(目标，逐字输入)、drag(起点，终点或相对位移)、wait(状态，超时)。目标均为下表的 data-tour 值。动作走示例真实控件事件和编辑器命令，等待界面与数据反馈，禁止直接注入完成结果。例如添加任务后，move(canvas) → drag(canvas 内选中节点，向右一格) → wait(坐标改变)。
- “暂停 / Pause”冻结指针、输入和脚本时钟，“继续 / Resume”从断点继续。“跳过示范 / Skip demo”直接进入练习。“再看一遍 / Replay”和“提示 / Hint”从步首快照重播，取消旧脚本。示范结束或跳过均先恢复步首快照，清除示范产生的事件，再显示“换你试试 / Your turn”。重放不重复创建对象。
- 示范时仅引导控件可操作。练习时只开放当前高亮目标及其必要子控件。多目标依次转移高亮和权限，包括弹窗、选择器及拖动终点。隔离其余区域的指针、滚轮、键盘、焦点、快捷键及拖放。遮罩开孔也须按目标校验事件路径。Tab 只在获准区域和引导控件间循环，读屏播报章节、步骤、状态和完成。
- 每次真实操作后比较步首基线和当前示例状态。项目操作检查数据及对象 ID，界面操作检查选中项、菜单、预览或对话框状态，不能只计点击次数。示范、自动准备和旧异步结果不能达标。达标时提示“完成了！ / Done!”并启用“下一步 / Next”或末步完成。撤销后重新判断。“跳过练习 / Skip practice”恢复步首状态后前进，末步回选章。

## 分章脚本

表内箭头表示依次高亮的 data-tour 值。每步先按准备栏进入界面，再由指针演示文案中的操作，练习复用相同目标与完成条件。作者已确认所列交互存在，实现时直接给对应控件添加 data-tour。

### 入门 / Getting started

| 步 | data-tour | 准备 | 简体中文 | English | 练习完成条件 |
|---|---|---|---|---|---|
| 1 | tree | 展开首章 | 左栏按系列、章节和页面组织任务。选另一页看看中间的画布。 | The sidebar groups quests by campaign, chapter and page. Select another page to update the canvas. | 当前页 ID 改变且画布已切页 |
| 2 | canvas → properties | 显示非空页 | 点一个任务，右栏会显示它的属性。 | Select a quest to see its properties on the right. | 右栏绑定新选中任务 |
| 3 | file → new-project | 打开文件菜单 | 选“新建”，给空白项目起名，再确认。 | Choose New, name a blank project and confirm. | 内存中新项目 ID 生效且名称非空 |
| 4 | project-name → save-status | 展示项目名 | 双击改名，按回车。平时会自动保存在本浏览器，练习只存到内存。 | Double-click to rename and press Enter. Normally this saves in your browser. Practice stays in memory. | 名称改变且临时保存完成 |
| 5 | file → backup-export | 打开文件菜单 | 换设备前先导出 JSON 备份。这里试一次，不会下载文件。 | Export a JSON backup before switching devices. Try it here without downloading a file. | 内存备份可解析且项目内容一致 |
| 6 | file → backup-import | 备好内置 JSON | 选择导入备份，用示例文件恢复任务书。 | Choose Import backup and restore the quest book from the sample file. | 示例系列及任务已从备份载入 |

### 资源 / Resources

| 步 | data-tour | 准备 | 简体中文 | English | 练习完成条件 |
|---|---|---|---|---|---|
| 1 | file-toggle → file | 收起菜单 | 打开“文件”，找到导入主包和主包文件夹的入口。 | Open File to find the main pack and folder import options. | 菜单已展开且两个入口可见 |
| 2 | main-pack → pack-source | 无主包 | 选一个主包。可以用示例，也可以选自己的 .mcaddon、.mcpack 或 .zip。 | Choose one main pack. Use the sample or your own .mcaddon, .mcpack or .zip file. | 仅一个主包解析成功，目录就绪，追加入口出现 |
| 3 | append-addons → pack-source | 已有主包 | 点击“追加附属”，一次选两个附属包。 | Select Append add-ons and choose two add-ons together. | 同批新增至少两个不同附属，主包 ID 不变 |
| 4 | addon-toggle → addon-list | 折叠已启用列表 | 点右箭头，看看启用了哪些附属包。 | Select the right arrow to see which add-ons are enabled. | 列表展开且名称与启用记录一致 |
| 5 | appearance → icon-picker | 选中任务 | 从外观打开图标库，搜索包里的物品并选作图标。 | Open the icon library under Appearance. Find an imported item and use it as the icon. | 任务图标变为此次导入的物品 ID |
| 6 | appearance → icon-picker | 预备另一图标 | 包里的方块也能当图标。选一个方块，看看节点怎么变。 | Imported blocks work too. Pick a block to change the quest node. | 图标为导入的方块 ID 且节点显示匹配贴图 |

若自选包缺少所需种类，提示“切换到示例包 / Switch to sample packs”，由用户确认后在临时目录补齐该步前提，也可跳过。

### 详情内编辑 / Editing in details

选章页在“资源”之后、“做任务”之前插入本章，卡片标注“推荐先看 / Recommended first”。章内进度为 1/7 至 7/7。推荐不限制顺序。本章和“做任务”各自从独立样例开始，可单独重看。“做任务”的属性栏流程、十步内容和进度不变。

在示例项目当前页准备一个图标为书、无条件和奖励的练习任务。始终按任务 ID 和条目 ID 追踪本次修改。示范、练习分别从步首快照开始，练习成功后沿用其结果。跳过时在示例中补齐下一步所需的基线。仅引导预览允许练习任务暂时没有条件，正式导出仍拦截空条件。条目浮窗在右侧亮起，同时保留可操作的条目亮区，点同一条目图标收起。图标库单选时点击即确认。下表箭头依次列出真实控件的 `data-tour`。普通详情、加号菜单和右键菜单用 dim。进入原生对话框时切到 ring，整块面板明亮，操作权限只给当前控件。对话框关闭后回到 dim 并照亮结果。

|步与目标|准备状态与模式|中文气泡|English|完成条件与结果亮区|
|---|---|---|---|---|
|1 打开 · `link-source` → `detail-editor`|编辑视图，练习节点可见，详情关闭。dim|双击任务节点，就能在详情里直接编辑。|Double-click the quest node to edit it in the details view.|编辑器已就绪，打开的任务 ID 与练习任务一致。照亮详情。|
|2 条件 · `detail-add-condition` → `detail-collect` → `resource-search` → `pick-minecraft:stone` → `resource-confirm` → `detail-stone`|详情条件区为空。dim → ring（资源选择器、条件浮窗）→ dim|点条件旁的加号，选“收集”，再选石头。查看浮窗，再点石头收起。|Click + next to Conditions, choose Collect, then select Stone. Review the pop-up, then click Stone again to close it.|条件净增一条，新增收集目标为 `minecraft:stone`、数量 1。照亮详情里的石头。|
|3 物品奖励 · `detail-add-reward` → `detail-item` → `resource-search` → `pick-minecraft:diamond` → `resource-confirm` → `detail-diamond`|详情奖励区为空。dim → ring（资源选择器、奖励浮窗）→ dim|点奖励旁的加号，选“物品”，添加一颗钻石，再点钻石收起浮窗。|Click + next to Rewards, choose Item and add one diamond. Click the diamond again to close the pop-up.|奖励净增一条，新增物品为 `minecraft:diamond`、数量 1。照亮钻石奖励。|
|4 快改数量 · `detail-diamond` → `detail-quantity` → `detail-count` → `detail-count-confirm`|详情显示上一步的钻石。dim → ring（数量对话框）→ dim|右键点钻石，选“数量”，填 4 并确认。|Right-click the diamond, choose Quantity, enter 4 and confirm.|同一条钻石奖励数量变为 4，奖励总数不变。照亮更新后的数量。|
|5 自选 · `detail-add-reward` → `detail-choice` → `detail-options`|详情已有钻石奖励，尚无自选。dim → ring（奖励浮窗）→ dim|从奖励加号选“自选”。在浮窗里查看两个选项，玩家只能领其中一个。再点自选图标收起。|Choose Choice from the Rewards + menu. Review the two options in the pop-up. Players can claim one of them. Click the choice icon again to close it.|新增一条 `choice`，含两个有效选项，原钻石奖励不变，浮窗已关闭。照亮自选奖励。|
|6 图标 · `detail-edit` → `detail-icon` → `icon-search` → `icon-result` → `detail-edit`|详情显示书图标，编辑菜单关闭。dim → ring（图标库）→ dim|点“编辑”，打开图标库，选钻石。再点“编辑”收起浮窗。|Click Edit, open the icon library and select Diamond. Click Edit again to close the pop-up.|任务图标已从书变为钻石，奖励未变。照亮详情图标。|
|7 查看 · `detail-close` → `player-toggle` → `preview-node` → `player`|编辑详情打开，前六步结果齐备。dim|关闭编辑详情，切到玩家视角，打开刚改的任务。更多设置在编辑视图的右侧属性栏。|Close details, switch to Player view and open the quest you edited. For more settings, use the right-hand Properties panel in Edit view.|玩家预览打开同一任务，图标、收集条件、4 颗钻石和自选奖励与当前项目一致。照亮玩家详情。|

验收时在中文、英文浏览器各自独立启动本章，跑完七步示范和七步真实练习。逐步核对项目数据、目标高亮、结果和输入限制。取消选择、改错条目、数量不符或仅打开菜单不得通过。检查从两章任一章进入另一章及单章重看时数据与进度互不污染，退出后用户项目和偏好不变。

### 做任务 / Building quests

| 步 | data-tour | 准备 | 简体中文 | English | 练习完成条件 |
|---|---|---|---|---|---|
| 1 | canvas | 定位空白处 | 双击画布空白处，添加一个任务。 | Double-click an empty spot on the canvas to add a quest. | 当前页任务数加一且有新 ID |
| 2 | canvas | 选中可移动节点 | 把选中的任务拖到右边一格。 | Drag the selected quest one grid space to the right. | 同一节点横坐标加一格，纵坐标不变 |
| 3 | link → link-target | 打开起点右键菜单 | 选“点击以连接任务”，再点后一个任务，让它依赖前一个。 | Start a connection, then select the next quest to make it depend on the first. | 终点前置集合新增起点 ID |
| 4 | conditions → condition-picker → conditions | 展开条件 | 添加收集条件，把目标设为 4 个石头。 | Add a collection condition for four stone blocks. | 新条件为收集，目标石头，数量 4 |
| 5 | rewards → reward-picker → rewards | 展开奖励 | 添加物品奖励，送给玩家一颗钻石。 | Add an item reward of one diamond. | 新奖励为钻石且数量 1 |
| 6 | rewards → choice-options | 备好两种物品 | 添加自选奖励，让玩家从两项里选一项。 | Add a choice reward so players can pick one of two options. | 新自选组有两个不同有效选项 |
| 7 | rewards → random-pool | 备好两个候选 | 添加随机奖励，给第一项两倍权重，开启抽奖动画。 | Add a random reward. Give the first entry twice the weight and enable the draw animation. | 两项正权重比为 2∶1 且动画开启 |
| 8 | rarity | 选中普通物品奖励 | 把奖励的稀有度调为稀有。抽取概率仍由权重决定。 | Set the reward to Rare. Weights still determine the odds. | 目标稀有度为 rare，权重未变 |
| 9 | appearance → icon-picker | 展开外观 | 选择一本书作为任务图标。 | Choose a book as the quest icon. | 节点图标已改为书 |
| 10 | visibility | 展开内容 | 换一种可见性规则，控制玩家何时看到任务。 | Change the visibility rule to control when players see this quest. | 任务可见性变为另一有效值 |

### 预览与导出 / Preview and export

| 步 | data-tour | 准备 | 简体中文 | English | 练习完成条件 |
|---|---|---|---|---|---|
| 1 | player-toggle → player | 编辑模式 | 切到玩家视角，看看游戏里的任务书布局。 | Switch to Player view to check the quest book layout. | 已进入玩家视角且预览生成成功 |
| 2 | player → quest-detail | 展示任务页 | 点一个节点，核对玩家看到的条件和奖励。 | Select a node to check the conditions and rewards players will see. | 详情对应所选任务 ID |
| 3 | site-language | 关闭详情 | 在顶栏换一种网站语言。菜单会变，任务文本保持原样。 | Change the site language in the top bar. Menus change while quest text stays the same. | 网站语言改变，预览语言不变 |
| 4 | preview-language | 展示双语任务 | 切换预览语言，查看另一种语言的任务文本。编辑时也使用这个语言。 | Change the preview language to see the quest text you’ll edit in that language. | 预览语言及任务译文改变，网站语言不变 |
| 5 | validation | 编辑模式，有警告 | 点顶栏警告数查看校验结果。导出前先修复错误。 | Select the warning count in the top bar. Fix errors before exporting. | 校验面板打开并显示当前项目结果 |
| 6 | open-export → export | 无阻断错误 | 打开导出附加包，核对版本和皮肤。练习到这里就停，不会下载。 | Open Export add-on and check the version and skin. Practice stops before download. | 对话框打开，版本不变，无下载 |
| 7 | install-order | 关闭导出，显示引导内排序卡 | 排好安装顺序。用 Minecraft 打开 .mcaddon，等导入成功，再到世界设置启用行为包、资源包和所需主包。 | Put the steps in order. Open the .mcaddon with Minecraft, wait for import, then enable the behavior and resource packs and required main packs in world settings. | 卡片顺序为打开、导入成功、启用；不访问游戏或文件系统 |

### 进阶 / Advanced

| 步 | data-tour | 准备 | 简体中文 | English | 练习完成条件 |
|---|---|---|---|---|---|
| 1 | mode | 简易模式 | 切到高级模式，展开更多编辑选项。随时可以切回简易模式。 | Switch to Advanced for more options. You can return to Simple anytime. | 编辑级别变为高级 |
| 2 | skin | 打开皮肤面板 | 换一种任务书皮肤，查看游戏界面的变化。 | Change the quest book skin to see how the game interface changes. | 示例皮肤 ID 改变 |
| 3 | theme | 打开视图菜单 | 切换编辑器主题。任务书皮肤会保持原样。 | Switch editor themes. The quest book keeps its skin. | 临时主题改变，皮肤 ID 不变 |
| 4 | graph-background | 打开皮肤面板 | 用示例 PNG 设置任务图背景。 | Use the sample PNG as the quest graph background. | 背景引用更新且图片加载成功 |
| 5 | bounty | 启用榜单，回到任务页 | 点左栏悬赏榜，在右栏找到悬赏池。 | Select the bounty board on the left and find its pools on the right. | 右栏显示悬赏池且任务属性已关闭 |
| 6 | bounty-pool | 展开一个池 | 调高悬赏池权重，让这个池更容易被抽到。 | Increase the pool weight to make this pool more likely to be drawn. | 对应池权重高于原值且有效 |
| 7 | bounty-settings | 展开榜单设置 | 修改刷新间隔，安排下一次定时刷新。 | Change the interval between scheduled board refreshes. | 刷新间隔改变且为有效正值 |

## 分阶段验收

本次仅提交规范，作者确认后分两次实现。两次都运行类型检查、完整单测、构建和浏览器套件，PR 附简体中文说明和录屏或截图。

1. **动效和去闪烁**。保留现有 13 步流程。Chrome 从点击前一帧到交接结束用 requestAnimationFrame 逐帧检查 DOM，覆盖前进、后退、快速换步、延迟渲染、目标卸载、超时、菜单到预览、原生弹窗和减少动态效果。截图仅作 PR 附件，不做像素断言。逐帧检查高亮框可见、开孔宽高均大于 0，除操作后无可见结果外，不能有一帧全屏压暗无框；等待时矩形不变，过渡后与目标对齐。减少动态效果时无中间位移帧。
2. **章节、示范和练习**。中英文分别从选章页独立启动各章，自动跑完所有示范。逐步验证恢复基线后不能直接通过，错误操作不放行，正确操作才启用下一步。覆盖暂停、继续、重播、提示、跳过、回退、章节重看、锁区点击和键盘拦截。校验样例来源、大小、单选主包、批量追加、图标映射、自选包取消和失败、导入中退出。通过内置文件测试，不提交第三方包。

语言验收覆盖中文及英文浏览器、手选网站语言覆盖浏览器和用户预览语言与网站不同。第一阶段逐步断言现有只读流程三者一致。第二阶段逐步断言各章三者一致（仅上述两步操作中例外），分别完成第 3、4 步练习并点下一步，检查两项语言恢复为各自步首值且气泡一致，同时覆盖回退、返回章节、跳过与 Esc。两阶段均比对退出前后的用户语言设置。

两阶段保留首次提示、二次加载、文件菜单重开、窄屏无入口、存储异常、滚动和缩放对齐、遮罩不关闭以及 Esc 退出测试。对完成、跳过、异常退出和刷新，比较用户项目、资源库、启用列表、持久记录及偏好，检查无额外写入（仅允许看过标记）、无下载或版本变化。正常返回还要核对未保存编辑、撤销历史和焦点。

## 实测修订 · 节奏、输入与结果

默认正常速度，气泡提供慢、正常、快。每个子动作都等高亮开孔与目标连续两帧对齐、气泡完全可见后再移动指针。正常速度移动 600 ms，点击前停 300 ms，响应完成后停 500 ms，逐字间隔 70 ms。最后展示结果 800 ms 再进入练习。慢速和快速分别延长和缩短等待，移动至少 600 ms。减少动态效果时直接执行，不逐字或模拟等待。

练习的文本、数字和搜索输入框显示灰色建议，并提示“按 Tab 填入”。空值或建议值的片段可用 Tab 补全，通过原输入事件更新，失焦提交型字段同时提交。其余 Tab 按焦点顺序移动，Shift+Tab 保留反向导航。拖动仅检查起点权限，捕获后允许移动和松开，取消、失去捕获、离开示例和重置时清除拖动状态。

按可见边界定位，逐层裁切滚动容器，计入 iframe、缩放和变换，稳定后四边误差不超过 2 CSS 像素。中间操作后转到下一目标。最后操作后转到下表首个可见结果，并同时挖亮其余结果。结果不开放输入权限。目标卸载、隐藏或零尺寸时不能留下空框，无下一个目标或结果时淡出框，保留气泡。等待正常换步时保持上一有效框。

|章节|按步骤顺序列出的结果区域（+ 表示同时显示）|
|---|---|
|入门|1 画布 + 侧栏；2 选中节点 + 属性；3 新项目标题；4 新标题；5 备份菜单关闭后淡出；6 恢复的标题 + 画布|
|资源|1 文件菜单；2 主包目录；3 主包及附属目录；4 附属列表；5 物品节点 + 外观；6 方块节点 + 外观|
|详情内编辑|1 编辑详情；2 石头条件；3 钻石奖励；4 数量；5 自选奖励；6 详情图标；7 玩家详情|
|做任务|1 画布 + 属性；2 拖动后的节点；3 连线所在画布；4 条件区；5 物品奖励区；6 自选奖励区；7 随机奖励区；8 稀有度；9 节点 + 外观；10 可见性 + 节点|
|预览与导出|1 玩家预览；2 玩家详情；3 网站顶栏 + 任务树；4 预览语言 + 任务树；5 校验面板；6 导出对话框；7 安装排序卡|
|进阶|1 模式 + 属性；2 皮肤 + 画布；3 主题 + 画布；4 背景设置 + 画布；5 悬赏属性；6 池权重；7 刷新间隔|

## 滚动定位和弹窗亮度

- 示范和练习共用定位流程。每次切换操作目标、展开分区或显示结果时，从最近的可滚动容器向外检查属性栏、任务树、弹窗正文和内部资源列表。完整显示目标，上下各留至少 48 CSS 像素。空间不足时优先完整显示，目标高于视口时从顶部开始显示。固定操作栏不随正文滚动。
- 新增条件和奖励后先展示新卡片，结果聚焦本次新增的卡片。平滑滚动时框和开孔逐帧跟随，滚动稳定后才播放动作、开放练习或判定完成。减少动态效果时立即定位。气泡避开操作目标和所有可见结果，空间受限时优先停靠在属性栏左边。
- 每步配置显示模式。通常用 dim 压暗亮区外的页面。ring 用引导遮罩压暗弹窗外的页面，按当前弹窗面板的可见边界完整开孔，原生 ::backdrop 透明。高亮框只圈当前目标。练习时仅当前目标可操作，面板内其他控件和面板外的页面均锁定。ring 不改变焦点、点击、滚轮、键盘和拖动权限。含弹窗的步骤只在弹窗打开期间用 ring，关闭后恢复 dim，弹窗内新增目标默认继承 ring。

|章节|使用 ring 的步骤及弹窗|
|---|---|
|入门|3 新建项目、6 导入备份|
|资源|5 物品图标、6 方块图标的图标库|
|详情内编辑|2–3 资源选择器和条目浮窗、4 数量对话框、5 自选奖励浮窗、6 图标库|
|做任务|4 收集条件的类型和资源选择器、5 物品奖励的资源选择器、6 自选和 7 随机的奖励类型选择器、9 外观的图标库|
|预览与导出|6 导出附加包对话框|
|进阶|无。普通下拉菜单保持 dim|

浏览器分别在示范与练习中检查做任务第 4–10 步的滚动边界及气泡避让。在资源选择器检查面板整块明亮、外部页面压暗、原生背景透明、框对齐，以及面板内非目标和面板外的输入均被拦截。

## 冷启动与步骤交接

- 详情条目浮窗沿用普通编辑器的锚点和上下定位规则。引导中限制过高浮窗的可视高度，内容可滚动。气泡避让浮窗和当前图标，浮窗与图标间距不超过 16 CSS 像素。
- 生产构建提供仅供预览的素材合包，正式导出仍按原清单校验与加载。普通编辑时若详情尚不可用，预览显示“正在准备… / Preparing…”，只保留最后一个任务 ID，就绪后打开一次。切换项目或离开编辑视图清除请求，失败时显示错误。
- 示例初始化、步首恢复和目标等待期间，气泡显示“正在准备… / Preparing…”。锁住示例和步骤按钮，丢弃输入，不重放。就绪后才示范或允许练习。练习只认本轮激活后的操作，完成后需明确点击下一步。详情加载超时或失败不得连跳，失效轮次的异步操作不得驱动当前步骤。
