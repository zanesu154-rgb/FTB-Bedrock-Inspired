# BTB 社区接收服务与审核

仅接收作品和模板。网站构建不引用服务。Node 20 下从**主仓库根目录**安装，保留完整检出。服务通过 tsx 相对引用 `../../src/store/backup.ts` 的 `decodeBackup`，与编辑器使用相同的迁移、schema、资源及项目校验。不能只复制服务子目录。仅 Action 可以单独检出。

```sh
npm ci
cd services/community
npm ci
npm test
# 注入下表的运行环境变量后
npm start
```

测试无需凭据。使用本地模拟存储、GitHub、hCaptcha 和 Discord，另用假凭据离线生成 S3 签名。Railway 使用仓库根作为构建上下文，在 Railway 服务设置中填写（新服务不再支持 railway.json）：Root Directory 留空，Build Command `npm ci --prefix services/community`，Start Command `npm start --prefix services/community`，Healthcheck Path `/api/health`，Watch Paths `services/community/**`、`src/**`。Railpack 会先在根目录执行 `npm install`（仅正式依赖，`decodeBackup` 所需的包都在其中），构建命令只再安装服务依赖 `npm ci --prefix services/community`；不要在构建命令里对根目录执行 `npm ci`，Railpack 挂载的 `node_modules/.vite` 缓存会导致 EBUSY。不运行网站构建。

| 服务变量 | 说明 |
| --- | --- |
| PORT | 监听所有地址，默认 3000 |
| INDEX_URL | 可选，模板编号缓存的完整索引地址，默认 https://zanesu154-rgb.github.io/BTB-Community/community/index.json |
| ALLOWED_ORIGINS | 逗号分隔，默认 https://beatthebedrock.com、https://zanesu154-rgb.github.io 与 http://localhost:5173 |
| AWS_ACCESS_KEY_ID、AWS_SECRET_ACCESS_KEY | Railway 私有桶凭据，需列举、读写和删除对象 |
| AWS_DEFAULT_REGION、AWS_ENDPOINT_URL、AWS_S3_BUCKET_NAME | Railway 区域、S3 端点与桶名，使用 path style |
| BTB_Community | 仅授权 zanesu154-rgb/BTB-Community 的细粒度令牌，Issues 和 Contents 读写，包括 Release 和标签 |
| HCAPTCHA_SECRET | hCaptcha 服务端密钥 |
| DISCORD_WEBHOOK_URL | 可选，私密审核频道，未设置或发送失败不影响主流程 |
| DATABASE_URL、AUTH_SECRET | 账号功能。缺一个，或 AUTH_SECRET 不足 32 个字符时，账号接口返回 accounts_unavailable，其余功能照常 |
| RESEND_API_KEY、EMAIL_FROM、EMAIL_DAILY_LIMIT | 邮箱登录。EMAIL_FROM 形如 `BTB <code@mail.beatthebedrock.com>`，上限默认 100 |
| DISCORD_CLIENT_ID、DISCORD_CLIENT_SECRET | Discord 登录 |
| SITE_ORIGIN、API_ORIGIN | 可选，默认 https://beatthebedrock.com 和 https://api.beatthebedrock.com |

## 账号

规范在 `docs/spec/accounts.md`。数据表在第一次请求时自动建立。账号接口只接受 SITE_ORIGIN 的请求。

站长在 Railway 控制台里运行：

```sh
npm run admin --prefix services/community -- find <名称、编号或邮箱>
npm run admin --prefix services/community -- disable <编号>
npm run admin --prefix services/community -- enable <编号>
npm run admin --prefix services/community -- rename <编号> <新名称>
npm run admin --prefix services/community -- stats
npm run admin --prefix services/community -- claim <投稿编号> <账号编号>
npm run admin --prefix services/community -- unclaim <投稿编号>
npm run admin --prefix services/community -- clean
npm run admin --prefix services/community -- restore <YYYY-MM-DD>
```

`claim` 同意认领，命令会随申请通知一起发到私密频道。`clean` 立即清理未通过和已下架投稿的文件，不等 30 天。`restore` 从每天的副本恢复，只能写进空数据库。测试默认用内存版 Postgres；设置 TEST_DATABASE_URL 时改用真实的 Postgres（会清空其中的表）。

## HTTP

- GET /api/health 返回 `{"ok":true}`。
- POST /api/submissions 使用 multipart/form-data。文本字段为 hcaptchaToken 和 JSON 字符串 meta。成功返回 201 和 `{id,issueNumber}`。
- meta 必填 type（work 或 template）、title（100 字）、description（2000 个 Unicode 码点）、language（32 字）、author（80 字）、license、requiredAddons（最多 50 项，每项为 `{name,url?}`，名称最多 100 字，兼容旧字符串数组）、hasScripts（布尔值）。可选 contact 为邮箱。标题去 HTML。简介保留 Markdown、尖括号、换行和制表符，拒绝其他控制字符。Issue 摘要与 Discord 按纯文本转义，Discord 仅取简介前 300 个码点。附属包链接仅允许 HTTPS，主机须为 curseforge.com、www.curseforge.com、mcpedl.com、www.mcpedl.com、github.com 或 modrinth.com。许可取“仅供下载游玩”“可作为模板修改（须署名）”“CC BY 4.0”“CC0”之一。前端投稿前须确认再分发权利。
- 文件字段各至多一次。作品至少有 mcaddon_pc、mcaddon_mobile 之一（.mcaddon，单个 20 MiB，ZIP 目录含 manifest.json，最多 50000 项）。模板必须有 backup（.json，10 MiB）且许可允许修改。两类都需 screenshot_0 至 screenshot_3 中至少一张（PNG/JPEG，各 2 MiB）。文件合计 30 MiB。只使用规范化文件名，不运行包内脚本。文件格式检查不能代替人工审核。
- GET /api/submissions/:id/status 返回 `{status}`，依次判断 removed、rejected、approved 标签，再将未通过的关闭单视作 rejected，其余 pending。
- GET /api/internal/submissions/:id/files 需要 Authorization 头，值为 Bearer 加空格及服务令牌。返回 `{issueNumber,files}`，files 为文件名到 15 分钟有效的签名下载地址的映射。不要在日志中输出响应或凭据。
- POST /api/internal/submissions/:id/relink 使用同样的 Bearer 鉴权，正文为 `{"issueNumber":7}`。服务核对编号后重新签名并直接发送到 Discord，成功仅返回 `{"ok":true}`。
- 限流优先使用 Railway 代理设置的 X-Real-IP，其次取 X-Forwarded-For 最后一个地址，最后使用连接地址。每个进程滚动一小时 3 次、24 小时 10 次，包含失败请求。部署时让可信入口覆盖客户端自带的转发头，使用单实例。每日和启动时清理投稿满 30 天的文件：未通过和已下架的只留编号到 Issue 的映射；已通过的先确认 Release 存在，另外保留联系方式。待审的不动。作者自己撤回或下架时立即清理。

错误响应统一为 `{"error":"code"}`。

| HTTP | code |
| --- | --- |
| 400 | invalid_form（表单或字段）、invalid_meta（元数据）、invalid_submission（缺文件或模板许可错误）、invalid_extension、invalid_image、invalid_addon、invalid_backup |
| 401 | unauthorized |
| 403 | origin_denied、captcha_failed |
| 404 | not_found（含已清理的附件） |
| 413 | too_large |
| 429 | rate_limited |
| 502 | upstream_failed（外部服务或存储失败）、notification_failed（重发私信失败或未配置通知） |
| 503 | index_unavailable（尚未成功加载模板索引） |

## 审核仓库的一次性设置

1. 在 BTB-Community 建立 submission、type:work、type:template、approved、rejected、removed、relink、featured 标签。refresh 由服务自动使用，不用手动添加。公开 Issue 仅含摘要与公开 JSON 元数据。联系方式仅保存在私有桶的 record.json，并随私密审核通知发送。Issue、Release 和索引均不写入联系方式或待审文件链接。
2. 预建 gh-pages 分支，Pages 从该分支根目录发布。可用仓库变量 PAGES_BRANCH 指向其他已存在的 Pages 分支。复制 action/community-review.yml 和 action/community-stats.yml 到内容仓库默认分支的 .github/workflows/。模板从主仓库 main 检出审核脚本，需先合并服务 PR。
3. 仓库 secret 默认名 BTB_COMMUNITY，值与 Railway 的 BTB_Community 相同。可用仓库变量 COMMUNITY_TOKEN_NAME 指定其他 secret 名。可选 secret DISCORD_WEBHOOK_URL。仓库变量 SERVICE_URL 默认 https://btb-community.up.railway.app ，只配置可信 HTTPS 地址。
4. 在 Railway 配置私密 Discord 频道的 Webhook，待审通知展示首张截图和所有文件的 72 小时签名链接。过期后给 Issue 添加 relink，Action 调用接收端重发私密通知，成功后移除标签，失败则保留标签供重跑。通过时加 approved，拒绝时加 rejected 或关闭未通过的 Issue，下架时加 removed。关闭已通过的 Issue 保留 Release。不要改动正文的 JSON 块。每次读取当前 Issue，按编号核对后发布草稿附件或删除 Release 和 tag，从全部已发布投稿重建 community/index.json。并发写索引冲突会重读重试。失败时可在 Actions 重跑。

## 模板跨域下载与旧数据补写

审核通过的模板在 Release 中保留原始 backup.json，同时将相同内容写到 Pages 分支的 `community/templates/<id>.json`。Action 用 Git 数据接口将模板与 `community/index.json` 放进同一提交，非强制更新分支，遇到并发冲突时重新读取分支和 Release 后重试。下架或未通过即关闭时，同步移除对应模板文件。电脑、手机安装包和普通作品的附件仍使用 Release 下载链接。

模板的 `downloads.backup` 默认指向 `https://zanesu154-rgb.github.io/BTB-Community/community/templates/<id>.json`。可用内容仓库变量 `PAGES_BASE_URL` 覆盖站点根地址（默认 `https://zanesu154-rgb.github.io/BTB-Community`，不含 /community）。使用自定义地址时需同步最新 workflow 并允许编辑器跨域 GET。编辑器仅请求索引给出的地址，不再尝试 Releases API。

升级后，在 BTB-Community 的 Actions 中重跑一次已通过投稿的审核任务。每次重建索引都会扫描所有已发布模板，从公开 Release 附件补齐 Pages 上缺失的备份，无需重新投稿或访问暂存桶。等待 Pages 部署完成后，再验证“用作模板”。补写失败时不会提交指向缺失文件的新索引。

## 第二版统计和推荐

1. 先确认社区前端能读取对象格式的 requiredAddons。接收端兼容旧投稿，审核重建索引会把旧名称转换为对象。为私有桶授予 stats/uses.json 读写权限，部署接收端。使用单实例，代理须覆盖客户端转发头。
2. 在内容仓库新建 featured 标签，更新 .github/workflows/community-review.yml，并把 action/community-stats.yml 复制到同一目录的默认分支。沿用审核令牌、SERVICE_URL 和 PAGES_BRANCH。给已通过的 Issue 添加或移除 featured 即更新推荐，不改变通过时间。可同时推荐多项。
3. 重跑一次审核以补齐旧投稿的 shape。Action 从备份 JSON 统计全部章节和任务，展示前 60 章。首章各页横向排布，按页取前 40 个节点，坐标归一化为 0–100，单一坐标轴居中。无备份的作品不含 shape。
4. 在 Actions 手动运行 Community statistics 验证首次同步。此后每 6 小时执行一次。作品合计 Release 的 .mcaddon 下载数，模板只取 backup.json 的下载数，另合并服务使用次数。数值未变时不会创建提交或更新 statsAt。统计与审核均从同一分支提交读取索引，写入冲突会重试。

- 编辑器成功新建模板项目后发送无正文的 POST /api/items/:id/use。成功及重复请求均返回 `{"ok":true}`。同 IP 同模板滚动 24 小时只计一次，同 IP 每小时最多 30 次请求（包含重复及未知编号），与投稿限流独立。索引启动时及每 5 分钟加载，刷新失败保留上次成功结果。未知编号和非模板返回 404。
- GET /api/stats 返回 `{"uses":{"编号":次数}}`，公开缓存 300 秒。启动时从 stats/uses.json 恢复计数和去重时间，每 5 分钟有变化才写入，SIGINT 或 SIGTERM 退出时再写一次。去重键使用服务令牌对 IP 与编号做 HMAC，不保存明文 IP。轮换令牌会重置去重匹配，历史总数保留。异常断电可能丢失最近一次写入后的计数。
