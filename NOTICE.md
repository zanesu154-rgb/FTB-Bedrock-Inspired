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
   - 范围：`public/skin/vanilla/`、部署时生成的 `editor-art`、侧栏标记 `public/template/Quests_RP/textures/tzgq/sidebar_*.png`（取自原版 arrowLeft、RTX_Sparkle 贴图，含旋转/镜像版本）、导出用冷却角标 `public/template/Quests_RP/textures/tzgq/status_badge_t.png`（原版 timer 贴图）、悬赏榜素材 `public/template/Quests_RP/textures/tzgq/bounty/`（告示牌、地图标记、感叹号和屏障），以及 GitHub Release 中分发的原版方块、物品与实体渲染图。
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

### 关于导出的 `.mcaddon`

使用本工具导出的 `.mcaddon` 附加包中，如包含上述第三方素材（例如 Minecraft 原版贴图/渲染图标，或用户自行导入的其他第三方贴图），这些素材仍受其原有版权与协议约束，不因本项目的 MIT 协议而改变其授权条款。

---

## English

### Third-Party Materials Excluded from the MIT License

1. **Minecraft Vanilla Textures and Derived Icons**
   - Scope: `public/skin/vanilla/`, `editor-art` generated at deployment time, the sidebar markers `public/template/Quests_RP/textures/tzgq/sidebar_*.png` (vanilla arrowLeft and RTX_Sparkle textures, including rotated/mirrored copies), the exported cooldown badge `public/template/Quests_RP/textures/tzgq/status_badge_t.png` (vanilla timer texture), the bounty board assets under `public/template/Quests_RP/textures/tzgq/bounty/` (signs, map marker, exclamation marks, and barrier), and block/item/entity render assets distributed via GitHub Releases.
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

### Exported `.mcaddon` Packages

When an exported `.mcaddon` package includes any of the third-party materials listed above (such as Minecraft vanilla textures/rendered icons or other user-imported third-party assets), those materials remain subject to their respective licenses and usage terms rather than this project's MIT License.

### 越南语社区名称候选来源 / Vietnamese community names

[Vietnamese Language Pack](https://www.curseforge.com/minecraft-bedrock/texture-packs/vietnamese-language-pack-viet-hoa) · [All Rights Reserved](https://www.curseforge.com/minecraft-bedrock/texture-packs/vietnamese-language-pack-viet-hoa/license)

此社区项目并非 Mojang 官方来源。尚未取得提取和再分发授权，仓库和发布产物均不包含该语言文件或其提取名称。获授权后须先在此记录许可依据、署名和文件 SHA-256，再启用对应索引。

Neither the community file nor names extracted from it are distributed. Explicit permission, attribution and a verified digest are required before inclusion.
