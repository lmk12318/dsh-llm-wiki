import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { Engine } from '../src/engine.js'
import { parseAddress } from '../src/address.js'
import { createCompiler } from '../src/compile.js'
import { createCapture } from '../src/capture.js'
import { createRecall, buildRecallBlock } from '../src/recall.js'
import { snapshotConfig } from '../src/config.js'
import { parseMarkdown, serializeMarkdown, asArray } from '../src/util.js'
import { PalaceStore } from '../src/store.js'
import { handleApi, registerApi } from '../src/api.js'
import { apply as applyPlugin } from '../src/index.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-fix-${name}-`))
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
    recallMinScore: 5,
    pageHistoryLimit: 3,
    ...extra,
  }
}

function fakeCtx(extra = {}) {
  return { get: () => undefined, ...extra }
}

async function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('waitFor timeout')
}

function toolCallChunks(calls) {
  const chunks = []
  calls.forEach((call, index) => {
    const id = call.id || `call-${index}`
    const args = JSON.stringify(call.args ?? {})
    chunks.push({ type: 'block-start', index, blockType: 'tool-call' })
    chunks.push({ type: 'tool-call-delta', index, id, name: call.name, argumentsDelta: args })
    chunks.push({ type: 'block-end', index, block: { type: 'tool-call', id, name: call.name, arguments: args } })
  })
  chunks.push({ type: 'finish', reason: { kind: 'tool-calls' } })
  return chunks
}

function seedAnswerPalace(store) {
  const id = 'd-20261218-abcd1234-t1'
  store.writeInboxDrawer({
    id,
    data: { type: 'drawer', id, created: new Date().toISOString(), session: 'abcd1234-session', turn: 1 },
    body: '# 第 1 轮\n\n## 用户\n以后回答先给结论\n',
  })
  store.setPlace({ wing: 'prefs', title: '偏好', summary: '个人偏好' })
  store.setPlace({
    wing: 'prefs',
    room: 'answer',
    title: '回答风格',
    summary: '用户希望回答结论先行',
    keywords: ['回答', '结论'],
    cues: ['若你在想怎么回话，这里放着答案。'],
  })
  store.moveDrawerToRoom(id, 'prefs', 'answer')
  store.writePage({
    wing: 'prefs',
    room: 'answer',
    page: 'style',
    title: '回答风格',
    markdown: `# 回答风格\n\n结论先行，再给理由。\n\n佐证：${id}\n`,
    sources: [id],
    keywords: ['回答', '结论'],
    historyLimit: 3,
  })
  return { id }
}

test('B9: host bundle keeps @deepseek-ai external, shrinks, and loads', async () => {
  const bundle = fs.readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  assert.ok(bundle.length < 260000, `host bundle should not inline host packages (got ${bundle.length} bytes)`)
  assert.match(bundle, /from "@deepseek-ai\/dsh-llm"/)
  assert.match(bundle, /from "@deepseek-ai\/dsh-tools"/)
  assert.doesNotMatch(bundle, /class BlockAssembler|BlockAssembler = class/)
  const mod = await import('../lib/index.js')
  assert.equal(typeof mod.apply, 'function')
  assert.equal(mod.name, 'llm-wiki')
})

test('B1: plugin registers the runtime-context provider with interpolate:false and a non-mutating pre-step', async () => {
  const dir = tmpDir('register')
  const effects = []
  const sections = []
  const contexts = []
  const listeners = []
  try {
    const ctx = {
      get: () => undefined,
      fiber: {},
      on(event, handler, opts) {
        listeners.push({ event, handler, opts })
        return () => {}
      },
      effect(fn) {
        const d = fn()
        if (typeof d === 'function') effects.push(d)
        return d
      },
      inject() {},
      systemPrompt: {
        section(s) {
          sections.push(s)
          return () => {}
        },
        context(c) {
          contexts.push(c)
          return () => {}
        },
      },
      tools: {
        register() {
          return () => {}
        },
      },
    }
    applyPlugin(ctx, rawConfig(dir))
    assert.equal(contexts.length, 1)
    const provider = contexts[0]
    assert.equal(provider.name, 'llm-wiki-recall')
    assert.equal(provider.interpolate, false)
    assert.equal(typeof provider.text, 'function')
    assert.ok(Number.isFinite(provider.order))
    assert.ok(sections[0].text.includes('runtime-context'))
    assert.doesNotMatch(sections[0].text, /<llm-wiki-recall>/)
    const preStep = listeners.find((l) => l.event === 'agent/pre-step')
    assert.ok(preStep)
    assert.equal(preStep.opts?.prepend, true)
    const session = { id: 's1', header: { cwd: path.join(dir, 'proj') }, snapshotEvents: () => [] }
    const userMsg = {
      id: 'u1',
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '你好' }],
    }
    const decision = { kind: 'enter', messages: [userMsg] }
    const out = await preStep.handler({ agent: { session }, signal: { aborted: false } }, async () => decision)
    assert.equal(out, decision, 'pre-step must return the decision unchanged')
    assert.equal(out.messages.length, 1)
    assert.equal(typeof provider.text({ session, agent: { session } }), 'string')
  } finally {
    for (const d of effects) {
      try {
        d()
      } catch {
        // ignore
      }
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B2: recall budget does not double-count the excerpt and respects maxExcerpt=0', () => {
  const dir = tmpDir('budget')
  try {
    const store = new PalaceStore({ root: path.join(dir, 'palace'), kind: 'user', id: 'user' })
    store.init()
    const drawerId = 'd-20261218-budget01-t1'
    store.writeInboxDrawer({
      id: drawerId,
      data: { type: 'drawer', id: drawerId, created: new Date().toISOString() },
      body: '预算相关',
    })
    store.setPlace({ wing: 'budget', title: '预算翼', summary: '预算测试' })
    store.setPlace({
      wing: 'budget',
      room: 'room',
      title: '预算室',
      summary: '预算摘要',
      keywords: ['预算测试'],
      cues: ['若你在想预算，这里放着答案。'],
    })
    store.moveDrawerToRoom(drawerId, 'budget', 'room')
    store.writePage({
      wing: 'budget',
      room: 'room',
      page: 'page',
      title: '预算页',
      markdown: `# 预算页\n\n预算正文段落 ${'甲'.repeat(400)}\n`,
      sources: [drawerId],
      keywords: ['预算测试'],
    })

    const cfg = { recallBudgetChars: 200, recallMaxRooms: 3, recallMinScore: 5 }
    const tight = buildRecallBlock('预算测试', [store], cfg)
    assert.ok(tight)
    assert.equal(tight.roomCount, 1)
    assert.ok(tight.text.length <= 200, `text length ${tight.text.length} should stay within budget`)
    assert.match(tight.text, /预算室/)
    assert.doesNotMatch(tight.text, /预算正文段落/, 'tight budget must not include an excerpt it cannot afford')

    const roomy = buildRecallBlock('预算测试', [store], { ...cfg, recallBudgetChars: 2000 })
    assert.ok(roomy)
    assert.match(roomy.text, /预算正文段落/)
    assert.ok(roomy.text.length <= 2000)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B3: turn events do not reset failures; auto compile pauses at the circuit breaker; force resumes', async () => {
  const dir = tmpDir('circuit')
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
    id: 'd-20261218-circ0001-t1',
    data: { type: 'drawer', id: 'd-20261218-circ0001-t1', created: new Date().toISOString() },
    body: '# 第 1 轮\n\n## 用户\n内容\n',
  })
  const compiler = createCompiler(engine)
  engine.compiler = compiler
  try {
    for (let i = 1; i <= 4; i++) {
      compiler.schedule(work, { reason: 'turn', delayMs: 1 })
      await waitFor(() => compiler.statusFor(work.root).failures === i)
      if (i === 1) {
        // A normal turn event while a retry timer is pending must not clear failures.
        compiler.schedule(work, { reason: 'turn' })
        assert.equal(compiler.statusFor(work.root).failures, 1)
      }
    }
    const paused = compiler.statusFor(work.root)
    assert.equal(paused.paused, true)
    assert.match(paused.lastError, /已暂停/)
    compiler.schedule(work, { reason: 'turn', delayMs: 1 })
    await new Promise((resolve) => setTimeout(resolve, 40))
    assert.equal(compiler.statusFor(work.root).failures, 4)
    assert.equal(compiler.statusFor(work.root).queued, false)

    // Manual force trigger resets the breaker and tries again.
    compiler.trigger(work, { force: true })
    await waitFor(() => compiler.statusFor(work.root).failures === 1)
    assert.equal(compiler.statusFor(work.root).paused, false)
    assert.doesNotMatch(compiler.statusFor(work.root).lastError, /已暂停/)
  } finally {
    compiler.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B4: done does not skip sibling tool calls; statusFor reports the real pending count', async () => {
  const dir = tmpDir('done-order')
  const workdir = path.join(dir, 'proj')
  fs.mkdirSync(workdir, { recursive: true })
  const drawerId = 'd-20261218-done0001-t1'
  const scripts = [
    toolCallChunks([
      { name: 'set_place', args: { address: 'misc', title: '杂项', summary: '杂项记录' } },
      { name: 'set_place', args: { address: 'misc/notes', title: '笔记', summary: '归档笔记' } },
      { name: 'file_drawer', args: { drawer: drawerId, wing: 'misc', room: 'notes' } },
      { name: 'done', args: { summary: '先宣告完成' } },
      {
        name: 'write_page',
        args: { address: 'misc/notes/page', markdown: `# 笔记\n\n完成后的写页。来源 ${drawerId}`, sources: [drawerId] },
      },
    ]),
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
  const engine = new Engine(fakeCtx({ llm: fakeLlm }), rawConfig(dir))
  const work = engine.workStore(workdir, { init: true })
  engine.noteModel(work.root, { provider: 'fake', model: 'fake-model' })
  work.writeInboxDrawer({
    id: drawerId,
    data: { type: 'drawer', id: drawerId, created: new Date().toISOString(), session: 'abcdef12-session', turn: 1 },
    body: '# 第 1 轮\n\n## 用户\n一次性内容\n',
  })
  const compiler = createCompiler(engine)
  engine.compiler = compiler
  try {
    assert.equal(compiler.statusFor(work.root).pending, 1, 'statusFor must report the real inbox count')
    compiler.trigger(work, { force: true })
    await waitFor(() => work.listInboxIds().length === 0 && work.readPage('misc', 'notes', 'page'))
    await waitFor(() => compiler.statusFor(work.root).state === 'idle')
    assert.ok(work.readPage('misc', 'notes', 'page'), 'write_page after done must still execute')
    assert.equal(compiler.statusFor(work.root).pending, 0)
    assert.equal(compiler.statusFor(work.root).lastResult, 'done')
  } finally {
    compiler.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B5: workspace .gitignore, tool args truncation, and workspaceDirName validation', async () => {
  const dir = tmpDir('guard')
  try {
    const fresh = new PalaceStore({ root: path.join(dir, 'fresh'), kind: 'work', id: 'work:fresh' })
    fresh.init()
    assert.equal(fs.readFileSync(path.join(dir, 'fresh', '.gitignore'), 'utf8'), '*\n!.gitignore\n')

    // Existing palace directories get a .gitignore on the next init too.
    const oldRoot = path.join(dir, 'old')
    fs.mkdirSync(oldRoot, { recursive: true })
    fs.writeFileSync(path.join(oldRoot, 'SCHEMA.md'), 'x', 'utf8')
    const oldStore = new PalaceStore({ root: oldRoot, kind: 'work', id: 'work:old' })
    oldStore.init()
    assert.ok(fs.existsSync(path.join(oldRoot, '.gitignore')))

    // Tool call arguments are truncated.
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(fakeCtx(), rawConfig(dir, { compileEnabled: false, captureMaxToolArgsChars: 10 }))
    const capture = createCapture(engine)
    const session = { id: 'abcdef1234567890', header: { cwd: workdir } }
    capture.handle(session, { type: 'turn/start', seq: 1, data: { turn: 1 } })
    capture.handle(session, {
      type: 'tool/call',
      seq: 2,
      data: { name: 'bash', arguments: 'SECRET_ARG_'.repeat(60) },
    })
    capture.handle(session, { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'completed' } } })
    await waitFor(() => engine.workStore(workdir).listInboxEntries().length === 1)
    const raw = engine.workStore(workdir).listInboxEntries()[0].raw
    assert.match(raw, /…〔参数已截断〕/)
    assert.doesNotMatch(raw, /SECRET_ARG_SECRET_ARG/)

    // Invalid workspaceDirName falls back to the default and never escapes cwd.
    const cfg = snapshotConfig({ workspaceDirName: '../escape' })
    assert.equal(cfg.workspaceDirName, '.dsh-llm-wiki')
    const engine2 = new Engine(fakeCtx(), rawConfig(dir, { workspaceDirName: '../escape' }))
    const root = engine2.workRoot(workdir)
    assert.equal(path.resolve(root), path.resolve(workdir, '.dsh-llm-wiki'))
    assert.ok(root.startsWith(path.resolve(workdir) + path.sep))

    // API rejects out-of-range and illegal values.
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { workspaceDirName: '../escape' } }),
      (err) => err.status === 400,
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { recallBudgetChars: 100 } }),
      (err) => err.status === 400 && /200/.test(err.message),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B6: batched writes flush doors once; drawer index and parse cache stay correct', () => {
  const dir = tmpDir('perf')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    const originalWriteDoor = store._writeDoor.bind(store)
    let doorWrites = 0
    store._writeDoor = (...args) => {
      doorWrites += 1
      return originalWriteDoor(...args)
    }
    store.beginBatch()
    store.setPlace({ wing: 'wing', title: '翼', summary: '说明' })
    store.setPlace({ wing: 'wing', room: 'room', title: '室', summary: '室说明' })
    const ids = []
    for (let i = 0; i < 8; i++) {
      const id = `d-20261218-batch${String(i).padStart(3, '0')}-t1`
      ids.push(id)
      store.writeInboxDrawer({ id, data: { type: 'drawer', id, created: new Date().toISOString() }, body: `内容 ${i}` })
      store.moveDrawerToRoom(id, 'wing', 'room')
    }
    const roomDoorBefore = store.readFile('wings/wing/rooms/room/_room.md')
    assert.doesNotMatch(roomDoorBefore, /## 抽屉/, 'door refresh must be deferred while batching')
    store.endBatch()
    const roomDoor = store.readFile('wings/wing/rooms/room/_room.md')
    for (const id of ids) assert.match(roomDoor, new RegExp(id))
    assert.ok(doorWrites <= 8, `expected one batched door refresh, got ${doorWrites} door writes`)
    store._writeDoor = originalWriteDoor

    // Drawer index: removing a file externally makes the lookup miss and rebuild.
    const first = ids[0]
    assert.equal(store.findDrawer(first)?.where, 'room')
    fs.rmSync(path.join(root, 'wings', 'wing', 'rooms', 'room', 'drawers', `${first}.md`))
    assert.equal(store.findDrawer(first), null)

    // Parsed-file cache is invalidated when the file changes.
    store.writePage({
      wing: 'wing',
      room: 'room',
      page: 'page',
      title: '页',
      markdown: '# 页\n\n原始正文\n',
      sources: [ids[1]],
      keywords: ['原始'],
    })
    const pageFile = path.join(root, 'wings', 'wing', 'rooms', 'room', 'pages', 'page.md')
    let docs = store.collectDocs({ includeDrawers: false })
    assert.match(docs.find((d) => d.type === 'page').body, /原始正文/)
    fs.writeFileSync(pageFile, fs.readFileSync(pageFile, 'utf8').replace('原始正文', '改后正文内容更长一些'), 'utf8')
    docs = store.collectDocs({ includeDrawers: false })
    assert.match(docs.find((d) => d.type === 'page').body, /改后正文内容更长一些/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B7.1: manual page save writes history and replaces frontmatter; validation maps to 400', () => {
  const dir = tmpDir('savepage')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    const { id } = seedAnswerPalace(store)
    const before = store.readPage('prefs', 'answer', 'style')
    assert.match(before.raw, new RegExp(id))
    const content = '---\ntype: page\ntitle: 回答风格\nstatus: active\n---\n\n# 回答风格\n\n人工改写正文\n'
    const saved = store.savePageRaw({
      wing: 'prefs',
      room: 'answer',
      page: 'style',
      content,
      expectedHash: before.hash,
      historyLimit: 3,
    })
    assert.ok(saved.history && fs.existsSync(saved.history), 'manual save must write a history snapshot')
    const after = store.readPage('prefs', 'answer', 'style')
    assert.match(after.raw, /人工改写正文/)
    assert.doesNotMatch(after.raw, new RegExp(id), 'removed sources key must not be merged back')
    assert.doesNotMatch(after.raw, /关键词|结论/, 'removed keywords must not be merged back')
    assert.match(after.raw, /type: "page"/)

    assert.throws(
      () =>
        store.savePageRaw({
          wing: 'prefs',
          room: 'answer',
          page: 'style',
          content: '---\ntype: page\nsources: ["d-missing"]\n---\n\n# 页\n\n正文\n',
          historyLimit: 3,
        }),
      (err) => err.status === 400 && /来源抽屉不存在/.test(err.message),
    )
    assert.throws(
      () =>
        store.savePageRaw({
          wing: 'prefs',
          room: 'answer',
          page: 'style',
          content: '---\ntype: page\n---\n\n# 页\n\n[[bad]]\n',
          historyLimit: 3,
        }),
      (err) => err.status === 400,
    )

    // History pruning keeps at most historyLimit snapshots.
    for (let i = 0; i < 4; i++) {
      const cur = store.readPage('prefs', 'answer', 'style')
      store.savePageRaw({
        wing: 'prefs',
        room: 'answer',
        page: 'style',
        content: `---\ntype: page\ntitle: 回答风格\n---\n\n# 回答风格\n\n第 ${i} 次\n`,
        expectedHash: cur.hash,
        historyLimit: 2,
      })
    }
    const histDir = path.join(root, 'history', 'prefs', 'answer')
    const histFiles = fs.readdirSync(histDir).filter((n) => n.startsWith('style@'))
    assert.ok(histFiles.length <= 2, `history should be pruned to 2, got ${histFiles.length}`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B7.2: frontmatter parsing supports unindented lists and single-quoted arrays, and rejects bad arrays', () => {
  const unindented = parseMarkdown('---\nkeywords:\n- 甲\n- 乙\nsources: []\n---\nbody\n')
  assert.deepEqual(unindented.data.keywords, ['甲', '乙'])
  assert.deepEqual(unindented.data.sources, [])
  const singleQuoted = parseMarkdown("---\nsources: ['a', 'b']\n---\n")
  assert.deepEqual(singleQuoted.data.sources, ['a', 'b'])
  assert.throws(() => parseMarkdown('---\nkeywords: [a, \'b]\n---\n'), /无法解析 frontmatter 数组/)
  assert.deepEqual(asArray('单值'), ['单值'])
  assert.deepEqual(asArray(''), [])

  const data = {
    type: 'page',
    title: '标题：含冒号 # 井号 "引号"',
    sources: ['d-1', 'd-2'],
    keywords: ['甲', '乙,丙'],
    status: 'active',
    count: 3,
    flag: true,
  }
  const round = parseMarkdown(serializeMarkdown(data, '# 正文\n\n内容\n'))
  assert.deepEqual(round.data, data)
  assert.match(round.body, /# 正文/)
})

test('B7.3/4: drawer address is validated against its room and readTarget has no write side effects', () => {
  const dir = tmpDir('address')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const drawerId = 'd-20261218-addr0001-t1'
    store.writeInboxDrawer({
      id: drawerId,
      data: { type: 'drawer', id: drawerId, created: new Date().toISOString() },
      body: '抽屉内容',
    })
    store.setPlace({ wing: 'w', title: '翼' })
    store.setPlace({ wing: 'w', room: 'r1', title: '室一' })
    store.setPlace({ wing: 'w', room: 'r2', title: '室二' })
    store.moveDrawerToRoom(drawerId, 'w', 'r1')

    assert.throws(
      () => engine.readTarget(store, `w/r2/drawers/${drawerId}`),
      /不在指定的室 w\/r2/,
    )
    const ok = engine.readTarget(store, `w/r1/drawers/${drawerId}`)
    assert.equal(ok.kind, 'drawer')
    assert.equal(ok.drawerId, drawerId)

    const palaceFile = path.join(root, 'palace.md')
    const roomDoorFile = path.join(root, 'wings', 'w', 'rooms', 'r1', '_room.md')
    const beforePalace = fs.readFileSync(palaceFile, 'utf8')
    const beforeRoom = fs.readFileSync(roomDoorFile, 'utf8')
    assert.throws(() => engine.readTarget(store, 'missing-wing'), /找不到目标/)
    assert.throws(() => engine.readTarget(store, 'w/r1/missing-page'), /找不到目标/)
    assert.equal(fs.readFileSync(palaceFile, 'utf8'), beforePalace)
    assert.equal(fs.readFileSync(roomDoorFile, 'utf8'), beforeRoom)
    assert.equal(fs.existsSync(path.join(root, 'wings', 'missing-wing')), false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B7.5: relocating a drawer dedupes identical targets and rejects conflicting ones', () => {
  const dir = tmpDir('relocate')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    const id = 'd-20261218-move0001-t1'
    store.writeInboxDrawer({
      id,
      data: { type: 'drawer', id, created: new Date().toISOString() },
      body: '版本一',
    })
    store.setPlace({ wing: 'w', title: '翼' })
    store.setPlace({ wing: 'w', room: 'r1', title: '室一' })
    store.setPlace({ wing: 'w', room: 'r2', title: '室二' })
    store.moveDrawerToRoom(id, 'w', 'r1')

    // Conflicting content already in target room → explicit conflict, source stays.
    const targetFile = path.join(root, 'wings', 'w', 'rooms', 'r2', 'drawers', `${id}.md`)
    fs.mkdirSync(path.dirname(targetFile), { recursive: true })
    fs.writeFileSync(
      targetFile,
      serializeMarkdown({ type: 'drawer', id, created: new Date().toISOString() }, '版本二不同'),
      'utf8',
    )
    assert.throws(() => store.moveDrawerToRoom(id, 'w', 'r2'), (err) => err.code === 'conflict' && err.status === 409)
    assert.equal(store.findDrawer(id).room, 'r1')

    // Identical content already in target room → dedupe (delete source), no duplicate in lint.
    const srcFile = path.join(root, 'wings', 'w', 'rooms', 'r1', 'drawers', `${id}.md`)
    fs.copyFileSync(srcFile, targetFile)
    const moved = store.moveDrawerToRoom(id, 'w', 'r2')
    assert.equal(moved.moved, false)
    assert.equal(moved.deduped, true)
    assert.equal(fs.existsSync(srcFile), false)
    assert.equal(fs.existsSync(targetFile), true)
    assert.equal(store.findDrawer(id).room, 'r2')
    const issues = store.lint()
    assert.ok(!issues.some((i) => i.code === 'duplicate-drawer'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B7.6: auto-extracted sources ignore generic p-* words', async () => {
  const dir = tmpDir('autosrc')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    const drawerId = 'd-20261218-src00001-t1'
    store.writeInboxDrawer({
      id: drawerId,
      data: { type: 'drawer', id: drawerId, created: new Date().toISOString() },
      body: '来源',
    })
    store.setPlace({ wing: 'w', title: '翼' })
    store.setPlace({ wing: 'w', room: 'r', title: '室' })
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const res = await engine.writePageOp(store, {
      address: 'w/r/page',
      markdown: `# 页\n\n这里提到 p-value、p-limit，以及真实来源 ${drawerId}。\n`,
    })
    assert.deepEqual(res.sources, [drawerId])
    const page = store.readPage('w', 'r', 'page')
    assert.ok(page)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B8: config clamps to limits and the API returns 400 for out-of-range values', async () => {
  const dir = tmpDir('config')
  try {
    const raw = rawConfig(dir)
    const cfg = snapshotConfig({ ...raw, recallBudgetChars: 100, compileMaxRounds: 0, recallMinScore: 999 })
    assert.equal(cfg.recallBudgetChars, 200)
    assert.equal(cfg.compileMaxRounds, 1)
    assert.equal(cfg.recallMinScore, 100)

    const edits = []
    const editor = {
      async edit(entry, change) {
        const next = change({ ...raw })
        edits.push(next)
        Object.assign(raw, next)
      },
    }
    const engine = new Engine(
      {
        get(name) {
          if (name === 'configEditor') return editor
          return undefined
        },
        fiber: { entry: {} },
      },
      raw,
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { compileMaxRounds: 0 } }),
      (err) => err.status === 400 && /1~100/.test(err.message),
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { recallBudgetChars: 1000000 } }),
      (err) => err.status === 400,
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { workspaceDirName: 'not-hidden' } }),
      (err) => err.status === 400,
    )
    const ok = await handleApi(engine, 'updateConfig', { patch: { recallBudgetChars: 2000, captureMaxToolArgsChars: 500 } })
    assert.equal(ok.config.recallBudgetChars, 2000)
    assert.equal(ok.config.captureMaxToolArgsChars, 500)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('B8.6: a >1MB request body gets a real 400 response instead of a reset connection', async () => {
  const dir = tmpDir('body')
  const raw = rawConfig(dir)
  const engine = new Engine(
    {
      get(name) {
        if (name === 'llm') return undefined
        return undefined
      },
      fiber: {},
    },
    raw,
  )
  let route = null
  const wctx = {
    webServer: {
      protocol: 'http:',
      host: '127.0.0.1',
      register(spec) {
        route = spec
        return () => {}
      },
    },
    effect(fn) {
      return fn()
    },
  }
  registerApi(
    {
      inject(deps, cb) {
        cb(wctx)
      },
    },
    engine,
  )
  assert.ok(route)
  const server = http.createServer((req, res) => {
    route.handler(req, res).catch((err) => {
      res.writeHead(500)
      res.end(String(err))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const base = `http://127.0.0.1:${port}/llm-wiki/api`
  try {
    const big = JSON.stringify({ content: 'x'.repeat(1_100_000) })
    const res = await fetch(`${base}/overview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: big,
    })
    assert.equal(res.status, 400)
    const data = await res.json()
    assert.equal(data.ok, false)
    assert.match(data.error.message, /too large/)

    const small = await fetch(`${base}/overview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    assert.equal(small.status, 200)
    assert.equal((await small.json()).ok, true)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R6-1: dispose during a tool batch stops remaining writes and state recreation', async () => {
  const dir = tmpDir('dispose-tools')
  const root = path.join(dir, 'palace')
  const engine = new Engine(fakeCtx(), rawConfig(dir, { userRoot: root }))
  const store = engine.userStore({ init: true })
  const id = 'd-20261224-zz000001-t1'
  store.writeInboxDrawer({ id, data: { type: 'drawer', id, created: new Date().toISOString() }, body: 'x' })
  engine.resolveModel = async () => ({ provider: 'p', model: 'm' })
  const calls = [
    { name: 'log', args: { message: 'first' } },
    { name: 'set_place', args: { address: 'misc', title: '杂项' } },
    { name: 'set_place', args: { address: 'misc/chatter', title: '流水' } },
    { name: 'file_drawer', args: { drawer: id, wing: 'misc', room: 'chatter' } },
    { name: 'write_page', args: { address: 'misc/chatter/notes', markdown: '# notes' } },
    { name: 'done', args: { summary: 'ok' } },
  ]
  engine.ctx.get = (name) =>
    name === 'llm'
      ? {
          stream: async function* () {
            for (let i = 0; i < calls.length; i++) {
              const c = calls[i]
              const args = JSON.stringify(c.args)
              yield { type: 'block-start', index: i, blockType: 'tool-call' }
              yield { type: 'tool-call-delta', index: i, id: `c${i}`, name: c.name, argumentsDelta: args }
              yield { type: 'block-end', index: i, block: { type: 'tool-call', id: `c${i}`, name: c.name, arguments: args } }
            }
            yield { type: 'finish', reason: { kind: 'tool-calls' } }
          },
        }
      : undefined
  const compiler = createCompiler(engine)
  engine.compiler = compiler
  const origAppend = store.appendLog.bind(store)
  store.appendLog = (msg) => {
    if (msg.includes('馆员：first')) compiler.dispose()
    return origAppend(msg)
  }
  try {
    compiler.trigger(store, { force: true })
    await new Promise((resolve) => setTimeout(resolve, 300))
    assert.equal(fs.existsSync(path.join(root, 'wings', 'misc')), false)
    assert.equal(fs.existsSync(path.join(root, 'wings', 'misc/rooms/chatter/pages/notes.md')), false)
    assert.equal(store.findDrawer(id)?.where, 'inbox')
    assert.equal(compiler.statusFor(store.root).progress.length, 0)
    assert.equal(engine.locks.size, 0)
  } finally {
    compiler.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R6-2: userRoot colliding with workRoot neither merges stores nor deadlocks promote', async () => {
  const dir = tmpDir('same-root')
  const workdir = path.join(dir, 'proj')
  fs.mkdirSync(workdir, { recursive: true })
  const engine = new Engine(
    fakeCtx(),
    rawConfig(dir, { userRoot: path.join(workdir, '.dsh-llm-wiki') }),
  )
  const work = engine.workStore(workdir, { init: true })
  const user = engine.userStore({ init: true })
  try {
    assert.equal(work.kind, 'work')
    assert.equal(user.kind, 'user')
    assert.notEqual(work, user)
    assert.equal(path.resolve(work.root), fs.realpathSync(workdir) + path.sep + '.dsh-llm-wiki')
    assert.equal(path.resolve(user.root), fs.realpathSync(workdir) + path.sep + '.dsh-llm-wiki')
    const id = 'd-20261224-zz000002-t1'
    work.writeInboxDrawer({ id, data: { type: 'drawer', id, created: new Date().toISOString() }, body: 'x' })
    await assert.rejects(
      () => engine.promoteOp(work, { drawer: id }),
      (err) => err.status === 400 && /目录相同/.test(err.message),
    )
    // Reentrant same-root withLock must fail fast instead of hanging forever.
    await assert.rejects(
      () => engine.withLock(work.root, () => engine.withLock(work.root, () => 'nested')),
      /重入加锁/,
    )
    assert.equal(engine.locks.size, 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R7-H1: schedule inside withLock does not leak ALS lock context into compile timer', async () => {
  const dir = tmpDir('als-lock')
  const workdir = path.join(dir, 'proj')
  fs.mkdirSync(workdir, { recursive: true })
  const engine = new Engine(
    fakeCtx(),
    rawConfig(dir, { compileEnabled: true, compileDebounceMs: 5, compileMinPendingChars: 1 }),
  )
  const store = engine.workStore(workdir, { init: true })
  engine.resolveModel = async () => ({ provider: 'p', model: 'm' })
  let phase = 0
  engine.ctx.get = (name) =>
    name === 'llm'
      ? {
          stream: async function* () {
            const seq =
              phase === 0
                ? [
                    { name: 'set_place', args: { address: 'misc', title: '杂项' } },
                    { name: 'set_place', args: { address: 'misc/chatter', title: '流水' } },
                    { name: 'file_drawer', args: { drawer: 'd-20261225-zz000010-t1', wing: 'misc', room: 'chatter' } },
                    { name: 'done', args: { summary: 'done' } },
                  ]
                : [
                    ...store.listInboxIds().map((did) => ({ name: 'file_drawer', args: { drawer: did, wing: 'misc', room: 'chatter' } })),
                    { name: 'done', args: { summary: 'done' } },
                  ]
            phase += 1
            for (let i = 0; i < seq.length; i++) {
              const c = seq[i]
              const args = JSON.stringify(c.args)
              yield { type: 'block-start', index: i, blockType: 'tool-call' }
              yield { type: 'tool-call-delta', index: i, id: `c${i}`, name: c.name, argumentsDelta: args }
              yield { type: 'block-end', index: i, block: { type: 'tool-call', id: `c${i}`, name: c.name, arguments: args } }
            }
            yield { type: 'finish', reason: { kind: 'tool-calls' } }
          },
        }
      : undefined
  const compiler = createCompiler(engine)
  engine.compiler = compiler
  const id = 'd-20261225-zz000010-t1'
  try {
    await engine.withLock(store.root, () => {
      store.writeInboxDrawer({ id, data: { type: 'drawer', id, created: new Date().toISOString() }, body: 'x' })
      compiler.schedule(store, { reason: 'turn', delayMs: 5 })
    })
    await waitFor(() => store.findDrawer(id)?.where === 'room', 4000)
    assert.equal(store.findDrawer(id).wing, 'misc')
    assert.equal(store._roomPages('misc', 'chatter').length, 0)
    const st = compiler.statusFor(store.root)
    assert.ok(!st.progress.some((p) => p.text.includes('重入加锁')), 'no reentrant lock errors')

    // saveManualNote also schedules inside withLock — verify it compiles cleanly too.
    await engine.saveManualNote({ session: { id: 'sess-als', header: { cwd: workdir } }, content: '偏好测试内容足够长' })
    await waitFor(() => store.listInboxIds().length === 0, 4000)
    assert.equal(compiler.statusFor(store.root).failures, 0)
  } finally {
    compiler.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R7-M1/L: readTarget checks palace prefix, kickoff budget, sticky forceNext', async () => {
  const dir = tmpDir('r7-core')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const user = engine.userStore({ init: true })
    user.setPlace({ wing: 'w', room: 'r', title: '室' })
    user.writePage({ wing: 'w', room: 'r', page: 'p', title: '用户页', markdown: '# 用户页\n内容', sources: [] })
    assert.throws(() => engine.openText(user, 'work:w/r/p'), /当前宫是 user/)
    assert.throws(() => engine.readTarget(user, 'user:w/r/d-20261218-abcdef12-t1'))
    assert.match(engine.openText(user, 'user:w/r/p'), /用户页/)
    assert.equal(engine.openText(user, 'user:w/r/p', { limit: 5 }).split('\n\n')[1].length <= 5, true)

    // kickoffText respects compileMaxInputChars including meta lines and block headers
    const store = new PalaceStore({ root: path.join(dir, 'k'), kind: 'user', id: 'user' })
    store.init()
    for (let i = 0; i < 8; i++) {
      store.writeInboxDrawer({
        id: `d-20261225-kick00${i}-t1`,
        data: { type: 'drawer', id: `d-20261225-kick00${i}-t1`, created: new Date().toISOString(), suggested_room: 'engineering/dsh-plugins' },
        body: '长'.repeat(2920),
      })
    }
    const entries = store.listInboxEntries()
    let kickoffLen = 0
    const e2 = new Engine(fakeCtx(), rawConfig(dir, { compileMaxInputChars: 24000, compileMaxBatch: 8 }))
    e2.resolveModel = async () => ({ provider: 'p', model: 'm' })
    e2.ctx.get = (name) =>
      name === 'llm'
        ? {
            stream: async function* (opts) {
              kickoffLen = opts.messages[0].content.map((b) => b.text || '').join('').length
              yield { type: 'finish', reason: { kind: 'stop' } }
            },
          }
        : undefined
    const c2 = createCompiler(e2)
    c2.trigger(store, { force: true })
    await waitFor(() => kickoffLen > 0, 3000)
    c2.dispose()
    assert.ok(kickoffLen <= 24000, `kickoff length ${kickoffLen} should fit within compileMaxInputChars`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R7-API: canonicalAuthority default port, savePage strict types, prototype keys, tools palace', async () => {
  const dir = tmpDir('r7-api')
  try {
    const raw = rawConfig(dir)
    const engine = new Engine(fakeCtx(), raw)
    const user = engine.userStore({ init: true })
    user.setPlace({ wing: 'w', room: 'r' })
    user.writePage({ wing: 'w', room: 'r', page: 'p', title: '页', markdown: '# 页\n正文', sources: [] })

    await assert.rejects(() => handleApi(engine, 'savePage', { palace: 'user', address: 'w/r/p', content: {} }), /字符串/)
    await assert.rejects(
      () => handleApi(engine, 'savePage', { palace: 'user', address: 'w/r/p', content: '# 页', expectedHash: '' }),
      /expectedHash/,
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: JSON.parse('{"__proto__":1}') }),
      /不允许修改/,
    )

    let route = null
    const wctx = {
      webServer: {
        protocol: 'http:',
        host: '127.0.0.1',
        register(spec) {
          route = spec
          return () => {}
        },
      },
      connection: { trustedHosts: ['app.example:80'] },
      effect(fn) {
        return fn()
      },
    }
    registerApi({ inject(deps, cb) { cb(wctx) } }, engine)
    const callRoute = async (url, headers) => {
      const req = { method: 'POST', url, headers }
      req[Symbol.asyncIterator] = async function* () {}
      let status = 0
      const res = { writeHead(c) { status = c }, end() {} }
      await route.handler(req, res)
      return status
    }
    assert.equal(await callRoute('/llm-wiki/api/overview', { host: 'app.example:13080' }), 403)
    assert.equal(await callRoute('/llm-wiki/api/overview', { host: 'app.example:80' }), 200)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R8: drawer search/inbox canonical addresses roundtrip and kickoff tiny budget stays capped', async () => {
  const dir = tmpDir('r8')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const user = engine.userStore({ init: true })
    const id = 'd-20261225-rev0001-t1'
    user.writeInboxDrawer({ id, data: { type: 'drawer', id, created: new Date().toISOString() }, body: '抽屉正文' })

    const viaId = engine.readTarget(user, id)
    assert.equal(parseAddress(`user:${id}`).drawerId, id)
    assert.equal(parseAddress(`user:inbox/drawers/${id}`).drawerId, id)
    assert.equal(engine.readTarget(user, viaId.address).drawerId, id)
    assert.equal(engine.readTarget(user, `user:${id}`).drawerId, id)

    // search hits address for drawers must open with palace_open/openText
    user.setPlace({ wing: 'misc', room: 'notes', title: '笔记', summary: '笔记', keywords: ['抽屉正文'] })
    user.moveDrawerToRoom(id, 'misc', 'notes')
    const { hits, tokens } = engine.searchStores([user], '抽屉正文', { limit: 6 })
    const formatted = engine.formatSearchHits(hits, '抽屉正文')
    assert.match(formatted, /\[drawer\]/)
    const line = formatted.split('\n').find((l) => l.includes('[drawer]'))
    const addrMatch = /— ([^（\s]+)/.exec(line)
    assert.ok(addrMatch)
    const addr = addrMatch[1]
    assert.equal(engine.openText(user, addr, { limit: 200 }).includes('抽屉正文'), true)

    // Tiny compileMaxInputChars = 1000 must not be exceeded
    for (let i = 0; i < 8; i++) {
      user.writeInboxDrawer({
        id: `d-20261225-tiny00${i}-t1`,
        data: { type: 'drawer', id: `d-20261225-tiny00${i}-t1`, created: new Date().toISOString(), suggested_room: 'engineering/dsh-plugins' },
        body: '长'.repeat(3000),
      })
    }
    let kickoffLen = -1
    const e2 = new Engine(fakeCtx(), rawConfig(dir, { userRoot: path.join(dir, 'u2'), compileMaxInputChars: 1000, compileMaxBatch: 8 }))
    const st2 = e2.userStore({ init: true })
    for (const e of user.listInboxEntries()) st2.writeInboxDrawer({ id: e.id, data: e.data, body: e.body })
    e2.resolveModel = async () => ({ provider: 'p', model: 'm' })
    e2.ctx.get = (name) =>
      name === 'llm'
        ? {
            stream: async function* (opts) {
              kickoffLen = opts.messages[0].content.map((b) => b.text || '').join('').length
              yield { type: 'finish', reason: { kind: 'stop' } }
            },
          }
        : undefined
    const c2 = createCompiler(e2)
    c2.trigger(st2, { force: true })
    await waitFor(() => kickoffLen >= 0, 3000)
    c2.dispose()
    assert.ok(kickoffLen > 0 && kickoffLen <= 1000, `kickoff length ${kickoffLen} must be within 1000`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R8: capture cross-session 8-char prefix collision does not drop the later turn', async () => {
  const dir = tmpDir('r8-collide')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(fakeCtx(), rawConfig(dir, { compileEnabled: false }))
    engine.compiler = { schedule() {} }
    const capture = createCapture(engine)
    const makeSession = (sid) => ({ id: sid, header: { cwd: workdir } })
    const s1 = makeSession('abcd1234-1111-4000-8000-000000000001')
    const s2 = makeSession('abcd1234-2222-4000-8000-000000000002')
    for (const [s, text] of [[s1, '甲会话内容'], [s2, '乙会话内容']]) {
      capture.handle(s, { type: 'turn/start', seq: 1, data: { turn: 3 } })
      capture.handle(s, { type: 'user/message', seq: 2, data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
      capture.handle(s, { type: 'turn/end', seq: 3, data: { turn: 3, reason: { kind: 'completed' } } })
    }
    await new Promise((r) => setTimeout(r, 120))
    const store = engine.workStore(workdir)
    const inbox = store.listInboxEntries()
    assert.equal(inbox.length, 2)
    assert.ok(inbox.every((e) => e.id.length <= 128))
    assert.notEqual(inbox[0].id, inbox[1].id)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
