# 任务书透明表单排查

## 内容日志

附件 `error.log` 的 62 条 UI 错误都属于未知属性。三份布局的错误分布如下。行号指日志行号。附件未包含当时导出的 JSON，所以无法给出旧包内 JSON 的物理行号。

| 日志行 | 控件路径 | 报错 |
| --- | --- | --- |
| 17–157 | `long_form → tzgq_layout_acab7b6a93107205` | 23 条 `collection_index`，1 条 `collection_name` |
| 161–277 | `long_form → tzgq_layout_ef551388784dcc39` | 19 条 `collection_index`，1 条 `collection_name` |
| 281–385 | `long_form → tzgq_layout_e5edcecec95cb0dd` | 17 条 `collection_index`，1 条 `collection_name` |

`collection_index` 出现在 `tzgq_edge_*`、`tzgq_action_*` 及其子控件 `tzgq_press`、`tzgq_frame`。旧生成器在第 68、89、98、114 行写入该字段，在第 77 行把 `collection_name` 写入普通 `panel`。普通面板、图片和按钮无法借这些字段成为原版表单工厂的某个按钮实例。日志中的路径显示引擎已找到布局定义并进入 `long_form`。图形页禁用了普通表单分支，而自定义控件没有正确的表单集合上下文，是透明表单最直接的代码解释。运行时的实际呈现仍需在同一基岩版客户端复验。

前 15 行是插件发现与脚本模块版本提升，末尾第 389 行是声音查找的 verbose 记录。附件没有脚本异常堆栈。

## 逐项核查

1. **`_ui_defs.json` 登记。** 输出登记一次 `ui/tzgq/layouts.json`。旧日志能解析出 `tzgq_ui` 控件路径，与登记生效一致。
2. **namespace、控件和引用。** `layouts.json` 使用 `tzgq_ui`，集合工厂引用本包已定义的 `tzgq_items_*`。原版表单依赖按明确名单校验。自检沿引用图检测未定义控件和循环，并校验同级绑定源。复现同类非法字段会阻止打包。
3. **`server_form.json` 路由。** 自定义页面和详情面板是 `server_form.long_form` 下的子控件，与原版表单分支并列。每个标题 token 绑定一个正向 `#visible` 条件，原版表单仅排除这些已知 token。BP 仅在图形布局可用时发送图形 token。
4. **贴图。** RP 本地贴图使用不含扩展名的精确路径。自检查找同大小写的 PNG，并检查绑定表达式中的贴图引用。原版物品和方块使用已知的引擎资源路径。
5. **九宫格。** 称作 `base_size` 的宽高和边距定义是不同字段。旧 `start_hover.json` 的 `[4,4]` 无法容纳四边各 4px 的边距，现已改成实际的 `[16,16]`。生成的外壳、侧栏、详情背景和按钮贴图用同一套切片规则检查。画布里的 16×16 底纹单独平铺。
6. **按钮集合和槽位。** 只有集合工厂声明 `collection_name: form_buttons`。按键通过 `collection_details` 保留原生响应序号。BP 在图形模式的 rawtext 按钮标签前加固定宽度的槽标记，生成的可见条件把各工厂实例路由到其专属控件。动作和边仍按 `layout.js` 顺序写入，自检验证一一对应。
7. **尺寸与层级。** 图形布局、集合工厂和按钮使用正宽高。锚点坐标和尺寸由生成定义控制。外壳、侧栏、画布分别生成，画布底纹裁剪在画布内。连线在任务框和按钮按键层下方，详情面板复用原版表单内容定义。

## 验证范围

浏览器渲染直接读取打包阶段生成的 `layouts.json`、PNG 和切片 JSON。浏览器内对比了预览与下载包的边 PNG 字节，导出自检覆盖了日志中的两类非法属性。实机验收应重新导入新包，在基岩版打开任务书并切到图形模式，核对按钮响应以及新内容日志。

参考了 easy-see-jsonUI 的锚点公式和贴图切分实现，以及 Mojang 原版 `server_form.json` 的集合工厂与点击绑定。

- [easy-see-jsonUI 锚点](https://github.com/zanesu154-rgb/easy-see-jsonUI/blob/215ac9965399c692f7a88a1807da0a18b0a47d8e/src/layout.js#L82)
- [easy-see-jsonUI 切分](https://github.com/zanesu154-rgb/easy-see-jsonUI/blob/215ac9965399c692f7a88a1807da0a18b0a47d8e/src/texture-style.js#L17)
- [Mojang 原版表单](https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/ui/server_form.json)
