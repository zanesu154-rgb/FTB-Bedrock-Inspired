# 电脑端新手引导

## 范围与入口

仅在编辑器使用 wide 布局、视口宽度至少 1101 CSS 像素且主指针精细时启用。窄屏、手机和触屏模式不显示提示或入口，也不写看过标记。手机版另行设计。本期不做交互式练习、视频或手机版。

首次加载用户项目成功并且没有其他对话框时，询问“要不要看引导？我们会用示例项目演示，你的项目会保持原样。” / “Take a quick tour? We’ll use a sample project and leave yours untouched.” 提供“开始 / Start”和“跳过 / Skip”。在“文件 → 新手引导 / File → Take a tour”可随时重看。完成、跳过、拒绝提示或按 Esc 时记录 localStorage 的 btb.tour.v1.seen；读取与写入分别使用 try/catch，存储不可用时退回当前会话内存标记，禁止反复弹窗。界面文案跟随网站语言，统一放入 siteLanguage 翻译表。

## 演示隔离

确认开始后才加载内置备份 `public/tour/demo-project.json`（作者本次上传，SHA-256 为 `0748e0a1d11c1b132efda23d7f308ca1289130ce8cc0c4d07f5abc1146adcc89`，系列 beat_the_bedrock，84 个任务，含悬赏）。按需载入。文件上限 2 MB（2,000,000 字节），超出就去掉背景图。用正常备份解析和校验流程创建独立的内存项目和独立撤销栈，禁止调用会写项目列表或切换持久项目的导入操作。用户工作区保留原项目、未保存编辑、选中项、缩放、模式、偏好和历史。演示不注册自动保存、不写 IndexedDB、不改变用户备份或偏好，不执行真实导出。

结束、跳过、切换为不支持的布局、示例解析失败和组件卸载统一取消异步步骤、关闭演示对话框、回收临时资源并恢复原工作区和焦点。丢弃所有示例更改。异常退出不标记完成。刷新时只加载真实项目。

## 呈现与导航

实现放在 src/editor/tour/。目标仅用下表的 data-tour 属性值定位，禁止依赖文字或类名。以当前可见目标的 getBoundingClientRect 为准，固定遮罩挖空并高亮边缘，其他区域压暗。引导为只读，阻止点击穿透。点击遮罩不关闭。气泡优先在目标旁留白处展示，必要时翻转并限制在视口内。监听窗口缩放、捕获阶段滚动和目标 ResizeObserver，逐帧合并重定位，处理动画和对话框顶层。气泡可键盘操作，焦点限制在引导内，读屏可获知进度。

显示“上一步 / Previous”“下一步 / Next”“跳过 / Skip”和进度（如 3/13）。首步禁用上一步，末步改为“完成 / Complete”。Esc 始终等同跳过，优先于编辑器快捷键和对话框默认行为。前进和后退均先还原该步所需状态，滚动目标到可见区域，等布局稳定且矩形非空后再显示。最多等 3 秒，超时沿当前方向跳过，抵达边界时返回可用步骤或安全退出；异步回调不能覆盖更新步骤。

## 步骤

| 进度 | data-tour | 自动准备 | 简体中文 | English |
| --- | --- | --- | --- | --- |
| 1/13 | file | 打开文件菜单 | 在这里新建项目、导入备份，或导出 JSON 备份留作存档。 | Create a project, import a backup, or export a JSON backup for safekeeping. |
| 2/13 | tree | 关闭菜单，展开左栏第一章 | 系列包含章节，章节下是任务页。选择页面切换画布。 | A campaign contains chapters and pages. Select a page to change the canvas. |
| 3/13 | canvas | 编辑模式，显示首个非空页 | 在画布空白处添加任务，拖动节点调整位置。 | Add quests in an empty space and drag nodes to arrange them. |
| 4/13 | link | 选中有后继的节点，打开右键菜单 | 选择“点击以连接任务”，再点另一个任务建立依赖。 | Start a connection here, then select another quest to set a dependency. |
| 5/13 | conditions | 关闭菜单，展开属性栏条件区 | 添加条件，设定玩家需要完成的目标和数量。 | Add conditions and set the targets and counts players must reach. |
| 6/13 | rewards | 切换到奖励区 | 在这里添加奖励，设置物品数量或经验值。 | Add rewards here and set item counts or experience. |
| 7/13 | player | 切到玩家视角，等预览生成 | 从玩家视角查看任务书，检查布局和任务详情。 | Preview the quest book as a player to check the layout and quest details. |
| 8/13 | site-language | 显示顶栏语言入口 | 网站语言决定按钮、菜单和提示的语言。 | Site language sets the language of buttons, menus and hints. |
| 9/13 | preview-language | 显示画布工具栏 | 预览语言决定你正在编辑和预览的任务文本。 | Preview language selects the quest text you edit and preview. |
| 10/13 | validation | 回到编辑模式，显示顶栏校验入口 | 点击警告数查看校验结果，导出前先处理错误。 | Select the warning count to review issues. Fix errors before exporting. |
| 11/13 | mode | 显示顶栏简易和高级切换 | 简易模式显示常用设置，高级模式提供更多选项。 | Simple mode shows common settings. Advanced mode offers more options. |
| 12/13 | bounty | 回编辑模式，打开悬赏榜，高亮左侧入口 | 从这里进入悬赏榜，在属性栏配置悬赏池和刷新规则。 | Open the bounty board here and configure pools and refresh rules in Properties. |
| 13/13 | export | 打开导出对话框，不提交 | 检查版本和导出设置，生成可在游戏中导入的附加包。 | Check the version and export settings to create an add-on for the game. |

## 验收

浏览器覆盖首次提示、十三步前进及返回、目标存在可见、缩放和滚动后对齐、遮罩点击、缺失目标超时、跳过、Esc、完成、二次加载不自动弹出、文件菜单重开、窄屏无入口和存储异常。完成和提前退出都要比对原项目及持久记录，确认修改示例后也无残留。导出步骤仅展示对话框，禁用提交。验证退出后没有下载、项目写入或版本号变化。
