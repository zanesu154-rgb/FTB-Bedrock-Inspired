# 规范与开发流程

每个功能先提交一份**规范 PR**，改动仅限 `docs/spec/`。规范审核通过后，再提交独立的**实现 PR**，链接已审核的规范并按验收清单提供测试证据。实现时如果发现 API 或实机行为与规范冲突，先更新规范并复审受影响的条款。草案中的字段、预算和行为在审核前均为提案。

[现行 v1 协议](v1-baseline.md)以仓库代码为准。[条件扩展](conditions-v2.md)、[条件修饰：在哪里、什么时候](conditions-when.md)、[任务属性](quest-flags.md)、[依赖与章节](deps-chapters.md)、[奖励扩展](rewards-v2.md)、[第二批游戏内 UI](ui-batch2.md)、[编辑器：仿 Java FTB 的编辑方式](editor-ftb.md)、[悬赏榜](bounty.md)、[多个悬赏榜](multi-bounty.md)、[默认皮肤悬赏榜](bounty-signs.md)、[分支任务](exclusive-quests.md)、[记分板奖励](scoreboard-reward.md)、[条件与奖励各 12 项](twelve-entries.md)、[配方展示](recipe-display.md)、[自定义工作台](custom-stations.md)、[链接任务](linked-quests.md)、[附近机器的能量条件](energy-condition.md)、[全屏任务书](fullscreen-book.md)、[相关任务与描述链接](related-quests.md)、[主菜单抽屉](menu-drawer.md)、[管理员指令](admin-commands.md)、[手机新手引导](phone-tour.md)、[游戏内搜索任务](ingame-search.md)、[附近机器的液体和气体](liquid-gas-condition.md)、[任务画布透明](glass-canvas.md)、[附魔物品条件](enchanted-item-condition.md)、[蓝图皮肤](blueprint-skin.md)、[配色](book-colors.md)、[蓝图皮肤悬赏榜](blueprint-board.md)、[方块底图](block-backdrop.md)、[完成弹窗编辑](toast-editing.md)、[悬赏的弹窗文字与多选改形状](bounty-toast.md)、[附加包里的项目备份](pack-backup.md)、[游戏内编辑](ingame-editor.md)、[指南](guide-book.md)、[任务里的立体方块图](quest-structures.md)、[搭建结构](structure-condition.md)和[使用手册](user-manual.md)为分阶段功能规范，合并规范不会改变编辑器、导出包或游戏存档。

实现顺序为 **依赖与章节 → 任务属性 → 条件扩展 → 奖励扩展 → 第二批游戏内 UI**。每个阶段单独提交一个实现 PR。第一个阶段建立共用的 [v2 迁移与兼容方案](migration-v2.md)，后续阶段沿用该版本。

## 固定模板

每份功能规范按以下顺序写八节。

1. **目标**：说明玩家与任务作者需要的行为和范围。
2. **数据结构**：列出 Zod 字段、类型、必填或可选、默认值及序列化形式。
3. **校验规则**：说明错误和警告、定位字段以及边界值。
4. **编辑器界面**：说明控件、默认显示、键盘和触屏行为、语言和预览。
5. **导出（JSON UI 与脚本）**：说明静态控件、状态绑定、槽位预算、生成数据和脚本 API。
6. **运行时与存档**：列出动态属性（DP）键、归属、记录结构、更新时序和失败行为。
7. **迁移与兼容**：分别说明编辑器项目、备份、新导出包和已有游戏存档。
8. **测试与游戏内验收清单**：列出自动化断言与基岩版实机操作，标明尚未验证的行为和环境。

## 参考来源

- **武破方穹（WUPO）**是作者自己的附加包，可参考其代码和运行机制。引用时注明参考的机制或文件。
- **BedrockAdvancements（BA）**保留所有权利，只借鉴设计思路。禁止复制其代码或文本，字段、交互文案和实现独立编写。
