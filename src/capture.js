import { blocksText, compactDate, dateHeading, nowIso, shortSession } from './util.js'

const SKIP_ORIGINS = new Set(['subagent', 'side', 'rewind'])

export function createCapture(engine) {
  const buffers = new Map()
  const seenTurns = new Set()

  function captureEnabled(session) {
    if (SKIP_ORIGINS.has(session?.header?.origin)) return false
    const cfg = engine.cfg()
    return cfg.enabled && cfg.captureEnabled
  }

  function handle(session, event) {
    if (!session || !event || !captureEnabled(session)) return
    const sid = String(session.id ?? '')
    if (!sid) return
    const type = event.type

    if (type === 'turn/start') {
      buffers.set(sid, { turn: event.data?.turn ?? null, events: [], startedAt: nowIso() })
      return
    }

    const buf = buffers.get(sid) || { turn: null, events: [], startedAt: nowIso() }

    if (type === 'user/message') {
      if (event.data?.source?.kind !== 'user') return
      buf.events.push({ type, text: blocksText(event.data.content), seq: event.seq })
    } else if (type === 'assistant/message') {
      const text = blocksText(event.data?.message?.content)
      if (text.trim()) buf.events.push({ type, text, seq: event.seq })
    } else if (type === 'tool/call') {
      buf.events.push({
        type,
        name: String(event.data?.name ?? '?'),
        args: String(event.data?.arguments ?? ''),
        seq: event.seq,
      })
    } else if (type === 'tool/result') {
      const cfg = engine.cfg()
      const max = cfg.captureMaxToolResultChars
      let text = blocksText(event.data?.message?.content)
      if (text.length > max) {
        text = `${text.slice(0, max)}…〔已截断，全文见会话 ${sid} seq=${event.seq}〕`
      }
      buf.events.push({
        type,
        text,
        error: Boolean(event.data?.message?.isError || event.data?.error),
        seq: event.seq,
      })
    } else if (type === 'turn/end') {
      buffers.delete(sid)
      flush(sid, session, buf, event.data?.turn ?? buf.turn ?? 0, event.data?.reason?.kind ?? 'unknown')
      return
    } else {
      return
    }
    buffers.set(sid, buf)
  }

  function flush(sid, session, buf, turn, reason) {
    if (!buf.events.length) return
    const cfg = engine.cfg()
    if (!cfg.enabled || !cfg.captureEnabled) return
    if (SKIP_ORIGINS.has(session?.header?.origin)) return
    const turnKey = `${sid}:${turn}`
    if (seenTurns.has(turnKey)) return
    seenTurns.add(turnKey)
    if (seenTurns.size > 5000) {
      // bound the dedupe set; losing old entries only risks a duplicate drawer after a very long session
      const first = seenTurns.values().next().value
      if (first !== undefined) seenTurns.delete(first)
    }

    const id = `d-${compactDate()}-${shortSession(sid)}-t${turn}`
    let store
    try {
      store = engine.storeByScope(null, session, { init: true })
    } catch (err) {
      engine.log('warn', `无法确定记忆宫：${err?.message ?? err}`)
      return
    }

    const lines = [`# ${dateHeading()} 第 ${turn} 轮`, '']
    for (const ev of buf.events) {
      if (ev.type === 'user/message') {
        lines.push('## 用户', '', ev.text || '（空）', '')
      } else if (ev.type === 'assistant/message') {
        lines.push('## 助手', '', ev.text || '（空）', '')
      } else if (ev.type === 'tool/call') {
        lines.push('## 工具调用', '', `- ${ev.name}: ${ev.args}`, '')
      } else if (ev.type === 'tool/result') {
        lines.push(`## 工具结果（seq=${ev.seq}）${ev.error ? '〔错误〕' : ''}`, '', ev.text || '（空）', '')
      }
    }
    const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
    const data = {
      type: 'drawer',
      id,
      session: sid,
      turn,
      created: nowIso(),
      reason,
    }

    try {
      const header = typeof session.requestHeader === 'function' ? session.requestHeader() : undefined
      if (header?.config) engine.noteModel(store.root, header.config)
    } catch {
      // session may not expose a header yet
    }

    engine
      .withLock(store.root, () => {
        if (store.findDrawer(id)) return
        const written = store.writeInboxDrawer({ id, data, body })
        if (written.created) {
          store.appendLog(`捕获第 ${turn} 轮 → 门厅 ${id}（reason=${reason}）`)
          if (engine.compiler) engine.compiler.schedule(store, { reason: 'turn' })
        }
      })
      .catch((err) => engine.log('warn', `写入抽屉失败：${id}: ${err?.message ?? err}`))
  }

  function forget(sessionId) {
    buffers.delete(String(sessionId ?? ''))
  }

  return { handle, forget, flushWithTurn: null }
}