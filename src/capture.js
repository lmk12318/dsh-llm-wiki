import { blocksText, compactDate, dateHeading, nowIso, shortSession, randomHex } from './util.js'

const SKIP_ORIGINS = new Set(['subagent', 'side', 'rewind'])

export function createCapture(engine) {
  const buffers = new Map()
  const seenTurns = new Set()
  const pendingTurns = new Set()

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
      if (buffers.size >= 500 && !buffers.has(sid)) {
        const oldest = buffers.keys().next().value
        if (oldest !== undefined) buffers.delete(oldest)
      }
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
      const cfg = engine.cfg()
      const maxArgs = cfg.captureMaxToolArgsChars ?? cfg.captureMaxToolResultChars
      let args = String(event.data?.arguments ?? '')
      if (args.length > maxArgs) {
        args = `${args.slice(0, maxArgs)}…〔参数已截断〕`
      }
      buf.events.push({
        type,
        name: String(event.data?.name ?? '?'),
        args,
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
    if (seenTurns.has(turnKey) || pendingTurns.has(turnKey)) return
    pendingTurns.add(turnKey)

    const id = `d-${compactDate()}-${shortSession(sid)}-t${turn}`
    let store
    try {
      store = engine.storeByScope(null, session, { init: true })
    } catch (err) {
      pendingTurns.delete(turnKey)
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
        // On a cross-session id collision (same 8-char prefix + turn) pick a fresh
        // suffix instead of dropping the turn. Mark seen only after durable success.
        let finalId = id
        while (true) {
          const existing = store.findDrawer(finalId)
          if (!existing) break
          if (String(existing.data?.session || '') === sid) return false
          finalId = `${id}-${randomHex(2)}`
        }
        const written = store.writeInboxDrawer({ id: finalId, data: { ...data, id: finalId }, body })
        if (written.created) {
          store.appendLog(`捕获第 ${turn} 轮 → 门厅 ${finalId}（reason=${reason}）`)
          if (engine.compiler) engine.compiler.schedule(store, { reason: 'turn' })
        }
        return true
      })
      .then((ok) => {
        if (ok) {
          seenTurns.add(turnKey)
          if (seenTurns.size > 5000) {
            const first = seenTurns.values().next().value
            if (first !== undefined) seenTurns.delete(first)
          }
        }
      })
      .catch((err) => engine.log('warn', `写入抽屉失败：${id}: ${err?.message ?? err}`))
      .finally(() => pendingTurns.delete(turnKey))
  }

  function forget(sessionId) {
    buffers.delete(String(sessionId ?? ''))
  }

  return { handle, forget }
}
