# @lmk/dsh-llm-wiki

LLM Wiki × 记忆宫殿的 DeepSeek Harness 记忆插件：**纯 Markdown** 的持久记忆，以「翼—廊—室—抽屉」的位置关系取代 `[[双链]]`。自动捕获每轮原文，馆员（异步编译子代理）整理成知识页，每条新用户输入的首步自动召回。

## 特性

- **两座宫**：用户宫（跨项目个人偏好）`$DSH_HOME/llm-wiki/`；工作区宫（按会话 cwd 隔离）`<cwd>/.dsh-llm-wiki/`。
- **位置即关系**：不写 `[[双链]]`、不维护反链；同室 = 同主题，廊道 = 有序/推导关系，同翼 = 同领域。页是编译后的知识，抽屉保存整轮原文（不可变）。
- **自动捕获**：`session/event` 捕获主会话的 `user/message`、`assistant/message`、`tool/call`、`tool/result`，`turn/end` 时原文入 `inbox/drawers/`（工具结果与工具调用参数都可限长截断并标注截断标记；工具结果保留会话 seq 定位）。
- **异步编译**：按宫串行队列 + debounce，通过 `ctx.llm.stream` 的受限工具循环调用馆员：读宫、建室、归档抽屉、写页、建廊、提升到用户宫、日志；失败保留门厅并可重试，连续失败 4 次后自动编译熔断暂停（手动触发或改模型配置后恢复）。
- **自动召回**：每条新用户输入经 `agent/pre-step` 观察器记录后，由 `ctx.systemPrompt.context`（`interpolate: false`）注册的 `llm-wiki-recall` 提供者产出召回文本，随宿主统一的 **runtime-context 快照**注入（内容不变时宿主自动去重，不重复写入会话）；中文 bigram + 英文词的关键词检索，无向量库。触发门槛：标题/关键词/引路/摘要命中，或综合得分 ≥ `recallMinScore`（默认 5）。
- **模型工具**：`palace_search`、`palace_walk`、`palace_open`、`palace_save`、`palace_compile`、`palace_lint`。
- **Web 面板**：侧栏「记忆宫殿」入口 + 主页面：宫选择、树形导览、搜索、查看门/页/抽屉、编辑并保存知识页（带哈希冲突检测）、立即编译、体检、开关与馆员模型设置。
- **纯 Markdown 真源**：所有数据是普通 `.md` 文件，可直接阅读/编辑；无数据库、无向量库。

## 数据布局（每座宫）

```text
<root>/
├─ .gitignore               * 与 !.gitignore（防止记忆原文被误提交进宿主仓库）
├─ SCHEMA.md               馆规（首次初始化时生成）
├─ palace.md               总图
├─ inbox/
│  ├─ _room.md             门厅的门
│  └─ drawers/<id>.md      待归档原文抽屉
├─ wings/<wing>/
│  ├─ _wing.md
│  └─ rooms/<room>/
│     ├─ _room.md          室门（元数据 + 自动生成的页/抽屉/廊道清单）
│     ├─ pages/<slug>.md   编译知识页
│     └─ drawers/<id>.md   已归档原文抽屉
├─ corridors/<slug>.md     廊道（有序室序列 + 引路句）
├─ log/YYYY-MM.md          馆务日志
└─ history/<wing>/<room>/<page>@<time>.md  页改写前快照
```

## 配置（插件行 Config）

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | true | 总开关（关闭后不捕获/不自动编译/不自动召回，面板仍可查看） |
| `userRoot` | 空 → `$DSH_HOME/llm-wiki` | 用户宫根目录 |
| `workspaceDirName` | `.dsh-llm-wiki` | 工作区宫目录名（须为隐藏目录名，非法值回退默认，运行时还会校验不越出 cwd） |
| `captureEnabled` | true | 自动捕获 |
| `captureMaxToolResultChars` | 8000 | 单条工具结果入抽屉上限 |
| `captureMaxToolArgsChars` | 8000 | 单条工具调用参数入抽屉上限 |
| `compileEnabled` | true | 自动编译 |
| `compileDebounceMs` | 20000 | 轮末合并等待 |
| `compileMaxWaitMs` | 120000 | 门厅最长等待 |
| `compileMinPendingChars` | 200 | 累计字符阈值 |
| `compileModel` | 空 | 馆员模型 id；与 `compileProvider` 配对由面板下拉选择；空 = 最近会话模型 / 默认模型（也兼容手动填 `provider/model`） |
| `compileProvider` | 空 | 馆员模型 provider 路由（面板选择已配置模型时写入） |
| `compileMaxRounds` | 12 | 单次馆员循环上限 |
| `compileMaxBatch` | 8 | 一次处理抽屉数 |
| `compileMaxInputChars` | 24000 | 首批抽屉全文预算 |
| `compileTimeoutMs` | 60000 | 单次 LLM 流超时 |
| `idleCompileEnabled` | true | 空闲时自动编译的定时任务 |
| `idleCompileDelayMs` | 600000 | 判定空闲所需静默时长（毫秒） |
| `idleCompileIntervalMs` | 300000 | 空闲巡检间隔（毫秒） |
| `recallEnabled` | true | 自动召回 |
| `recallBudgetChars` | 3000 | 召回注入字符预算 |
| `recallMaxRooms` | 3 | 最多注入室数 |
| `recallMinScore` | 5 | 召回触发门槛（综合得分；或非正文元数据字段命中） |
| `pageHistoryLimit` | 10 | 每页保留历史快照数（0 = 不留） |

## 构建

```bash
cd /path/to/dsh-llm-wiki
node build.mjs      # 产出 lib/index.js（Host，宿主包 external）与 lib/client.js（Client）
node --test test/*.test.mjs
```

- 构建需要 esbuild（本目录 devDependency，已正规安装，不再依赖 sibling 插件的软链）。
- Host 构建把 `@deepseek-ai/*` 标为 external，并在 `package.json` 的 `peerDependencies` 声明 `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery`，与宿主共用同一份模块实例。
- 宿主依赖位置按优先级解析：`DSH_INSTALL_DIR` → profile `node_modules` → 本目录 `node_modules` / require 解析；找不到会明确报错并提示设置 `DSH_INSTALL_DIR`。
- 本包面向 **DSH 插件市场**发布：精选列表条目为 `awesome-dsh-plugin` 仓库的 `data/plugins/lmk12318__dsh-llm-wiki.yml`（category: `memory`），市场条目指向本仓库的 GitHub 源；未发布 npm。`market/index.json` 只是历史市场索引草稿，不在 `files` 发布清单内，也不参与运行时加载。

## 开发与精度说明

- 目标运行时：DSH 0.4.0-rc.1（web profile）。`engines.dsh` 为 `^0.4.0-rc.1`。
- 验证状态（2026-12-30）：`node build.mjs && node --test test/*.test.mjs` **104/104 通过**（覆盖 dispose 工具批次中止、重入加锁防护、ALS 锁上下文与定时器隔离、抽屉地址回读与极小预算/kickoff 截断，以及 R9 回归：按字符预算装箱与收尾轮、open 结果截断对齐、外部新增抽屉索引重扫、门清单/文件系统路径兼容、异常 frontmatter 400、userRoot 校验、捕获失败重试、lint 扩展）；`lib/index.js` 214,692 字节、`lib/client.js` 57,049 字节（宿主包 external，不再内联 `BlockAssembler`/schemastery）；召回已改为宿主 runtime-context 通道（`ctx.systemPrompt.context`，`interpolate:false`，provider 对同一用户消息幂等），单元测试覆盖；**真实浏览器面板渲染与真实会话中 runtime-context 召回快照的目测尚未进行**（见 `交付说明.md`）。`dsh-prime-memory` 已停用并卸载（旧数据保留）。
- 位置即关系：页内不写 `[[`/`]]`；`palace_lint` 会检查残留。
- 单主机假设：同一工作区被两个 DSH 进程同时写时不保证跨进程互斥（仅进程内队列锁）。
- 自动编译会把抽屉原文发送给所配模型服务；可关闭 `compileEnabled` 或指定 `compileModel`。
- 面板每 4 秒在页面可见时后台刷新 `overview`；仅当选中宫的统计签名变化时才重新拉取树；`document.hidden` 时暂停。
