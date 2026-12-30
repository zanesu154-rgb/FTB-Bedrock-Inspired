# 第三方版权与授权说明 / Third-Party Notices

本项目（BTB / Beat The Bedrock）的源代码与自有素材采用 [MIT 协议](LICENSE) 开源。以下列出仓库、发布产物及导出附加包中涉及的第三方内容与归属说明。

The source code and original assets of BTB (Beat The Bedrock) are licensed under the [MIT License](LICENSE). This file documents third-party materials and attribution notices applicable to this repository, release artifacts, and exported add-ons.

---

## 中文

### 作者自有音效

`src/assets/challenge.ogg` 来自项目作者本人制作的武破包（WUPO）`sounds/challenge.ogg`，原文件用于章节完成或困难任务等提示，只有实际引用时才随附加包导出。

The project author provided the original WUPO `sounds/challenge.ogg` for chapter and quest completion cues. It is included in exported add-ons only when used.

### 不在 MIT 授权范围内的第三方内容

1. **Minecraft 原版贴图与衍生图标**
   - 范围：`public/skin/vanilla/`（其中 `guide_book.png`、`guide_bar.png` 由原版「书与笔」和经验条的贴图按原版界面拼成，供指南预览使用）、部署时生成的 `editor-art`、侧栏标记 `public/template/Quests_RP/textures/tzgq/sidebar_*.png`（取自原版 arrowLeft、RTX_Sparkle 贴图，含旋转/镜像版本）、导出用冷却角标 `public/template/Quests_RP/textures/tzgq/status_badge_t.png`（原版 timer 贴图）、「日志」皮肤的翻页箭头 `public/template/Quests_RP/textures/tzgq/journal/pat_prev*.png` 与 `pat_next*.png`（Java 版书本的 page_backward、page_forward 贴图，悬停和按下状态由它们改色）、悬赏榜素材 `public/template/Quests_RP/textures/tzgq/bounty/`（告示牌、地图标记、感叹号和屏障），以及 GitHub Release 中分发的原版方块、物品与实体渲染图。
   - 版权与条款：© Mojang Studios / Microsoft。依 [Minecraft 使用准则（Minecraft Usage Guidelines）](https://www.minecraft.net/en-us/usage-guidelines) 使用，**不随本项目的 MIT 协议授权**。本项目与 Mojang Studios 或 Microsoft 无官方关联，亦未获其认可。

2. **mac's Minecraft 字体**
   - 范围：`src/fonts/macsMinecraft-Regular.woff2`（编辑器界面的西文字体，1.03 版，未修改）。
   - 版权与条款：© 2024 macimas（https://macimas.github.io），采用 SIL Open Font License 1.1（OFL-1.1），详见随附的许可证文本 [`src/fonts/macsMinecraft-OFL.txt`](src/fonts/macsMinecraft-OFL.txt)。

3. **Unifont 字体**
   - 范围：`public/fonts/`（编辑器界面与浏览器内玩家预览所使用的 Unifont 16.0.04）。
   - 版权与条款：采用 SIL Open Font License 1.1（OFL-1.1），详见随附的许可证文本 [`public/fonts/unifont-16.0.04-OFL.txt`](public/fonts/unifont-16.0.04-OFL.txt)。

### 归属与参考说明

4. **默认模板相关贴图及默认皮肤素材**
   - 范围：`public/skin/quests/` 及默认皮肤素材。
   - 授权：归入本项目的 [MIT 协议](LICENSE) 范围。

5. **BedrockAdvancements**
   - 说明：仅作为界面与交互设计参考，本仓库不包含其任何代码或素材。

6. **舷窗任务（Porthole Quest）**
   - 范围：`public/template/Quests_RP/textures/tzgq/journal/` 中「日志」皮肤的部分贴图。
     - 直接取自原项目：夹子 `journal_clip`、返回角 `journal_corner_back_default` / `_hover`、羊皮纸画布 `journal_canvas`、分隔线 `journal_divider_full`、节点框 `journal_node_default`、锁 `journal_badge_lock`、图标 `journal_icon_pin` / `journal_icon_graph`、分支线 `journal_tree_*`、连线零件与箭头 `journal_line_*` / `journal_arrow_*` / `journal_fold_*`。
     - 在原素材上修改：书本底图 `journal_book`、返回角按下状态 `journal_corner_back_pressed`、图标框 `journal_icon_frame`、筛选圈 `journal_filter_ring`、`journal_icon_unpin`、关闭按钮 `journal_close_*`、节点框 `journal_node_hover` / `_pressed`、物品格 `journal_slot`、标题分隔线 `journal_title_divider`。
   - 来源：https://github.com/HaooooZhang/Porthole-Quest
   - 版权与条款：Copyright (c) 2026 Aurorisla，采用 MIT 协议，许可证全文见 [`PORTHOLE_QUEST_LICENSE.txt`](public/template/Quests_RP/PORTHOLE_QUEST_LICENSE.txt)。使用「日志」皮肤导出的附加包会自动带上这份文件，再分发时请保留。
   - 更正：从 v1.7.0 起到 2026-12-26 一直没有注明这一来源，早期文档还误写为自绘。特此更正，并向舷窗任务团队致歉。在此期间导出的「日志」皮肤附加包没有带许可文件，请重新导出，或在发布页注明来源。
   - 「日志」版式的设计思路同样受舷窗任务启发；代码为本项目自行编写。
7. **帕秋莉手册（Patchouli）**
   - 更正：从 v1.7.0 到 v2.0.0，仓库和网站文件里的返回箭头 `pat_back` 与 Patchouli 书本贴图里的返回箭头几乎相同，当时没有注明来源。任何界面和导出的附加包都没有用过它。Patchouli 由 Vazkii 等人制作，采用 CC BY-NC-SA 3.0 协议（https://github.com/VazkiiMods/Patchouli ）。特此更正并致歉。
   - 2026-12-29 起换成站长画的回转箭头，箭头尖由本项目重画，用在指南里。

### 关于导出的 `.mcaddon`

使用本工具导出的 `.mcaddon` 附加包中，如包含上述第三方素材（例如 Minecraft 原版贴图/渲染图标，或用户自行导入的其他第三方贴图），这些素材仍受其原有版权与协议约束，不因本项目的 MIT 协议而改变其授权条款。

---

## English

### Third-Party Materials Excluded from the MIT License

1. **Minecraft Vanilla Textures and Derived Icons**
   - Scope: `public/skin/vanilla/` (`guide_book.png` and `guide_bar.png` are put together from the vanilla textures of the book and quill and the experience bar for the preview of guides), `editor-art` generated at deployment time, the sidebar markers `public/template/Quests_RP/textures/tzgq/sidebar_*.png` (vanilla arrowLeft and RTX_Sparkle textures, including rotated/mirrored copies), the exported cooldown badge `public/template/Quests_RP/textures/tzgq/status_badge_t.png` (vanilla timer texture), the page arrows of the Journal skin `public/template/Quests_RP/textures/tzgq/journal/pat_prev*.png` and `pat_next*.png` (page_backward and page_forward of the Java Edition book; the hover and pressed states are recoloured from them), the bounty board assets under `public/template/Quests_RP/textures/tzgq/bounty/` (signs, map marker, exclamation marks, and barrier), and block/item/entity render assets distributed via GitHub Releases.
   - Rights & Terms: © Mojang Studios / Microsoft. Used under the [Minecraft Usage Guidelines](https://www.minecraft.net/en-us/usage-guidelines) and **not licensed under this project's MIT License**. This project is not an official Minecraft product and is not approved by or associated with Mojang Studios or Microsoft.

2. **mac's Minecraft**
   - Scope: `src/fonts/macsMinecraft-Regular.woff2` (Latin font for the editor UI, version 1.03, unmodified).
   - Rights & Terms: © 2024 macimas (https://macimas.github.io). Licensed under the SIL Open Font License 1.1 (OFL-1.1). See the bundled license text at [`src/fonts/macsMinecraft-OFL.txt`](src/fonts/macsMinecraft-OFL.txt).

3. **Unifont**
   - Scope: `public/fonts/` (Unifont 16.0.04 used in the editor UI and in-browser player preview).
   - Rights & Terms: Licensed under the SIL Open Font License 1.1 (OFL-1.1). See the bundled license text at [`public/fonts/unifont-16.0.04-OFL.txt`](public/fonts/unifont-16.0.04-OFL.txt).

### Additional Attribution & Reference Notes

4. **Default Textures and Default Skin Assets**
   - Scope: `public/skin/quests/` and default skin assets.
   - License: Included under this project's [MIT License](LICENSE).

5. **BedrockAdvancements**
   - Note: Consulted strictly as a design reference; this repository contains no code or assets from BedrockAdvancements.

6. **Porthole Quest**
   - Scope: some of the Journal skin textures in `public/template/Quests_RP/textures/tzgq/journal/`.
     - Taken directly: `journal_clip`, `journal_corner_back_default` / `_hover`, `journal_canvas`, `journal_divider_full`, `journal_node_default`, `journal_badge_lock`, `journal_icon_pin` / `journal_icon_graph`, `journal_tree_*`, `journal_line_*`, `journal_arrow_*` and `journal_fold_*`.
     - Modified from the originals: `journal_book`, `journal_corner_back_pressed`, `journal_icon_frame`, `journal_filter_ring`, `journal_icon_unpin`, `journal_close_*`, `journal_node_hover` / `_pressed`, `journal_slot` and `journal_title_divider`.
   - Source: https://github.com/HaooooZhang/Porthole-Quest
   - Rights & Terms: Copyright (c) 2026 Aurorisla, MIT License. Full text: [`PORTHOLE_QUEST_LICENSE.txt`](public/template/Quests_RP/PORTHOLE_QUEST_LICENSE.txt). Packs exported with the Journal skin include this file; please keep it when you redistribute them.
   - Correction: from v1.7.0 until 2026-12-26 this source was not credited, and early documents wrongly described the art as hand-drawn for this project. We correct this here and apologise to the Porthole Quest team. Journal skin packs exported during that time do not contain the license file; please export them again, or credit the source on the download page.
   - The Journal layout was also inspired by Porthole Quest. Its code was written for this project.
7. **Patchouli**
   - Correction: from v1.7.0 to v2.0.0, a back arrow in the files of the repository and the website (`pat_back`) was nearly the same as the one in Patchouli's book texture, without credit. No screen and no exported add-on used it. Patchouli is by Vazkii and contributors, licensed under CC BY-NC-SA 3.0 (https://github.com/VazkiiMods/Patchouli). We correct this here and apologise.
   - Since 2026-12-29 it is a U-turn arrow drawn by the site owner, with an arrowhead redrawn for this project, and used in guides.

### 识别二维码 / Reading QR codes

网站用 [zxing-wasm](https://github.com/Sec-ant/zxing-wasm)（MIT）识别「导入游戏内修改」里的截图，它包含 [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp)（Apache License 2.0）。导出的附加包不包含它们，游戏里的二维码由本项目自己的脚本生成。

The website reads screenshots with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), which contains [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache License 2.0). Exported packs contain neither; the scripts of this project draw the codes in the game.

### Exported `.mcaddon` Packages

When an exported `.mcaddon` package includes any of the third-party materials listed above (such as Minecraft vanilla textures/rendered icons or other user-imported third-party assets), those materials remain subject to their respective licenses and usage terms rather than this project's MIT License.

### 越南语社区名称候选来源 / Vietnamese community names

[Vietnamese Language Pack](https://www.curseforge.com/minecraft-bedrock/texture-packs/vietnamese-language-pack-viet-hoa) · [All Rights Reserved](https://www.curseforge.com/minecraft-bedrock/texture-packs/vietnamese-language-pack-viet-hoa/license)

此社区项目并非 Mojang 官方来源。尚未取得提取和再分发授权，仓库和发布产物均不包含该语言文件或其提取名称。获授权后须先在此记录许可依据、署名和文件 SHA-256，再启用对应索引。

Neither the community file nor names extracted from it are distributed. Explicit permission, attribution and a verified digest are required before inclusion.
