import { defineTool } from '@deepseek-ai/dsh-tools'
import { parseAddress } from './address.js'
import { tokenize } from './search.js'

const textOutput = {
  schema: { type: 'string' },
  render(_args, value) {
    return [{ type: 'text', text: String(value) }]
  },
}

function sessionOf(exec) {
  return exec?.agent?.session ?? (exec?.agent && exec.agent.id ? exec.agent : null)
}

function resolvePalaceArg(value) {
  if (value === 'user') return 'user'
  if (value === 'work') return 'work'
  if (value === undefined || value === null || value === '' || value === 'auto') return 'auto'
  return null
}

const INVALID_PALACE_MSG = 'palace 参数无效（只支持 auto、user 或 work）。'

export function registerTools(ctx, engine) {
  ctx.tools.register(
    defineTool({
      name: 'palace_search',
      description:
        '在记忆宫殿里按关键词检索门、知识页和抽屉原文。默认同时搜当前工作区宫与用户宫；返回地址、标题与摘要片段。',
      parameters: {
        query: { type: 'string', required: true, description: '关键词（中文或英文）。' },
        palace: { type: 'string', description: 'auto（默认，两宫都搜）| user | work。' },
        limit: { type: 'number', description: '最多返回条数，默认 6，上限 20。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法检索记忆宫殿。'
        const query = String(args.query ?? '').trim()
        if (!query) return 'query 不能为空。'
        if (tokenize(query).size === 0) return '没有可检索的关键词。'
        const limit = Math.max(1, Math.min(20, Number(args.limit) || 6))
        const palace = resolvePalaceArg(args.palace)
        if (!palace) return INVALID_PALACE_MSG
        try {
          const { hits } = engine.searchForSession(session, query, {
            palace,
            limit,
            includeDrawers: true,
          })
          return engine.formatSearchHits(hits, query)
        } catch (err) {
          return `检索失败：${err?.message ?? err}`
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'palace_walk',
      description:
        '沿记忆宫殿行走：不给 at 时显示当前会话所在工作区宫与用户宫的总图；给 at 时打开翼门、室门、门厅（inbox）或廊道（corridors/<slug>），读其引路句与自动清单。',
      parameters: {
        at: { type: 'string', description: '可选地址：翼（如 "engineering"）或翼/室（如 "engineering/dsh-plugins"）或 "inbox" 或 "corridors/<slug>"；省略看总图。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法行走宫殿。'
        try {
          const at = typeof args.at === 'string' ? args.at.trim() : ''
          if (!at) {
            const { work, user } = engine.sessionStores(session)
            const parts = []
            if (work?.exists()) parts.push(`【工作区宫】\n${engine.walkText(work, '')}`)
            if (user?.exists()) parts.push(`【用户宫】\n${engine.walkText(user, '')}`)
            return parts.length ? parts.join('\n\n') : '记忆宫殿尚未建立。'
          }
          const parsed = parseAddress(at)
          if (parsed.drawerId) return 'palace_walk 只用于门/翼/室/廊道；读抽屉请用 palace_open。'
          let store
          if (parsed.palace === 'user') store = engine.storeByScope('user', session)
          else if (parsed.palace === 'work') store = engine.storeByScope('work', session)
          else {
            const { work, user } = engine.sessionStores(session)
            store = work?.exists() ? work : user
          }
          if (!store || !store.exists()) return '这座记忆宫还没有建立。'
          return engine.walkText(store, at)
        } catch (err) {
          return `无法行走：${err?.message ?? err}`
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'palace_open',
      description:
        '读取记忆宫殿里的一扇门（翼/室）、一张知识页或一个抽屉。address 可带 user:/work: 前缀；抽屉可直接用其 id（如 d-...）。长抽屉可用 offset/limit 分页。',
      parameters: {
        address: { type: 'string', required: true, description: '地址：翼、翼/室、翼/室/页、inbox、corridors/<slug>，或抽屉 id。' },
        offset: { type: 'number', description: '从第几个字符开始，默认 0。' },
        limit: { type: 'number', description: '最多返回字符数，默认 6000，上限 20000。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法读取记忆宫殿。'
        const address = String(args.address ?? '').trim()
        if (!address) return 'address 不能为空。'
        try {
          const parsed = parseAddress(address)
          const { work, user } = engine.sessionStores(session)
          const candidates = []
          if (parsed.palace === 'user') candidates.push(user)
          else if (parsed.palace === 'work') {
            if (!work) return '当前会话没有工作目录，无法读取工作区宫。'
            candidates.push(work)
          } else if (parsed.drawerId) {
            if (work?.exists() && work.findDrawer(parsed.drawerId)) candidates.push(work)
            if (user?.exists() && user.findDrawer(parsed.drawerId)) candidates.push(user)
            if (!candidates.length) {
              if (work?.exists()) candidates.push(work)
              if (user?.exists()) candidates.push(user)
            }
          } else {
            if (work?.exists()) candidates.push(work)
            candidates.push(user)
          }
          let lastError = null
          for (const store of candidates) {
            if (!store || !store.exists()) continue
            try {
              return engine.openText(store, address, { offset: args.offset, limit: args.limit ?? 6000 })
            } catch (err) {
              lastError = err
            }
          }
          return `无法打开：${lastError?.message ?? '目标不存在'}`
        } catch (err) {
          return `无法打开：${err?.message ?? err}`
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'palace_save',
      description:
        '把一条显式备忘写入当前记忆宫的门厅（待归档抽屉），由馆员稍后归档进知识页。可选 palace（auto|user|work，默认当前工作区宫；无 cwd 时用户宫）与 room（建议归档到的 翼/室）。不会直接改写知识页。',
      parameters: {
        content: { type: 'string', required: true, description: '要记住的内容。' },
        palace: { type: 'string', description: 'auto（默认）| user | work。' },
        room: { type: 'string', description: '可选：建议归档到的 翼/室 地址，如 "preferences/answer-style"。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法保存记忆。'
        const content = String(args.content ?? '').trim()
        if (!content) return 'content 不能为空。'
        if (content.length > 20000) return 'content 过长（上限 20000 字符）。'
        try {
          const palace = resolvePalaceArg(args.palace)
          if (!palace) return INVALID_PALACE_MSG
          const r = await engine.saveManualNote({
            session,
            content,
            palace,
            room: typeof args.room === 'string' ? args.room.trim() : '',
          })
          return `已记入门厅：抽屉 ${r.id}（${r.palace === 'user' ? '用户宫' : '工作区宫'}），等待馆员归档。`
        } catch (err) {
          return `保存失败：${err?.message ?? err}`
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'palace_compile',
      description:
        '立即请求馆员归档当前会话所在记忆宫（或指定 palace）门厅里的待归档抽屉。只返回排队/受理状态，不等待 LLM 编译完成；完成后门厅数会减少、知识页更新。',
      parameters: {
        palace: { type: 'string', description: 'auto（默认，当前会话相关宫）| user | work。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法触发编译。'
        try {
          if (!engine.cfg().enabled) return '记忆宫殿总开关已关闭，无法触发编译。'
          const scope = resolvePalaceArg(args.palace)
          if (!scope) return INVALID_PALACE_MSG
          const { work, user } = engine.sessionStores(session)
          const stores = []
          if (scope === 'user') stores.push(user)
          else if (scope === 'work') {
            if (!work) return '当前会话没有工作目录，无法编译工作区宫。'
            stores.push(work)
          } else {
            if (work?.exists()) stores.push(work)
            if (user?.exists()) stores.push(user)
          }
          const existing = stores.filter((s) => s && s.exists())
          if (!existing.length) return '记忆宫尚未建立，没有可编译的门厅。'
          const lines = []
          for (const store of existing) {
            const pending = store.listInboxIds().length
            if (!pending) {
              lines.push(`${store.kind === 'user' ? '用户宫' : '工作区宫'}：门厅为空，无需编译。`)
              continue
            }
            engine.compiler?.trigger(store, { force: true })
            lines.push(`${store.kind === 'user' ? '用户宫' : '工作区宫'}：已受理（待归档 ${pending} 个），馆员将异步归档。`)
          }
          return lines.join('\n')
        } catch (err) {
          return `触发失败：${err?.message ?? err}`
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'palace_lint',
      description:
        '体检记忆宫殿的结构：门厅滞留、来源缺失、重复抽屉、[[双链]] 残留、廊道引用不存在等；只读，不改文件。默认检查当前会话相关的两宫。',
      parameters: {
        palace: { type: 'string', description: 'auto（默认）| user | work。' },
      },
      output: textOutput,
      async execute(args, exec) {
        const session = sessionOf(exec)
        if (!session) return '当前没有会话上下文，无法体检。'
        try {
          const scope = resolvePalaceArg(args.palace)
          if (!scope) return INVALID_PALACE_MSG
          const { work, user } = engine.sessionStores(session)
          let stores
          if (scope === 'user') stores = [user]
          else if (scope === 'work') stores = work ? [work] : []
          else stores = [work, user]
          stores = stores.filter((s) => s && s.exists())
          if (!stores.length) return '记忆宫尚未建立。'
          const issues = engine.lintStores(stores)
          return engine.formatLint(issues, stores.map((s) => (s.kind === 'user' ? '用户宫' : '工作区宫')).join(' + '))
        } catch (err) {
          return `体检失败：${err?.message ?? err}`
        }
      },
    }),
  )
}
