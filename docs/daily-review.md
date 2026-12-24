# 每日复核

以北京时间、任务指定的 GitHub 登录、Spotify 用户 ID 和歌单 ID 为准。全程遵守 [AGENTS.md](../AGENTS.md)。以下命令在项目根目录运行。GitHub CLI 可通过 DAILY_RELAY_GH_PATH、已验证的本机工具清单或 PATH 提供。

## 入口与收尾

每次选一个唯一的 RUN 标识。开始时执行 `node scripts/review-workspace.js start RUN`，所有出口执行 `node scripts/review-workspace.js finish RUN`。脚本记录分支、HEAD 和含暂存及未跟踪文件的状态。退出码 2 表示需核查差异。非 main 或相关工作有冲突时只读调查。勿动既有文件、分支、worktree 或并发修改。不要为清理工作区提交无关内容。报告未解决的差异和未推送提交。

工作目录为 `.data/catalog-review/records/`。工作清单是其中的 `review-backlog.json`。缺失或损坏时核实最近完整备份、条数与时间，禁止以 docs 中的旧快照覆盖。遇到 review.lock，先核查进程和已预留请求。私有证据、队列和日报都留在本机。

## 早晨

仅 07:00 至 11:59 允许执行以下命令。使用当天日期和任务提供的目标。

```sh
node scripts/review-catchup.js --date YYYY-MM-DD --owner OWNER --playlist PLAYLIST --dispatch
```

去掉 --dispatch 可预检。正式提交要求 main 干净且与远端一致。已成功、凭证异常、回执矛盾、运行中、暂停、过期或已预留时不重复提交。提交超时保留当天预留。等待在途运行，按加密回执核实结果。最后一次检查仍未完成时报告运行链接、原因和最早可重试时间。禁止强制或晚间补跑。

## 晚间

```sh
node scripts/review-engine.js --owner OWNER --playlist PLAYLIST --apply
node scripts/review-delivery.js
```

去掉 --apply 仅预览。GitHub 不可用时可用 --offline 分析私有历史，不能据此确认当天同步。按写入报告核对来源数、条目数和顺序。回执缺失或不一致时先查 Actions 和 DAILY_RELAY_AUDIT，区分未触发、在途、跳过、冷却、失败和结果未知。继续安全的离线工作。不得用上次写入代替今天。

按回执核对全部漏歌。优先检查用户纠错和已导入的低置信度署名。逐首复核新增漏歌和有新证据的旧记录。先复用已存候选，再查译名、署名、发行资料、曲序和 ISRC。优先处理误配。记录证据、受限范围、未完成原因和下一步。片段受限不能推断整首受限。公共链接不能证明账号可播。不得自动从打分生成身份映射。

在工作目录保存 JSON 数组，用 --decisions 文件名.json 配合 --apply 归档。每条含 date、sourceId、candidateId、verdict、evidence 和可选 next。verdict 可为 verified-identity、wrong-track、wrong-artist、alternate-version、restricted、lead、unresolved。无候选时用 unresolved，省略 candidateId 并给出 next。只有完成核验后才用 unresolved 或 restricted。后者仅用于身份已确认且明确不可播的版本。网络中断、冷却和预算不足导致的未完成项仍在待办。复核操作不会写入歌单。

已查无解的曲目按来源 ID 原地保存结论，计入 waiting，移出 open。重复漏歌只更新最近日期，不追加待办、检索记录或日报清单。单独保留每日实际写入回执。只有实质性元数据变化、可信新候选、可播变化、新发行线索或纠错才重开。新线索用 lead 和候选 ID 记录。可疑的实际写入仍需检查。汇报新增、重开和解决数量，重复项仅报总数。

当天漏歌经独立核验、明确可播且完整检索回放选中目标时，可在决策中加 `"offlineRecovery": true`。原版用 verified-identity。同歌同主艺人的其他版本用 alternate-version，并写明版本差异。先预览再应用。引擎核对本次回执、同账号同歌单的当日查询时间及候选的匹配类型。严格匹配与替代版本不能混记。成功后仅关闭本次漏歌待办，保留实际写入数。下次再漏仍需检查。单独确认身份不会算作恢复。

### 只读 Spotify 查询

只在有新证据或需要核对实际歌单时运行 `node scripts/review-catalog.js PLAN.json PROGRESS.json`。两个路径均须指向工作目录内不同文件。计划含 accountId、playlistId 和 jobs 数组。每项用 track 或 album 加 id，或 search 加 query。继续专辑页时使用进度里的 albumOffsets，显式提供同一 album 的 id 和 offset。readback 为 true 时先核对完整有序 ID，含分段。顺序或数量不符立即调查。不可将之前的读取当作本次验证。

每日上限 50 次，间隔至少 8 秒。每次 HTTP 发送前持久预留，包含授权、重试和跨进程续查。计划 priorRequests 表示已用总数，须包含工具外的 Spotify 访问，不能重置。预算不足时仅离线。先核实本地和云端冷却、/me 和歌单所有者。429、授权失败或额度耗尽时停止。临时失败按既有退避最多续两轮、总计一小时，重启沿用同一进度。只保留脱敏状态码、时间、操作和网络分类。不要推测 502 来源。

## 验证与交付

有证据的缺陷当轮修复，加入正反例并比较每曲成本。验证完整录音、艺人、语言、版本与可播性。运行不带 --apply 的复核回放、`node scripts/benchmark-matcher.js`、`node scripts/benchmark-matcher.js --pool`、`node --test test/*.test.js` 和 `node scripts/verify-cloud-payload.js`。调查回退，测试失败或有冲突则保留现场。没有可靠修复就不提交。

仅推送本轮脱敏技术改动到 aaronsxzhao/neteast-spotify 的 main，核对远端 SHA 和 [两个发布渠道](releases.md)。报告实际写入比例、新漏歌与误配结论、历史进展、已验证可播和离线可恢复数量、请求成本、测试与交付。对尚未查完的部分保留待办，避免逐日重复同一查询。
