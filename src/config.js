import z from '@deepseek-ai/schemastery'

export const PLUGIN_NAME = 'llm-wiki'
export const PKG_NAME = '@lmk/dsh-llm-wiki'

/** Shared numeric constraints used by Config, snapshotConfig and the config API. */
export const NUMERIC_LIMITS = {
  captureMaxToolResultChars: { min: 0, max: 200000 },
  captureMaxToolArgsChars: { min: 0, max: 200000 },
  compileDebounceMs: { min: 0, max: 3600000 },
  compileMaxWaitMs: { min: 0, max: 86400000 },
  compileMinPendingChars: { min: 0, max: 10000000 },
  compileMaxRounds: { min: 1, max: 100 },
  compileMaxBatch: { min: 1, max: 100 },
  compileMaxInputChars: { min: 1000, max: 2000000 },
  compileTimeoutMs: { min: 1000, max: 600000 },
  idleCompileDelayMs: { min: 0, max: 2592000000 },
  idleCompileIntervalMs: { min: 1000, max: 86400000 },
  recallBudgetChars: { min: 200, max: 100000 },
  recallMaxRooms: { min: 1, max: 20 },
  recallMinScore: { min: 0, max: 100 },
  pageHistoryLimit: { min: 0, max: 100 },
}

export const DEFAULT_WORKSPACE_DIR_NAME = '.dsh-llm-wiki'
const WORKSPACE_DIR_NAME_RE = /^\.[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

/** A workspace palace directory must be a plain hidden directory name under cwd. */
export function isValidWorkspaceDirName(value) {
  return typeof value === 'string' && WORKSPACE_DIR_NAME_RE.test(value)
}

/** Clamp a finite numeric value into its declared range; non-finite falls back to default. */
export function clampNumber(key, value, fallback) {
  const limits = NUMERIC_LIMITS[key] || { min: 0, max: Number.MAX_SAFE_INTEGER }
  let n = NaN
  if (typeof value === 'number') n = value
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(limits.max, Math.max(limits.min, n))
}

/** Unwrap a schemastery volatile reference (0.2+ runtime wraps fields with .get()). */
export function readField(holder) {
  let current = holder
  for (let depth = 0; depth < 8; depth++) {
    if (current === undefined || current === null) return current
    if (typeof current.get !== 'function') return current
    current = current.get()
  }
  return current
}

export const Config = z
  .object({
    enabled: z
      .boolean()
      .default(true)
      .description('记忆宫殿总开关：关闭后不捕获、不自动编译、不自动召回，但已有文件与面板仍可查看。')
      .volatile(),
    userRoot: z
      .string()
      .default('')
      .description('用户宫根目录；留空用 $DSH_HOME/llm-wiki。支持 ~ 展开。')
      .volatile(),
    workspaceDirName: z
      .string()
      .default(DEFAULT_WORKSPACE_DIR_NAME)
      .description('工作区宫目录名（建在每个会话 cwd 下，须为隐藏目录名，如 .dsh-llm-wiki；非法值回退默认）。')
      .volatile(),
    captureEnabled: z
      .boolean()
      .default(true)
      .description('自动捕获每轮原文到门厅抽屉。')
      .volatile(),
    captureMaxToolResultChars: z
      .number()
      .default(8000)
      .description('单条工具结果进入抽屉的字符上限；超出留截断标记。')
      .volatile(),
    captureMaxToolArgsChars: z
      .number()
      .default(8000)
      .description('单条工具调用参数进入抽屉的字符上限；超出留截断标记。')
      .volatile(),
    compileEnabled: z
      .boolean()
      .default(true)
      .description('自动编译（馆员归档门厅抽屉）。关闭后仍可手动编译。')
      .volatile(),
    compileDebounceMs: z
      .number()
      .default(20000)
      .description('轮末后合并等待毫秒数。')
      .volatile(),
    compileMaxWaitMs: z
      .number()
      .default(120000)
      .description('门厅累计待归档超过此毫秒数即不再等待。')
      .volatile(),
    compileMinPendingChars: z
      .number()
      .default(200)
      .description('门厅待归档累计字符达到此值即提前编译。')
      .volatile(),
    compileModel: z
      .string()
      .default('')
      .description('馆员模型 id（与 compileProvider 配对由面板选择已配置模型；留空=自动；也兼容手动填 provider/model）。')
      .volatile(),
    compileProvider: z
      .string()
      .default('')
      .description('馆员模型的 provider 路由（面板选择已配置模型时写入）；留空为自动或由 compileModel 解析。')
      .volatile(),
    compileMaxRounds: z
      .number()
      .default(12)
      .description('单次馆员工具循环最多轮数。')
      .volatile(),
    compileMaxBatch: z
      .number()
      .default(8)
      .description('一次编译最多处理的抽屉数。')
      .volatile(),
    compileMaxInputChars: z
      .number()
      .default(24000)
      .description('首批抽屉全文喂给馆员的最大字符数；超出只给预览，由馆员用 open 按需读。')
      .volatile(),
    compileTimeoutMs: z
      .number()
      .default(60000)
      .description('单次 LLM 流调用超时毫秒数。')
      .volatile(),
    idleCompileEnabled: z
      .boolean()
      .default(true)
      .description('空闲时自动编译：所有会话空闲一段时间后，定时检查并归档门厅里遗留的抽屉。')
      .volatile(),
    idleCompileDelayMs: z
      .number()
      .default(600000)
      .description('判定为空闲所需的静默时长（毫秒）：距最近一次会话活动/状态变化超过该值才触发空闲编译。')
      .volatile(),
    idleCompileIntervalMs: z
      .number()
      .default(300000)
      .description('空闲巡检间隔（毫秒）：定时任务检查各宫门厅是否有待归档抽屉。')
      .volatile(),
    recallEnabled: z
      .boolean()
      .default(true)
      .description('每条新用户输入的首步自动召回并注入相关记忆。')
      .volatile(),
    recallBudgetChars: z
      .number()
      .default(3000)
      .description('单次召回注入的字符预算。')
      .volatile(),
    recallMaxRooms: z
      .number()
      .default(3)
      .description('单次召回最多注入的室数。')
      .volatile(),
    recallMinScore: z
      .number()
      .default(5)
      .description('召回触发门槛：综合得分达到此值，或标题/关键词/引路/摘要命中即可注入。')
      .volatile(),
    pageHistoryLimit: z
      .number()
      .default(10)
      .description('每张页保留的历史快照数；0 表示不留。')
      .volatile(),
    userProfileEnabled: z
      .boolean()
      .default(true)
      .description('编译工作区宫时自动提炼用户画像写入用户宫（关掉即完全停止跨宫写入，可用于回滚）。')
      .volatile(),
    userProfileAddress: z
      .string()
      .default('profile/portrait')
      .description('用户宫画像页地址：翼/室/页；只写两段（如 profile/portrait）时页名取室名。')
      .volatile(),
  })
  .description('LLM Wiki + 记忆宫殿：纯 Markdown 的持久记忆。')

function str(value, fallback) {
  return typeof value === 'string' ? value : fallback
}

function bool(value, fallback) {
  return value === undefined || value === null ? fallback : Boolean(value)
}

function num(key, value, fallback) {
  return clampNumber(key, value, fallback)
}

/** Fresh snapshot of the effective config (all fields read through volatile refs). */
export function snapshotConfig(config) {
  const get = (key) => readField(config?.[key])
  const dirNameRaw = str(get('workspaceDirName'), '')
  return {
    enabled: bool(get('enabled'), true),
    userRoot: str(get('userRoot'), ''),
    workspaceDirName: isValidWorkspaceDirName(dirNameRaw) ? dirNameRaw : DEFAULT_WORKSPACE_DIR_NAME,
    captureEnabled: bool(get('captureEnabled'), true),
    captureMaxToolResultChars: num('captureMaxToolResultChars', get('captureMaxToolResultChars'), 8000),
    captureMaxToolArgsChars: num('captureMaxToolArgsChars', get('captureMaxToolArgsChars'), 8000),
    compileEnabled: bool(get('compileEnabled'), true),
    compileDebounceMs: num('compileDebounceMs', get('compileDebounceMs'), 20000),
    compileMaxWaitMs: num('compileMaxWaitMs', get('compileMaxWaitMs'), 120000),
    compileMinPendingChars: num('compileMinPendingChars', get('compileMinPendingChars'), 200),
    compileModel: str(get('compileModel'), ''),
    compileProvider: str(get('compileProvider'), ''),
    compileMaxRounds: num('compileMaxRounds', get('compileMaxRounds'), 12),
    compileMaxBatch: num('compileMaxBatch', get('compileMaxBatch'), 8),
    compileMaxInputChars: num('compileMaxInputChars', get('compileMaxInputChars'), 24000),
    compileTimeoutMs: num('compileTimeoutMs', get('compileTimeoutMs'), 60000),
    idleCompileEnabled: bool(get('idleCompileEnabled'), true),
    idleCompileDelayMs: num('idleCompileDelayMs', get('idleCompileDelayMs'), 600000),
    idleCompileIntervalMs: num('idleCompileIntervalMs', get('idleCompileIntervalMs'), 300000),
    recallEnabled: bool(get('recallEnabled'), true),
    recallBudgetChars: num('recallBudgetChars', get('recallBudgetChars'), 3000),
    recallMaxRooms: num('recallMaxRooms', get('recallMaxRooms'), 3),
    recallMinScore: num('recallMinScore', get('recallMinScore'), 5),
    pageHistoryLimit: num('pageHistoryLimit', get('pageHistoryLimit'), 10),
    userProfileEnabled: bool(get('userProfileEnabled'), true),
    userProfileAddress: str(get('userProfileAddress'), 'profile/portrait'),
  }
}
