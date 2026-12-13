export const chapters = [
  {
    title: "入门",
    steps: [
      {
        id: "page",
        text: "左栏按系列、章节和页面组织任务。选另一页看看中间的画布。",
      },
      {
        id: "select",
        text: "点一个任务，右栏会显示它的属性。",
      },
      {
        id: "create",
        text: "选“新建”，给空白项目起名，再确认。",
      },
      {
        id: "rename",
        text: "双击改名，按回车。平时会自动保存在本浏览器，练习只存到内存。",
      },
      {
        id: "backup",
        text: "换设备前先导出 JSON 备份。这里试一次，不会下载文件。",
      },
      {
        id: "restore",
        text: "选择导入备份，用示例文件恢复任务书。",
      },
    ],
  },
  {
    title: "资源",
    steps: [
      {
        id: "file",
        text: "打开“文件”，找到导入主包和主包文件夹的入口。",
      },
      {
        id: "main",
        text: "选一个主包。可以用示例，也可以选自己的 .mcaddon、.mcpack 或 .zip。",
      },
      {
        id: "append",
        text: "点击“追加附属”，一次选两个附属包。",
      },
      {
        id: "addons",
        text: "点右箭头，看看启用了哪些附属包。",
      },
      {
        id: "item",
        text: "从外观打开图标库，搜索包里的物品并选作图标。",
      },
      {
        id: "block",
        text: "包里的方块也能当图标。选一个方块，看看节点怎么变。",
      },
    ],
  },
  {
    title: "做任务",
    steps: [
      {
        id: "add",
        text: "双击画布空白处，添加一个任务。",
      },
      {
        id: "drag",
        text: "把选中的任务拖到右边一格。",
      },
      {
        id: "link",
        text: "选“点击以连接任务”，再点后一个任务，让它依赖前一个。",
      },
      {
        id: "collect",
        text: "添加收集条件，把目标设为 4 个石头。",
      },
      {
        id: "reward",
        text: "添加物品奖励，送给玩家一颗钻石。",
      },
      {
        id: "choice",
        text: "添加自选奖励，让玩家从两项里选一项。",
      },
      {
        id: "random",
        text: "添加随机奖励，给第一项两倍权重，开启抽奖动画。",
      },
      {
        id: "rarity",
        text: "把奖励的稀有度调为稀有。抽取概率仍由权重决定。",
      },
      {
        id: "icon",
        text: "选择一本书作为任务图标。",
      },
      {
        id: "visibility",
        text: "换一种可见性规则，控制玩家何时看到任务。",
      },
    ],
  },
  {
    title: "预览与导出",
    steps: [
      {
        id: "player",
        text: "切到玩家视角，看看游戏里的任务书布局。",
      },
      {
        id: "detail",
        text: "点一个节点，核对玩家看到的条件和奖励。",
      },
      {
        id: "site-language",
        text: "在顶栏换一种网站语言。菜单会变，任务文本保持原样。",
      },
      {
        id: "preview-language",
        text: "切换预览语言，查看另一种语言的任务文本。编辑时也使用这个语言。",
      },
      {
        id: "validation",
        text: "点顶栏警告数查看校验结果。导出前先修复错误。",
      },
      {
        id: "export",
        text: "打开导出附加包，核对版本和皮肤。练习到这里就停，不会下载。",
      },
      {
        id: "install",
        text: "排好安装顺序。用 Minecraft 打开 .mcaddon，等导入成功，再到世界设置启用行为包、资源包和所需主包。",
      },
    ],
  },
  {
    title: "进阶",
    steps: [
      {
        id: "mode",
        text: "切到高级模式，展开更多编辑选项。随时可以切回简易模式。",
      },
      {
        id: "skin",
        text: "换一种任务书皮肤，查看游戏界面的变化。",
      },
      {
        id: "theme",
        text: "切换编辑器主题。任务书皮肤会保持原样。",
      },
      {
        id: "background",
        text: "用示例 PNG 设置任务图背景。",
      },
      {
        id: "bounty",
        text: "点左栏悬赏榜，在右栏找到悬赏池。",
      },
      {
        id: "pool",
        text: "调高悬赏池权重，让这个池更容易被抽到。",
      },
      {
        id: "refresh",
        text: "修改刷新间隔，安排下一次定时刷新。",
      },
    ],
  },
] as const;
