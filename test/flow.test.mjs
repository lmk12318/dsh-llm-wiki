import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { Engine } from '../src/engine.js'
import { createCapture } from '../src/capture.js'
import { createCompiler } from '../src/compile.js'
import { createRecall } from '../src/recall.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-flow-${name}-`))
}

function rawConfig(dir, extra = {}) {
  return {
    enabled: true,
    userRoot: path.join(dir, 'palace'),
    workspaceDirName: '.dsh-llm-wiki',
    captureEnabled: true,
    captureMaxToolResultChars: 20,
    compileEnabled: true,
    compileDebounceMs: 5,
    compileMaxWaitMs: 1000,
    compileMinPendingChars: 5,
    compileModel: '',
    compileMaxRounds: 5,
    compileMaxBatch: 4,
    compileMaxInputChars: 20000,
    compileTimeoutMs: 3000,
    recallEnabled: true,
    recallBudgetChars: 2000,
    recallMaxRooms: 3,
    pageHistoryLimit: 3,
    ...extra,
  }
}

function fakeCtx(extra = {}) {
  return { get: () => undefined, ...extra }
}

test('capture: turn events become a verbatim drawer and schedule compile', async () => {
  const dir = tmpDir('capture')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(fakeCtx(), rawConfig(dir, { compileEnabled: false }))
    const scheduled = []
    engine.compiler = { schedule: (store, opts) => scheduled.push({ store, opts }) }
    const capture = createCapture(engine)
    const session = {
      id: 'abcdef1234567890',
      header: { cwd: workdir },
      requestHeader: () => ({ config: { provider: 'p', model: 'm' } }),
    }
    capture.handle(session, { type: 'turn/start', seq: 1, data: { turn: 1 } })
    capture.handle(session, {
      type: 'user/message',
      seq: 2,
      data: { source: { kind: 'plugin:llm-wiki' }, content: [{ type: 'text', text: '注入块不该被捕获' }] },
    })
    capture.handle(session, {
      type: 'user/message',
      seq: 3,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: '以后回答先给结论' }] },
    })
    capture.handle(session, {
      type: 'assistant/message',
      seq: 4,
      data: { message: { content: [{ type: 'text', text: '好的。' }] } },
    })
    capture.handle(session, { type: 'tool/call', seq: 5, data: { name: 'bash', arguments: '{"command":"echo hi"}' } })
    capture.handle(session, {
      type: 'tool/result',
      seq: 6,
      data: { message: { content: [{ type: 'text', text: 'x'.repeat(50) }] } },
    })
    capture.handle(session, { type: 'turn/end', seq: 7, data: { turn: 1, reason: { kind: 'completed' } } })

    await new Promise((resolve) => setTimeout(resolve, 80))
    const store = engine.workStore(workdir)
    const inbox = store.listInboxEntries()
    assert.equal(inbox.length, 1)
    const raw = inbox[0].raw
    assert.match(raw, /以后回答先给结论/)
    assert.match(raw, /好的。/)
    assert.doesNotMatch(raw, /注入块不该被捕获/)
    assert.match(raw, /已截断，全文见会话 abcdef1234567890 seq=6/)
    assert.equal(inbox[0].data.turn, 1)
    assert.equal(inbox[0].data.reason, 'completed')
    assert.equal(scheduled.length, 1)
    assert.equal(scheduled[0].opts.reason, 'turn')
    assert.equal(engine.fallbackModels.get(path.resolve(store.root)).model, 'm')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('recall: pre-step only observes; runtime-context provider is idempotent and gated', async () => {
  const dir = tmpDir('recall')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir, { compileEnabled: false }))
    const user = engine.userStore({ init: true })
    user.writeInboxDrawer({
      id: 'd-20261218-abcd1234-t1',
      data: { type: 'drawer', id: 'd-20261218-abcd1234-t1', created: new Date().toISOString() },
      body: '# 第 1 轮\n\n## 用户\n以后回答先给结论\n',
    })
    user.setPlace({ wing: 'prefs', title: '偏好', summary: '个人偏好' })
    user.setPlace({
      wing: 'prefs',
      room: 'answer',
      title: '回答风格',
      summary: '用户希望回答结论先行',
      keywords: ['回答', '结论'],
      cues: ['若你在想怎么回话，这里放着答案。'],
    })
    user.moveDrawerToRoom('d-20261218-abcd1234-t1', 'prefs', 'answer')
    user.writePage({
      wing: 'prefs',
      room: 'answer',
      page: 'style',
      title: '回答风格',
      markdown: '# 回答风格\n\n结论先行，再给理由。模板占位 {{not_a_var}}\n',
      sources: ['d-20261218-abcd1234-t1'],
      keywords: ['回答', '结论'],
      historyLimit: 3,
    })
    const recall = createRecall(engine)
    const session = {
      id: 'sess-recall-1',
      header: { cwd: path.join(dir, 'no-such-workdir') },
      seq: 0,
      snapshotEvents: () => [],
    }
    const userMsg = createUserMessage({
      content: [{ type: 'text', text: '以后回答问题想先看结论' }],
      source: { kind: 'user' },
    })
    const payload = { agent: { session }, signal: { aborted: false } }
    const first = await recall.onPreStep(payload, async () => ({ kind: 'enter', messages: [userMsg] }))
    assert.equal(first.kind, 'enter')
    assert.equal(first.messages.length, 1, 'pre-step must not inject plugin-owned user messages')
    assert.equal(first.messages[0].id, userMsg.id)

    const providerCtx = { session, agent: { session } }
    const block1 = recall.contextText(providerCtx)
    assert.match(block1, /回答风格/)
    assert.match(block1, /【记忆宫殿 · 引路】/)
    assert.match(block1, /\{\{not_a_var\}\}/, 'recall text must keep literal template syntax')
    assert.doesNotMatch(block1, /<llm-wiki-recall>/)
    assert.ok(block1.length <= 2000)
    for (let i = 0; i < 5; i++) {
      assert.equal(recall.contextText(providerCtx), block1, 'provider must be idempotent for one user message')
    }
    assert.equal(engine.lastRecall.sessionId, 'sess-recall-1')
    assert.equal(engine.lastRecall.userMsgId, userMsg.id)
    assert.equal(engine.lastRecall.rooms, 1, 'lastRecall.rooms must count injected room chunks')
    assert.equal(engine.lastRecall.chars, block1.length)

    // Same user message in a later step: no change, same text.
    const second = await recall.onPreStep(payload, async () => ({ kind: 'enter', messages: [userMsg] }))
    assert.equal(second.messages.length, 1)
    assert.equal(recall.contextText(providerCtx), block1)

    // Unrelated new message: low-score body matches are filtered out → empty text.
    const unrelated = createUserMessage({
      content: [{ type: 'text', text: '今天天气如何' }],
      source: { kind: 'user' },
    })
    const third = await recall.onPreStep(payload, async () => ({ kind: 'enter', messages: [unrelated] }))
    assert.equal(third.messages.length, 1)
    assert.equal(recall.contextText(providerCtx), '')

    // Recall disabled → empty.
    engine.rawConfig.recallEnabled = false
    assert.equal(recall.contextText(providerCtx), '')
    engine.rawConfig.recallEnabled = true

    // Subagent origin → empty.
    session.header.origin = 'subagent'
    assert.equal(recall.contextText(providerCtx), '')
    session.header.origin = undefined

    // Fallback when a restored session has no pre-step record yet.
    recall.forget('sess-recall-1')
    session.snapshotEvents = () => [
      { type: 'user/message', data: { id: userMsg.id, source: { kind: 'user' }, content: [{ type: 'text', text: '以后回答问题想先看结论' }] } },
    ]
    assert.equal(recall.contextText(providerCtx), block1)
    recall.forget('sess-recall-1')
    session.snapshotEvents = () => []
    assert.equal(recall.contextText(providerCtx), '')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function toolCallChunks(calls, startIndex = 0) {
  const chunks = []
  calls.forEach((call, i) => {
    const index = startIndex + i
    const id = call.id || `call-${index}`
    const args = JSON.stringify(call.args ?? {})
    chunks.push({ type: 'block-start', index, blockType: 'tool-call' })
    chunks.push({ type: 'tool-call-delta', index, id, name: call.name, argumentsDelta: args })
    chunks.push({ type: 'block-end', index, block: { type: 'tool-call', id, name: call.name, arguments: args } })
  })
  chunks.push({ type: 'finish', reason: { kind: 'tool-calls' } })
  return chunks
}

async function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
  throw new Error('waitFor timeout')
}

test('compiler: tool loop files drawer, writes page and corridor, logs, done', async () => {
  const dir = tmpDir('compile')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const drawerId = 'd-20261218-abcdef12-t1'
    const scripts = [
      toolCallChunks([
        { name: 'set_place', args: { address: 'prefs', title: '偏好', summary: '个人偏好' } },
        {
          name: 'set_place',
          args: {
            address: 'prefs/answer',
            title: '回答风格',
            summary: '用户希望回答结论先行',
            keywords: ['回答', '结论'],
            cues: ['若你在想怎么回话，这里放着答案。'],
          },
        },
        { name: 'set_place', args: { address: 'prefs/tools', title: '工具', summary: '工具偏好' } },
        { name: 'file_drawer', args: { drawer: drawerId, wing: 'prefs', room: 'answer' } },
        {
          name: 'put_corridor',
          args: {
            slug: 'answer-tools',
            title: '从回答到工具',
            rooms: ['prefs/answer', 'prefs/tools'],
            notes: ['先谈回答', '再谈工具'],
          },
        },
        {
          name: 'write_page',
          args: {
            address: 'prefs/answer/style',
            markdown: `# 回答风格\n\n结论先行，再给理由。\n\n佐证：${drawerId}`,
            sources: [drawerId],
            keywords: ['回答', '结论'],
          },
        },
      ]),
      toolCallChunks([{ name: 'done', args: { summary: '已归档 1 个抽屉并写 1 页' } }]),
      toolCallChunks([{ name: 'done', args: { summary: 'no-op' } }]),
    ]
    const calls = []
    const fakeLlm = {
      stream(options) {
        calls.push(options)
        const chunks = scripts.shift() || []
        return (async function* () {
          for (const chunk of chunks) yield chunk
        })()
      },
    }
    const ctx = fakeCtx({ llm: fakeLlm })
    const engine = new Engine(ctx, rawConfig(dir))
    const work = engine.workStore(workdir, { init: true })
    engine.noteModel(work.root, { provider: 'fake', model: 'fake-model' })
    work.writeInboxDrawer({
      id: drawerId,
      data: { type: 'drawer', id: drawerId, created: new Date().toISOString(), session: 'abcdef12-session', turn: 1 },
      body: '# 第 1 轮\n\n## 用户\n以后回答先给结论\n',
    })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    compiler.trigger(work, { force: true })
    await waitFor(() => work.listInboxIds().length === 0 && calls.length >= 2)
    await waitFor(() => compiler.statusFor(work.root).state === 'idle')

    assert.equal(calls.length, 2)
    assert.ok(calls[0].tools.some((tool) => tool.name === 'file_drawer'))
    assert.ok(calls[0].tools.some((tool) => tool.name === 'done'))
    assert.equal(calls[0].provider, 'fake')
    assert.equal(calls[0].model, 'fake-model')

    const found = work.findDrawer(drawerId)
    assert.equal(found.where, 'room')
    assert.equal(found.wing, 'prefs')
    assert.equal(found.room, 'answer')
    const page = work.readPage('prefs', 'answer', 'style')
    assert.ok(page)
    assert.match(page.raw, new RegExp(drawerId))
    assert.ok(!/\[\[|\]\]/.test(page.raw))
    assert.ok(work.listCorridorDocs().some((c) => c.slug === 'answer-tools'))
    const door = work.readFile('wings/prefs/rooms/answer/_room.md')
    assert.match(door, /回答风格/)
    assert.match(door, /从回答到工具/)
    assert.match(work.readFile(`log/${new Date().toISOString().slice(0, 7)}.md`), /馆员归档完成/)
    const status = compiler.statusFor(work.root)
    assert.equal(status.lastError, null)
    assert.equal(status.lastResult, 'done')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('compiler: failure keeps drawer in inbox and records error', async () => {
  const dir = tmpDir('compile-fail')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const fakeLlm = {
      stream() {
        return (async function* () {
          yield { type: 'finish', reason: { kind: 'error', failure: { message: 'boom', code: 'E_TEST' } } }
        })()
      },
    }
    const engine = new Engine(fakeCtx({ llm: fakeLlm }), rawConfig(dir))
    const work = engine.workStore(workdir, { init: true })
    engine.noteModel(work.root, { provider: 'fake', model: 'fake-model' })
    work.writeInboxDrawer({
      id: 'd-20261218-abcdef12-t1',
      data: { type: 'drawer', id: 'd-20261218-abcdef12-t1', created: new Date().toISOString() },
      body: '# 第 1 轮\n\n## 用户\n内容\n',
    })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    compiler.trigger(work, { force: true })
    await waitFor(() => compiler.statusFor(work.root).lastResult !== null)
    assert.equal(work.listInboxIds().length, 1)
    const status = compiler.statusFor(work.root)
    assert.ok(status.lastError)
    assert.equal(status.lastResult, 'finish-error')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
test('idle compiler: sweeps pending door hall only when idle', async () => {
  const dir = tmpDir('idle')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const drawerId = 'd-20261218-idle0001-t1'
    const scripts = [
      toolCallChunks([
        { name: 'set_place', args: { address: 'misc', title: '杂项', summary: '一次性记录' } },
        { name: 'set_place', args: { address: 'misc/chatter', title: '流水账', summary: '只存原文' } },
        { name: 'file_drawer', args: { drawer: drawerId, wing: 'misc', room: 'chatter' } },
      ]),
      toolCallChunks([{ name: 'done', args: { summary: '空闲归档完成' } }]),
      toolCallChunks([{ name: 'done', args: { summary: 'no-op' } }]),
    ]
    const fakeLlm = {
      stream() {
        const chunks = scripts.shift() || []
        return (async function* () {
          for (const chunk of chunks) yield chunk
        })()
      },
    }
    let agentsList = [{ status: 'running' }]
    const ctx = {
      llm: fakeLlm,
      get(name) {
        if (name === 'llm') return fakeLlm
        if (name === 'agents') return { list: () => agentsList }
        return undefined
      },
    }
    const engine = new Engine(
      ctx,
      rawConfig(dir, {
        compileDebounceMs: 600000,
        compileMaxWaitMs: 600000,
        compileMinPendingChars: 999999,
        idleCompileEnabled: true,
        idleCompileDelayMs: 0,
        idleCompileIntervalMs: 60000,
      }),
    )
    const work = engine.workStore(workdir, { init: true })
    engine.noteModel(work.root, { provider: 'fake', model: 'fake-model' })
    work.writeInboxDrawer({
      id: drawerId,
      data: { type: 'drawer', id: drawerId, created: new Date().toISOString(), session: 'abcdef12-session', turn: 1 },
      body: '# 第 1 轮\n\n## 用户\n一次性内容\n',
    })
    const compiler = createCompiler(engine)
    engine.compiler = compiler

    const busy = await compiler.idleSweep()
    assert.equal(busy.skipped, 'busy')
    assert.deepEqual(work.listInboxIds(), [drawerId])

    agentsList = [{ status: 'idle' }]
    const swept = await compiler.idleSweep()
    assert.equal(swept.triggered, 1)
    await waitFor(() => work.listInboxIds().length === 0)
    await waitFor(() => compiler.statusFor(work.root).state === 'idle')
    const found = work.findDrawer(drawerId)
    assert.equal(found.where, 'room')
    assert.equal(found.wing, 'misc')
    assert.equal(found.room, 'chatter')
    assert.equal(compiler.statusFor(work.root).lastError, null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('idle compiler: recent activity or disabled compile blocks the sweep', async () => {
  const dir = tmpDir('idle-gate')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(
      fakeCtx({ get: (name) => (name === 'agents' ? { list: () => [] } : undefined) }),
      rawConfig(dir, {
        idleCompileEnabled: true,
        idleCompileDelayMs: 60000,
        idleCompileIntervalMs: 60000,
      }),
    )
    const work = engine.workStore(workdir, { init: true })
    work.writeInboxDrawer({
      id: 'd-20261218-idle0002-t1',
      data: { type: 'drawer', id: 'd-20261218-idle0002-t1', created: new Date().toISOString() },
      body: '# 第 1 轮\n\n## 用户\n内容\n',
    })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    compiler.noteActivity()
    const recent = await compiler.idleSweep()
    assert.equal(recent.skipped, 'recent-activity')
    assert.equal(work.listInboxIds().length, 1)

    const raw2 = rawConfig(dir, { compileEnabled: false, idleCompileEnabled: true, idleCompileDelayMs: 0 })
    const engine2 = new Engine(
      fakeCtx({ get: (name) => (name === 'agents' ? { list: () => [] } : undefined) }),
      raw2,
    )
    const work2 = engine2.workStore(path.join(dir, 'proj2'), { init: true })
    work2.writeInboxDrawer({
      id: 'd-20261218-idle0003-t1',
      data: { type: 'drawer', id: 'd-20261218-idle0003-t1', created: new Date().toISOString() },
      body: '内容',
    })
    const compiler2 = createCompiler(engine2)
    engine2.compiler = compiler2
    const disabled = await compiler2.idleSweep()
    assert.equal(disabled.skipped, 'disabled')
    assert.equal(work2.listInboxIds().length, 1)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
