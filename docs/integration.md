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
