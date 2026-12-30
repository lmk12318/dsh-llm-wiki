import { Config } from './config.js'
import { Engine } from './engine.js'
import { createCapture } from './capture.js'
import { createCompiler } from './compile.js'
import { createRecall, SYSTEM_PROMPT_TEXT } from './recall.js'
import { registerTools } from './tools.js'
import { registerApi } from './api.js'

export const name = 'llm-wiki'
export { Config }
export const inject = ['systemPrompt', 'tools', 'llm']

export function apply(ctx, config) {
  const engine = new Engine(ctx, config)
  const compiler = createCompiler(engine)
  engine.compiler = compiler
  const recall = createRecall(engine)
  engine.recall = recall
  const capture = createCapture(engine)

  try {
    if (engine.cfg().enabled) engine.userStore({ init: true })
  } catch (err) {
    engine.log('warn', `初始化用户宫失败：${err?.message ?? err}`)
  }

  ctx.on('session/event', (session, event) => {
    compiler.noteActivity()
    try {
      capture.handle(session, event)
    } catch (err) {
      engine.log('warn', `处理会话事件失败：${err?.message ?? err}`)
    }
  })

  const forgetSession = (session) => {
    const sid = session?.id ?? session
    try {
      capture.forget(sid)
      recall.forget(sid)
    } catch {
      // ignore
    }
  }
  ctx.on('session/disposed', forgetSession)

  ctx.systemPrompt.section({
    name: 'llm-wiki',
    order: 10400,
    text: SYSTEM_PROMPT_TEXT,
  })

  // Official dynamic-context channel: the host projects this text into its
  // runtime-context snapshot (deduped when unchanged) instead of writing a
  // plugin-owned user message into the session log on every recall.
  ctx.systemPrompt.context({
    name: 'llm-wiki-recall',
    order: 300,
    interpolate: false, // recall text may contain literal {{...}} from memories
    text: (context) => recall.contextText(context),
  })

  ctx.on('agent/status', (payload) => {
    compiler.noteActivity()
  })

  ctx.on(
    'agent/pre-step',
    (payload, next) => {
      compiler.noteActivity()
      return recall.onPreStep(payload, next)
    },
    { prepend: true },
  )

  registerTools(ctx, engine)
  registerApi(ctx, engine)

  ctx.effect(() => () => {
    compiler.dispose()
  })

  // Cold-start recovery for pending drawers in the door hall.
  Promise.resolve()
    .then(() => compiler.resume())
    .catch((err) => engine.log('warn', `启动续跑失败：${err?.message ?? err}`))
  compiler.startIdle()

  console.log('[llm-wiki] activated')
}
