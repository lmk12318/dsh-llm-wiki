import z from '@deepseek-ai/schemastery'

export const PLUGIN_NAME = 'llm-wiki'
export const PKG_NAME = '@lmk/dsh-llm-wiki'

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
      .default('.dsh-llm-wiki')
      .description('工作区宫目录名（建在每个会话 cwd 下）。')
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
    pageHistoryLimit: z
      .number()
      .default(10)
      .description('每张页保留的历史快照数；0 表示不留。')
      .volatile(),
  })
  .description('LLM Wiki + 记忆宫殿：纯 Markdown 的持久记忆。')

function str(value, fallback) {
  return typeof value === 'string' && value !== undefined ? value : fallback
}

function bool(value, fallback) {
  return value === undefined || value === null ? fallback : Boolean(value)
}

function num(value, fallback, min = 0) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min) return fallback
  return n
}

/** Fresh snapshot of the effective config (all fields read through volatile refs). */
export function snapshotConfig(config) {
  const get = (key) => readField(config?.[key])
  return {
    enabled: bool(get('enabled'), true),
    userRoot: str(get('userRoot'), ''),
    workspaceDirName: str(get('workspaceDirName'), '') || '.dsh-llm-wiki',
    captureEnabled: bool(get('captureEnabled'), true),
    captureMaxToolResultChars: num(get('captureMaxToolResultChars'), 8000, 0),
    compileEnabled: bool(get('compileEnabled'), true),
    compileDebounceMs: num(get('compileDebounceMs'), 20000, 0),
    compileMaxWaitMs: num(get('compileMaxWaitMs'), 120000, 0),
    compileMinPendingChars: num(get('compileMinPendingChars'), 200, 0),
    compileModel: str(get('compileModel'), ''),
    compileProvider: str(get('compileProvider'), ''),
    compileMaxRounds: num(get('compileMaxRounds'), 12, 1),
    compileMaxBatch: num(get('compileMaxBatch'), 8, 1),
    compileMaxInputChars: num(get('compileMaxInputChars'), 24000, 1000),
    compileTimeoutMs: num(get('compileTimeoutMs'), 60000, 1000),
    idleCompileEnabled: bool(get('idleCompileEnabled'), true),
    idleCompileDelayMs: num(get('idleCompileDelayMs'), 600000, 0),
    idleCompileIntervalMs: num(get('idleCompileIntervalMs'), 300000, 1000),
    recallEnabled: bool(get('recallEnabled'), true),
    recallBudgetChars: num(get('recallBudgetChars'), 3000, 200),
    recallMaxRooms: num(get('recallMaxRooms'), 3, 1),
    pageHistoryLimit: num(get('pageHistoryLimit'), 10, 0),
  }
}
