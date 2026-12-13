export const chapters = [
  {
    title: "入门",
    steps: [
      {
        id: "page",
        mode: "dim",
        text: "左栏按系列、章节和页面组织任务。选另一页看看中间的画布。",
      },
      {
        id: "select",
        mode: "dim",
        text: "点一个任务，右栏会显示它的属性。",
      },
      {
        id: "create",
        mode: "ring",
        text: "选“新建”，给空白项目起名，再确认。",
      },
      {
        id: "rename",
        mode: "dim",
        text: "双击改名，按回车。平时会自动保存在本浏览器，练习只存到内存。",
      },
      {
        id: "backup",
        mode: "dim",
        text: "换设备前先导出 JSON 备份。这里试一次，不会下载文件。",
      },
      {
        id: "restore",
        mode: "ring",
        text: "选择导入备份，用示例文件恢复任务书。",
      },
    ],
  },
  {
    title: "资源",
    steps: [
      {
        id: "file",
        mode: "dim",
        text: "打开“文件”，找到导入主包和主包文件夹的入口。",
      },
      {
        id: "main",
        mode: "dim",
        text: "选一个主包。可以用示例，也可以选自己的 .mcaddon、.mcpack 或 .zip。",
      },
      {
        id: "append",
        mode: "dim",
        text: "点击“追加附属”，一次选两个附属包。",
      },
      {
        id: "addons",
        mode: "dim",
        text: "点右箭头，看看启用了哪些附属包。",
      },
      {
        id: "item",
        mode: "ring",
        text: "从外观打开图标库，搜索包里的物品并选作图标。",
      },
      {
        id: "block",
        mode: "ring",
        text: "包里的方块也能当图标。选一个方块，看看节点怎么变。",
      },
    ],
  },
  {
    title: "详情内编辑",
    steps: [
      { id: "d-open", mode: "dim", text: "双击任务节点，就能在详情里直接编辑。" },
      { id: "d-stone", mode: "ring", text: "点条件旁的加号，选“收集”，再选石头。查看浮窗，再点石头收起。" },
      { id: "d-diamond", mode: "ring", text: "点奖励旁的加号，选“物品”，添加一颗钻石，再点钻石收起浮窗。" },
      { id: "d-count", mode: "ring", text: "右键点钻石，选“数量”，填 4 并确认。" },
      {
        id: "d-choice",
        mode: "ring",
        text: "从奖励加号选“自选”。在浮窗里查看两个选项，玩家只能领其中一个。再点自选图标收起。",
      },
      { id: "d-icon", mode: "ring", text: "点“编辑”，打开图标库，选钻石。再点“编辑”收起浮窗。" },
      {
        id: "d-player",
        mode: "dim",
        text: "关闭编辑详情，切到玩家视角，打开刚改的任务。更多设置在编辑视图的右侧属性栏。",
      },
    ],
  },
  {
    title: "做任务",
    steps: [
      {
        id: "add",
        mode: "dim",
        text: "双击画布空白处，添加一个任务。",
      },
      {
        id: "drag",
        mode: "dim",
        text: "把选中的任务拖到右边一格。",
      },
      {
        id: "link",
        mode: "dim",
        text: "选“点击以连接任务”，再点后一个任务，让它依赖前一个。",
      },
      {
        id: "collect",
        mode: "ring",
        text: "添加收集条件，把目标设为 4 个石头。",
      },
      {
        id: "reward",
        mode: "ring",
        text: "添加物品奖励，送给玩家一颗钻石。",
      },
      {
        id: "choice",
        mode: "ring",
        text: "添加自选奖励，让玩家从两项里选一项。",
      },
      {
        id: "random",
        mode: "ring",
        text: "添加随机奖励，给第一项两倍权重，开启抽奖动画。",
      },
      {
        id: "rarity",
        mode: "dim",
        text: "把奖励的稀有度调为稀有。抽取概率仍由权重决定。",
      },
      {
        id: "icon",
        mode: "ring",
        text: "选择一本书作为任务图标。",
      },
      {
        id: "visibility",
        mode: "dim",
        text: "换一种可见性规则，控制玩家何时看到任务。",
      },
    ],
  },
  {
    title: "预览与导出",
    steps: [
      {
        id: "player",
        mode: "dim",
        text: "切到玩家视角，看看游戏里的任务书布局。",
      },
      {
        id: "detail",
        mode: "dim",
        text: "点一个节点，核对玩家看到的条件和奖励。",
      },
      {
        id: "site-language",
        mode: "dim",
        text: "在顶栏换一种网站语言。菜单会变，任务文本保持原样。",
      },
      {
        id: "preview-language",
        mode: "dim",
        text: "切换预览语言，查看另一种语言的任务文本。编辑时也使用这个语言。",
      },
      {
        id: "validation",
        mode: "dim",
        text: "点顶栏警告数查看校验结果。导出前先修复错误。",
      },
      {
        id: "export",
        mode: "ring",
        text: "打开导出附加包，核对版本和皮肤。练习到这里就停，不会下载。",
      },
      {
        id: "install",
        mode: "dim",
        text: "排好安装顺序。用 Minecraft 打开 .mcaddon，等导入成功，再到世界设置启用行为包、资源包和所需主包。",
      },
    ],
  },
  {
    title: "进阶",
    steps: [
      {
        id: "mode",
        mode: "dim",
        text: "切到高级模式，展开更多编辑选项。随时可以切回简易模式。",
      },
      {
        id: "skin",
        mode: "dim",
        text: "换一种任务书皮肤，查看游戏界面的变化。",
      },
      {
        id: "theme",
        mode: "dim",
        text: "切换编辑器主题。任务书皮肤会保持原样。",
      },
      {
        id: "background",
        mode: "dim",
        text: "用示例 PNG 设置任务图背景。",
      },
      {
        id: "bounty",
        mode: "dim",
        text: "点左栏悬赏榜，在右栏找到悬赏池。",
      },
      {
        id: "pool",
        mode: "dim",
        text: "调高悬赏池权重，让这个池更容易被抽到。",
      },
      {
        id: "refresh",
        mode: "dim",
        text: "修改刷新间隔，安排下一次定时刷新。",
      },
    ],
  },
] as const;
