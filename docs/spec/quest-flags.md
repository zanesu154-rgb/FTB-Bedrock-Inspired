# 任务属性（v2 草案）

## 1. 目标

支持支线、保密节点、可重复任务和自动领奖。保密状态仅控制任务书呈现，不作为加密机制。问号框的表现参考 WUPO 的 `hidden`，前瞻模式借鉴 BA 的设计思路。

## 2. 数据结构（Zod 字段与默认值）

根配置使用 `schemaVersion: 2`。任务严格对象扩展以下可选字段，缺失时采用右列语义。页面增加可选 `visibilityMode: "all" | "lookahead"`，缺省为 `all`，属于页面默认可见模式。

| 字段 | 类型与缺省 |
| --- | --- |
| `optional` | 布尔值，缺省 `false` |
| `visibility` | `"visible" \| "secret" \| "hidden"`，缺省 `visible` |
| `repeatable` | 严格对象 `{cooldownSec: 正安全整数}`，整个对象缺省表示只完成一次。启用时必填，编辑器预填 300 秒 |
| `autoClaim` | 布尔值，缺省 `false` |

## 3. 校验规则

- `cooldownSec` 至少为 1，暂定上限 31,536,000 秒；冷却按真实时间计算。`autoClaim` 无奖励时提示无效果。
- 可选任务不计入章节完成度和章节待领取红色感叹号。它的普通前置与后续依赖照常检查，缺失引用及成环仍报错。
- 公开节点、保密节点和绑定后的连线都占原有静态控件预算。检查隐藏节点、列表、无障碍点击和两类角标，避免仅藏节点图片而留下可点击区域。

## 4. 编辑器界面

属性区新增「可选任务」「可见性」「可重复」「自动领奖」，页面属性中设「全部显示／前瞻」。编辑视图始终能选中所有节点；玩家视角用模拟进度展示以下规则。

- `all` 显示常规节点。依赖尚未满足的 `secret` 显示问号框及「？？？」且不打开真实详情，`hidden` 完全不显示，连接其任一端的线也不显示。依赖满足后显示真实节点。
- `lookahead` 仅显示自身、任一父节点或任一祖父节点已完成的节点。无依赖的起点作为种子显示，避免空白页。在前瞻路径上仍未解锁的 `hidden` 不展示，并截断经过该节点的路径；独立路径仍可生效。已被选中的条目在状态变化后重新确认可见性。
- 可重复任务在详情展示冷却余量。自动领奖的失败或待处理奖励继续按详情状态展示。

## 5. 导出（JSON UI 与脚本）

箱子 UI 静态生成，沿用贴图路径后缀协议，不新增标签语法或额外槽位。节点槽的 `#hover_text` 按可见性写入三类贴图路径：

- 公开可见：维持 `textures/tzgq/start_frame_<shape>_<state>`
- 保密（`secret`）：`textures/tzgq/start_concealed_secret_<shape>`（导出时按形状复用锁定框贴图），运行时不附带动作（物品数量 1）
- 隐藏（`hidden`）：`textures/tzgq/start_concealed_hidden`（导出时生成 1×1 全透明贴图），运行时不附带动作（物品数量 1）

任务节点内的图标、按钮（`press`）绑定 `(not hasTag("_concealed"))`；问号贴图 `secret_mark`（`textures/tzgq/secret_mark`，锚点 `center`、偏移 `[0, 0]`）绑定 `hasTag("_concealed_secret")`；锁定遮罩与锁图标沿用 `hasTag("_locked")`，完成/待领角标沿用精确路径匹配，所有表达式均不使用 ` or `。隐藏节点由于底框透明且按钮隐藏，整体不可见也不可点击。

任一端节点为 `hidden`（或因前瞻规则不可见）时，运行时将该连线槽写成 `textures/tzgq/edge_hidden`（共享 1×1 全透明贴图）；两端重新可见时恢复按进度计算的连线贴图。按钮 `hover_control` 内的跨格子绑定实机不生效，所以悬停彩线副本不带 `collection_index` 与 `bindings`，改为在导出时静态排除可能隐藏的连线（任一端 `visibility` 为 `"hidden"`，或所在页 `visibilityMode` 为 `"lookahead"`）；`visibility` 为 `"secret"` 的端点照常生成。

```text
page_layer（保留原任务集合上下文）
├─ 连线贴图（绑定连线槽：edge_<id>_<state> 或 edge_hidden）
└─ 任务（collection_panel，不带 collection_index）
   ├─ frame（#texture 绑定本槽：start_frame_* / start_concealed_secret_* / start_concealed_hidden）
   ├─ icon（#visible = not hasTag("_concealed")）
   ├─ secret_mark（textures/tzgq/secret_mark，center 锚点，#visible = hasTag("_concealed_secret")）
   ├─ locked_shade / locked_icon（#visible = hasTag("_locked")）
   ├─ claimable / complete 角标（#visible = 精确贴图匹配）
   └─ press 按钮（collection_index = 本槽，#visible = not hasTag("_concealed")）
      └─ highlight
         ├─ glow（节点悬停高光）
         └─ hover_edge_*（静态排除 hidden 端点及 lookahead 页连线，不带 bindings）
```

列表弹窗（`modal_quest`）在槽位写入 `|hidden|`、`|<state>|` 或 `|secret|`（后两类不可点时不发动作槽）：`hidden` 行整行关闭，`secret` 行隐藏原图标/标题/按钮并显示 `tzgq.ui.secret_quest`（`？？？` / `???`）。开详情、列表进入和批量领取前，服务端均按当前快照复验可见性，仅 `visible` 任务可打开或领取。

## 6. 运行时与存档（DP 键、记录格式）

沿用 v1 的单人和队伍任务键。任务记录新添可选 `cycle`（非负安全整数，缺省 0）及 `claimedAt`（最后一项奖励成功领取的 UTC 毫秒，未领奖时缺省）。无奖励任务完成即视为本轮已结算。队伍由全体成员共用一轮和冷却，任何成员领取的一项奖励本轮都已领取，同一队伍不会每人各发一套。

所有奖励成功领取后才启动冷却，存在待处理意图时不重置。达到 `claimedAt + cooldownSec × 1000` 后在首次访问或有效事件时以事务清除该轮的 `complete`、条件与奖励记录以及 `claimedAt`，递增 `cycle`，并重新按依赖判定能否开始。已完成的下游任务不回滚；已达成过结算的重复前置用 `cycle > 0` 继续满足依赖，避免冷却重置让后续章节重新上锁。确认操作校验 `revision` 和 `cycle`，旧轮弹窗不能领取新轮奖励。

`autoClaim` 由触发任务完成且仍有资格的玩家作为领取人。 把已领完奖励的旧任务改为可重复时，如果没有历史领奖时间，以升级后第一次确认旧记录已结算的时间作为冷却起点；仍待领的旧任务按这一轮继续。队伍奖励也发给这一名成员，通过现有待处理意图和事务保证同一轮只结算一次。玩家离线、已离队、发放失败或没有明确玩家来源时，未发的奖励保留手动领取；不得自动重放结果不明的发奖意图。

## 7. 迁移与兼容

共用流程见 [v2 迁移与兼容](migration-v2.md)。本阶段新增任务的 `optional`、`visibility`、`repeatable`、`autoClaim`，页面的 `visibilityMode`，以及进度记录的可选 `cycle`、`claimedAt`。

## 8. 测试与游戏内验收清单

- [ ] 覆盖缺省、已解锁/未解锁、两层前瞻、隐藏祖先截断、跨页状态和可选任务统计。
- [ ] 检查导出槽位、禁用 ` or `、蒙层与可见绑定；验证任一端隐藏和恢复时只更新该连线原有的状态槽；实机在鼠标、触屏和手柄上点击隐藏区域和保密占位，确认不会进入详情。
- [ ] 两名队员同时领奖，确认同一轮无重复发放。验证冷却重启、重启世界续读、跨轮旧弹窗和自动领奖失败。
- [ ] 用已有 v1 记录验证升级后普通任务和奖励状态保留。

## 附录：连线绑定

只有当实机证明单槽方案不可行时，才评估跨槽绑定。
