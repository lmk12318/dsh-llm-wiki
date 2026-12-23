# @lmk/dsh-llm-wiki

LLM Wiki × 记忆宫殿的 DeepSeek Harness 记忆插件：**纯 Markdown** 的持久记忆，以「翼—廊—室—抽屉」的位置关系取代 `[[双链]]`。自动捕获每轮原文，馆员（异步编译子代理）整理成知识页，每条新用户输入的首步自动召回。

## 特性

- **两座宫**：用户宫（跨项目个人偏好）`$DSH_HOME/llm-wiki/`；工作区宫（按会话 cwd 隔离）`<cwd>/.dsh-llm-wiki/`。
- **位置即关系**：不写 `[[双链]]`、不维护反链；同室 = 同主题，廊道 = 有序/推导关系，同翼 = 同领域。页是编译后的知识，抽屉保存整轮原文（不可变）。
- **自动捕获**：`session/event` 捕获主会话的 `user/message`、`assistant/message`、`tool/call`、`tool/result`，`turn/end` 时原文入 `inbox/drawers/`（工具结果可限长截断并标注会话 seq 定位）。
- **异步编译**：按宫串行队列 + debounce，通过 `ctx.llm.stream` 的受限工具循环调用馆员：读宫、建室、归档抽屉、写页、建廊、提升到用户宫、日志；失败保留门厅并可重试。
- **自动召回**：每条新用户输入的首步在 `agent/pre-step` 注入 `<llm-wiki-recall>`（source `plugin:llm-wiki`），本轮后续步骤随历史可见；中文 bigram + 英文词的关键词检索，无向量库。
- **模型工具**：`palace_search`、`palace_walk`、`palace_open`、`palace_save`、`palace_compile`、`palace_lint`。
- **Web 面板**：侧栏「记忆宫殿」入口 + 主页面：宫选择、树形导览、搜索、查看门/页/抽屉、编辑并保存知识页（带哈希冲突检测）、立即编译、体检、开关与馆员模型设置。
- **纯 Markdown 真源**：所有数据是普通 `.md` 文件，可直接阅读/编辑；无数据库、无向量库。

## 数据布局（每座宫）

```text
<root>/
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
| `workspaceDirName` | `.dsh-llm-wiki` | 工作区宫目录名 |
| `captureEnabled` | true | 自动捕获 |
| `captureMaxToolResultChars` | 8000 | 单条工具结果入抽屉上限 |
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
| `pageHistoryLimit` | 10 | 每页保留历史快照数（0 = 不留） |

## 构建

```bash
cd /path/to/dsh-llm-wiki
node build.mjs      # 产出 lib/index.js（Host，自包含）与 lib/client.js（Client）
node --test test/*.test.mjs
```

运行依赖已打包进 `lib/index.js`；构建需要 esbuild（workspace 的 devDependency，或 sibling 插件的 esbuild）。

## 开发与精度说明

- 目标运行时：DSH 0.3.0-rc.4（web profile）。`engines.dsh` 为 `^0.3.0-rc.4`。
- 验证状态（2026-12-23）：`node build.mjs && node --test test/*.test.mjs` 16/16 通过；已安装到 web profile，真实会话的捕获→馆员编译→建室/写页/建廊/归档/日志链路与 `<llm-wiki-recall>` 注入实测通过；`dsh-prime-memory` 已停用并卸载（旧数据保留）。面板真实浏览器渲染与门户子路径尚待人工确认（本机无 Chrome，见 `交付说明.md`）。新增空闲时自动编译定时任务（默认空闲 10 分钟后、每 5 分钟巡检一次）。
- 位置即关系：页内不写 `[[`/`]]`；`palace_lint` 会检查残留。
- 单主机假设：同一工作区被两个 DSH 进程同时写时不保证跨进程互斥（仅进程内队列锁）。
- 自动编译会把抽屉原文发送给所配模型服务；可关闭 `compileEnabled` 或指定 `compileModel`。
