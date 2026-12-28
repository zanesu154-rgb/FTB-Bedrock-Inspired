# 外部附加包接入指南（BTB Script Event 接口）

本文面向需要与 **BTB（Beat The Bedrock）任务书** 联动的基岩版附加包作者。BTB 提供三个基于 `scriptevent` 的标准通道，无需修改 BTB 自身代码即可完成自定义条件上报、历史进度补发以及与现有任务系统的和平共存。

---

## 1. 上报任务达成：`tzgq:signal`

当任务配置了 `script_event` 条件（例如 `eventId: "wupo:realm_up_4"`）时，外部附加包或命令只需向 `tzgq:signal` 发送该 `eventId`。

### 发送方式

- **命令方式**（必须通过 `/execute as <玩家>` 指定在线玩家为来源）：
  ```mcfunction
  /execute as @s run scriptevent tzgq:signal wupo:realm_up_4
  ```
- **脚本方式**（通过玩家对象执行命令）：
  ```js
  player.runCommand("scriptevent tzgq:signal wupo:realm_up_4");
  ```

### 约束与安全规则

1. **必须以在线玩家为来源**：BTB 只接受 `sourceEntity` 为有效在线玩家的事件。以下来源会被直接忽略：
   - `system.sendScriptEvent("tzgq:signal", ...)`（无玩家来源）
   - 命令方块直接运行 `scriptevent tzgq:signal ...`（未带 `execute as <玩家>`）
   - 服务端控制台直接执行
2. **载荷格式**：消息去掉首尾空白后必须正好是一个合法的 `ResourceId`（格式 `^[a-z0-9_]+:[a-z0-9_./]+$`，最长 128 字符，不能包含空格或多段参数）。
3. **命名建议**：请使用自己附加包的命名空间（例如 `wupo:realm_up_4`、`myaddon:boss_slain`），避免与其他附加包冲突。
4. **幂等与解锁保护**：只有当该任务对当前玩家（或所在队伍）**已解锁且未完成**时才会生效；达成后立即锁存，重复发送相同信号不会重复完成。

---

## 2. 历史进度补发请求：`tzgq:request_signal`

如果玩家在任务解锁之前就已经达成了外部附加包里的某个条件（例如早已突破某境界、或已击杀过某首领），之前发送的 `tzgq:signal` 会因为任务尚未解锁而被忽略。

为此，BTB 的轮询调度在发现某位在线玩家存在**已解锁且未完成**的 `script_event` 条件时，会主动广播一次 `tzgq:request_signal`：

- **同一玩家的同一 `eventId` 每次进入世界只发送一次**（仅记录在内存，不写存档）。
- **消息载荷（JSON）**：
  ```json
  {
    "playerId": "-1234567890",
    "playerName": "Steve",
    "eventId": "wupo:realm_up_4",
    "campaignId": "main",
    "questId": "realm_4"
  }
  ```

### 示例：监听补发请求并查询历史标记（WUPO 风格）

```js
import { system, world } from "@minecraft/server";

// 假设外部附加包把历史进度存在玩家动态属性里
function hasReached(player, eventId) {
  if (eventId === "wupo:realm_up_4") {
    return (player.getDynamicProperty("wupo:max_realm") ?? 0) >= 4;
  }
  if (eventId === "wupo:ch7_dialog") {
    return player.getDynamicProperty("wupo:ch7_dialog_done") === true;
  }
  return false;
}

system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
  if (id !== "tzgq:request_signal") return;
  let payload;
  try {
    payload = JSON.parse(message);
  } catch {
    return;
  }
  const { playerId, eventId } = payload ?? {};
  if (!playerId || !eventId || !eventId.startsWith("wupo:")) return;

  const player = world.getAllPlayers().find(p => p.id === playerId);
  if (!player?.isValid) return;

  // 若历史条件已满足，以该玩家为来源回发 tzgq:signal
  if (hasReached(player, eventId)) {
    player.runCommand(`scriptevent tzgq:signal ${eventId}`);
  }
});
```

---

## 3. 和其他任务系统共存：`tzgq:present`

如果你的附加包本身自带任务书或任务 UI，可以通过监听 `tzgq:present` 自动检测当前世界是否同时安装了 BTB：

- **触发时机**：
  1. 世界加载完成后延迟 1 tick 广播一次。
  2. 之后每位玩家首次进入世界（`initialSpawn`）时再广播一次，确保晚加载的附加包也能收到。
- **消息载荷（JSON）**：
  ```json
  {
    "build": "20261207-abcdef",
    "schemaVersion": 2
  }
  ```

收到 `tzgq:present` 后，外部附加包即可关闭自带的任务界面与发奖入口，只保留条件达成判定和 `tzgq:signal` 信号上报逻辑，由 BTB 统一接管任务展示与领奖：

```js
import { system } from "@minecraft/server";

let btbPresent = false;

system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
  if (id !== "tzgq:present") return;
  try {
    const info = JSON.parse(message);
    if (info?.build) {
      btbPresent = true;
      // 可选：记录日志或关闭自带任务界面入口
      console.log(`[MyAddon] Detected BTB (${info.build}), disabling built-in quest UI.`);
    }
  } catch {
    // 忽略非 JSON 载荷
  }
});

export function openBuiltInQuestUi(player) {
  if (btbPresent) return; // 交由 BTB 任务书统一展示
  // ... 原有任务界面逻辑
}
```

---

## 4. 弹窗适配器（Toast Adapter）

由于基岩版 JSON UI 存在两条硬限制——**同一控件上只有一条 `#visible` 绑定生效**，且**多包整段重写同一控件时后加载者会覆盖前者**——多个附加包各自维护独立聊天/标题弹窗极易冲突。因此 BTB 采用**弹窗适配器**模式：运行时优先复用世界里已安装的弹窗系统，只有没有任何外部弹窗可用时才使用 BTB 自带弹窗。

### 运行时检测与优先级

BTB 在脚本启动时通过 `ItemTypes.get` / `ItemTypes.getAll` / `EntityTypes.getAll` 检测已知弹窗包并缓存结果（不在每次通知时重复检测）。当任务属性里的「弹窗样式」为 **自动（`auto`，默认）** 时，按以下优先级选择：

1. **主包（WUPO，`wupo`）**：检测 `ms:book_of_knowledge`、`ms:gongfa_scroll`、`ms:elixir_chenlusui`。
2. **BedrockAdvancements（`ba`）**：检测 `ba:advancement_book` / `ba:book_of_advancements` / `ba:advancements_book` / `ba:book` 或 `ba:` 命名空间物品/实体。
3. **BTB 自带（`btb`）**：兜底方案；若已选中的外部适配器发送失败，也会自动退回 BTB 自带弹窗。

任务属性的「完成弹窗」里可以手动指定 `自动 / BTB 自带 / 主包 / BedrockAdvancements`。同时显示数可配置 1～5（默认 5）。

章节可以单独设置 `completionToast`：`on` 一定通知，`off` 不通知，缺省跟随书本导出开关。书本开关开启，或任一章节为 `on` 时，资源包导出 `ui/hud_screen.json`；两者都关时不导出，脚本也不发送。队伍任务完成时，通知所有在线的同队成员，每人进自己的队列；同一次完成只发一轮，去重记录超过 512 条时删掉最早的一半。保密任务完成后用真实图标和标题；完成后书本里仍然看不见的隐藏任务不通知。

### 各适配器协议格式

| 适配器 | 通道 | 载荷格式 |
| --- | --- | --- |
| **WUPO** | 聊天（`player.sendMessage`） | `{ rawtext: [{ text: "toast." + icon(150, "$") }, { text: bg(50, "$") }, { text: "§e" }, { translate: "tzgq.ui.toast_complete" }, { text: "§r\n" }, { translate: titleKey }] }`，默认底图 `textures/ui/questbook/toast_task`。叠放、上移与聊天隐藏由 WUPO 自行处理。 |
| **BedrockAdvancements** | 标题（`onScreenDisplay.setTitle`） | `"CUSTOMHUD:ba_toast:" + 状态("[i]"/"[o]"/"[h]") + 类别(20, "$" 补齐, 固定 "tzgq_quest") + 标题键(200, "$" 补齐) + 图标(200, "$" 补齐)`。按玩家排队依次发送 `[i]` → `[o]` → `[h]`；BTB 语言包提供 `ba.toast.tzgq_quest=任务完成 / Quest Complete`。 |
| **BTB 自带** | 标题（`onScreenDisplay.setTitle`） | 展示：`"CUSTOMHUD:tzgq_toast:[s]"` 后接最多 5 个槽位。每槽 71 字符：标记字母 `A`～`E` + 状态字母 `i`/`h`/`o`/`u` + 编号 `q0001`（`q` + 4 位数字）+ 图标路径（64 字符，`$` 补齐）。5 槽总长 `24 + 5 × 71 = 379`。全部结束发送 `"CUSTOMHUD:tzgq_toast:[h]"`。每个任务导出语言键 `tzgq.toast.q0001`。在原版 6 个标题/副标题控件上按 `CUSTOMHUD:` 共享约定隐藏原版标题，用全局 `binding_name_override` + `visibility_changed` 锁存到 `#tzgq_toast_title`，并遵守 `customhud:busy`。同时显示数可配置 1～5（默认 5），超出的依次排队；`i` 滑入、`h` 停留、`o` 滑出、`u` 上移。 |

### 其他附加包如何让 BTB 识别你的弹窗

如果你开发了自带 HUD 弹窗系统的附加包，推荐通过以下两种方式之一与 BTB 协作：

1. **遵守 `CUSTOMHUD:` 共享标题约定**（零耦合、开箱兼容）：
   - 你的标题通道弹窗消息统一以 `CUSTOMHUD:<你的前缀>:` 开头。
   - 在 `hud_screen.json` 里仅通过 `modifications`（`insert_back` 到 `bindings`）在以下 6 个控件上写入完全一致的隐藏表达式 `(not (('%.10s' * #hud_title_text_string) = 'CUSTOMHUD:'))`：`hud_title_text/title_frame`、`hud_title_text/title_frame/title`、`hud_title_text/title_frame/title_background`、`hud_title_text/subtitle_frame`、`hud_title_text/subtitle_frame/subtitle`、`hud_title_text/subtitle_frame/subtitle_background`，不要整段重写原版控件。
2. **接入 BTB 适配器列表**：
   - 在你的行为包中公开一个稳定的标识物品或实体 ID（例如 `myaddon:toast_marker` 或你的书本物品 ID），或在世界启动后响应 `tzgq:present` 通过约定的 `scriptevent` 协议声明你的弹窗通道格式（前缀、定长字段长度、状态机时序）。提交 PR 到 BTB 即可在 `ui/toast.js` 中注册对应适配器。

