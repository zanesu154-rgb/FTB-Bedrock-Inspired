# 做出第一本任务书

新建项目、添加两个任务、连起来、放上奖励，再导出成附加包。大约 5 分钟。

打开 [beatthebedrock.com](https://beatthebedrock.com/) 就能用，不用安装，也不用注册。下面按电脑写，手机上不同的地方会单独说明。

## 1. 新建项目

1. 点左上角的「☰」，选「{ui.new}」。
2. 填「{ui.projectName}」，「{ui.projectTemplate}」选「{ui.blank}」，再点「{ui.new}」。

![新建项目的窗口](../images/zh_CN/new-project.png)

项目自动保存在这个浏览器里。换设备或清理浏览器之前，先用「☰」里的「{ui.exportJSONBackup}」留一份。

> 想先看看成品，就把模板换成「{ui.sampleTemplate}」，里面是一本做好的任务书。

## 2. 添加任务

1. 在中间的画布上，右键点方框里的空白处。手机上是长按。
2. 选「{ui.newQuest}」，再选「{ui.collect}」。
3. 搜索「橡木原木」并点它，数量填 4，点「{ui.confirm}」。

![右键菜单里的各种条件](../images/zh_CN/new-quest.png)

![选择物品和数量](../images/zh_CN/collect.png)

画布上出现了第一个任务，图标就是要收集的物品。在右边把「{ui.title}」改成「收集木头」，「{ui.description}」写几句话告诉玩家要做什么。手机上，这些设置在画布下方的「{ui.phoneDetails}」里。

用同样的方法，在它右边再加一个任务：收集 1 个工作台。

> 双击空白处也能添加任务，它自带的条件是「{ui.manualCheck}」：玩家自己点一下就算完成。

## 3. 连成一串

连线表示先后：做完前一个，后一个才会打开。

1. 右键点「收集木头」，选「{ui.clickToConnectTasks}」。手机上先点选任务，再点画布下方的「{ui.connection}」。
2. 点「工作台」。

![两个连好的任务](../images/zh_CN/linked.png)

也可以选中一个任务后点画布下方的「+ {ui.successor}」，直接在后面加一个连好的新任务。

## 4. 添加奖励

1. 点「收集木头」。
2. 点右上方「{ui.rewards}」旁边的绿色加号，选「{ui.item}」。
3. 选苹果，数量填 4，点「{ui.confirm}」。

条件也可以用同样的方法添加：点「{ui.conditions}」旁边的绿色加号。一个任务有几个条件时，要全部达成才算完成。

## 5. 看看游戏里的样子

点画布上方的「{ui.playerView}」，再点任务，看到的就是玩家打开的详情。看完点「{ui.edit}」回来继续改。

![玩家视角里的任务详情](../images/zh_CN/player.png)

「{ui.simulateProgress}」可以切换任务的状态，用来检查锁定、可领取和完成时的样子。

## 6. 导出

1. 点右上角的「{ui.exportAddOn}」。手机上是「{ui.exportShort}」。
2. 第一次导出时，这些选项都可以不改。点「{ui.download}」。

![导出窗口](../images/zh_CN/export.png)

右上角显示「{ui.noIssues}」时可以直接导出。有警告时，先点它看看是什么，确认没问题再勾选「{ui.confirmExportWithWarnings}」。有错误时不能导出，要先改好。

下载到的是一个 `.mcaddon` 文件。接着看[装进游戏](install.md)。
