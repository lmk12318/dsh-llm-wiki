import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine, validateUserRoot } from '../src/engine.js'
import { parseAddress } from '../src/address.js'
import { createCompiler } from '../src/compile.js'
import { createCapture } from '../src/capture.js'
import { truncate, serializeMarkdown } from '../src/util.js'
import { PalaceStore } from '../src/store.js'
import { handleApi } from '../src/api.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-r9-${name}-`))
}

function rawConfig(dir, extra = {}) {
  return {
    enabled: true,
    userRoot: path.join(dir, 'palace'),
    workspaceDirName: '.dsh-llm-wiki',
    captureEnabled: true,
    captureMaxToolResultChars: 8000,
    captureMaxToolArgsChars: 8000,
    compileEnabled: true,
    compileDebounceMs: 5,
    compileMaxWaitMs: 1000,
    compileMinPendingChars: 5,
    compileModel: '',
    compileProvider: '',
    compileMaxRounds: 5,
    compileMaxBatch: 4,
    compileMaxInputChars: 20000,
    compileTimeoutMs: 3000,
    idleCompileEnabled: true,
    idleCompileDelayMs: 600000,
    idleCompileIntervalMs: 300000,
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

function toolCallChunks(calls) {
  const chunks = []
  calls.forEach((call, i) => {
    const id = call.id || `call-${i}`
    const args = JSON.stringify(call.args ?? {})
    chunks.push({ type: 'block-start', index: i, blockType: 'tool-call' })
    chunks.push({ type: 'tool-call-delta', index: i, id, name: call.name, argumentsDelta: args })
    chunks.push({ type: 'block-end', index: i, block: { type: 'tool-call', id, name: call.name, arguments: args } })
  })
  chunks.push({ type: 'finish', reason: { kind: 'tool-calls' } })
  return chunks
}

function fakeLlmFrom(handler, seen = []) {
  return {
    stream(options) {
      seen.push(options)
      const chunks = handler(options, seen.length)
      return (async function* () {
        for (const c of chunks || []) yield c
      })()
    },
  }
}

async function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await new Promise((r) => setTimeout(r, 15))
  }
  throw new Error('waitFor timeout')
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('R9-H3: negative drawer-index miss rescans for externally added drawers and sibling stores', () => {
  const dir = tmpDir('h3')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    store.setPlace({ wing: 'w', room: 'r' })
    const id1 = 'd-20261225-ext00001-t1'
    assert.equal(store.findDrawer(id1), null) // builds index and misses

    fs.writeFileSync(
      path.join(root, 'inbox', 'drawers', `${id1}.md`),
      serializeMarkdown({ type: 'drawer', id: id1, created: new Date().toISOString() }, '外部抽屉正文'),
    )
    assert.equal(store.findDrawer(id1)?.where, 'inbox')
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    assert.match(engine.openText(store, id1, { limit: 6000 }), /外部抽屉正文/)

    // A sibling PalaceStore on the same root must recover when the first one moves the file.
    const sibling = new PalaceStore({ root, kind: 'work', id: 'work:x' })
    assert.equal(sibling.findDrawer(id1)?.where, 'inbox')
    assert.equal(store.moveDrawerToRoom(id1, 'w', 'r').moved, true)
    assert.equal(sibling.findDrawer(id1)?.where, 'room')

    // Another external drawer still works after index rebuilds.
    const id2 = 'd-20261225-ext00002-t1'
    fs.writeFileSync(
      path.join(root, 'inbox', 'drawers', `${id2}.md`),
      serializeMarkdown({ type: 'drawer', id: id2, created: new Date().toISOString() }, '第二外部正文'),
    )
    assert.match(engine.openText(store, id2, { limit: 6000 }), /第二外部正文/)
    assert.equal(store.moveDrawerToRoom(id2, 'w', 'r').moved, true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-M1: door-list and filesystem paths resolve, without stealing real room addresses', () => {
  const dir = tmpDir('m1')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    store.setPlace({ wing: 'w', room: 'r', title: '室 R' })
    store.setPlace({ wing: 'pages', room: 'foo', title: '特殊翼 pages 下的室 foo' })
    const id = 'd-20261225-path0001-t1'
    store.writeInboxDrawer({ id, data: { id, created: new Date().toISOString() }, body: '抽屉内容' })
    store.moveDrawerToRoom(id, 'w', 'r')
    store.writePage({ wing: 'w', room: 'r', page: 'foo', markdown: '# Foo\n页正文', sources: [id] })
    store.putCorridor({ slug: 'c1', title: '廊一', rooms: ['w/r', 'pages/foo'] })

    const engine = new Engine(fakeCtx(), rawConfig(dir))
    assert.equal(engine.readTarget(store, 'pages/foo.md').address, 'user:w/r/foo')
    assert.equal(engine.readTarget(store, 'w/r/foo.md').address, 'user:w/r/foo')
    assert.equal(engine.readTarget(store, 'w/r/pages/foo.md').address, 'user:w/r/foo')
    assert.equal(engine.readTarget(store, 'wings/w/rooms/r/pages/foo.md').address, 'user:w/r/foo')
    assert.equal(engine.readTarget(store, 'wings/w/rooms/r/_room.md').kind, 'room')
    assert.equal(engine.readTarget(store, 'wings/w/_wing.md').kind, 'wing')
    assert.equal(engine.readTarget(store, 'inbox/_room.md').kind, 'inbox')
    assert.equal(engine.readTarget(store, 'corridors/c1.md').kind, 'corridor')
    assert.equal(engine.readTarget(store, 'palace.md').kind, 'map')
    assert.equal(engine.readTarget(store, `w/r/drawers/${id}.md`).kind, 'drawer')
    assert.equal(engine.readTarget(store, `wings/w/rooms/r/drawers/${id}.md`).kind, 'drawer')
    assert.equal(engine.readTarget(store, `inbox/drawers/${id}.md`).kind, 'drawer')
    assert.equal(engine.readTarget(store, `drawers/${id}.md`).kind, 'drawer')

    // A bare `pages/foo` is a real room address (wing "pages", room "foo"), not a page path.
    assert.equal(engine.readTarget(store, 'pages/foo').kind, 'room')

    assert.deepEqual(parseAddress('user:w/r/foo.md').segments, ['w', 'r', 'foo'])
    assert.deepEqual(parseAddress('user:w/r/pages/foo.md').segments, ['w', 'r', 'foo'])
    assert.throws(() => parseAddress('wings/w/rooms/r/pages/foo/extra'), /地址层级过深|地址路径非法/)

    // Duplicate page slug makes the bare door-list path ambiguous.
    store.setPlace({ wing: 'w', room: 'r2', title: '室 R2' })
    store.writePage({ wing: 'w', room: 'r2', page: 'foo', markdown: '# Foo 2\n', sources: [id] })
    assert.throws(() => engine.readTarget(store, 'pages/foo.md'), /多个室/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-M2: savePageRaw rejects malformed/missing frontmatter with 400 and never wipes sources', async () => {
  const dir = tmpDir('m2')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    store.setPlace({ wing: 'w', room: 'r' })
    const id = 'd-20261225-save0001-t1'
    store.writeInboxDrawer({ id, data: { id, created: new Date().toISOString() }, body: '来源正文' })
    store.moveDrawerToRoom(id, 'w', 'r')
    store.writePage({ wing: 'w', room: 'r', page: 'foo', title: 'Foo', markdown: '# Foo\n正文', sources: [id] })
    const before = store.readPage('w', 'r', 'foo')

    assert.throws(
      () => store.savePageRaw({ wing: 'w', room: 'r', page: 'foo', content: '---\ntype: page\nkeywords: [unclosed\n---\n# x\n' }),
      (err) => err.status === 400,
    )
    assert.throws(
      () => store.savePageRaw({ wing: 'w', room: 'r', page: 'foo', content: `---\ntype: page\nsources: ["${id}"]\n\n# 缺闭合\n正文\n` }),
      (err) => err.status === 400 && /未闭合/.test(err.message),
    )
    assert.throws(
      () => store.savePageRaw({ wing: 'w', room: 'r', page: 'foo', content: '# 没有 frontmatter\n正文\n' }),
      (err) => err.status === 400,
    )
    assert.throws(
      () => store.savePageRaw({ wing: 'w', room: 'r', page: 'foo', content: '---\ntype: room\ntitle: x\n---\n# x\n' }),
      (err) => err.status === 400,
    )
    const afterRejected = store.readPage('w', 'r', 'foo')
    assert.equal(afterRejected.raw, before.raw, 'rejected saves must leave the page untouched')
    assert.deepEqual(afterRejected.data.sources, [id])

    // A valid closed frontmatter that intentionally omits sources still clears them.
    store.savePageRaw({
      wing: 'w',
      room: 'r',
      page: 'foo',
      content: '---\ntype: page\ntitle: Foo\n---\n\n# Foo\n新正文\n',
    })
    const cleared = store.readPage('w', 'r', 'foo')
    assert.deepEqual(cleared.data.sources, [])
    assert.match(cleared.raw, /新正文/)

    // The HTTP layer surfaces the same validation as 400, not 500.
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    engine.userStore({ init: true })
    await assert.rejects(
      () => handleApi(engine, 'savePage', { palace: 'user', address: 'w/r/foo', content: '---\ntype: page\nkeywords: [unclosed\n---\n# x\n' }),
      (err) => err.status === 400,
    )
    await assert.rejects(
      () => handleApi(engine, 'savePage', { palace: 'user', address: 'w/r/foo', content: '# no fm\n' }),
      (err) => err.status === 400,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-M3: userRoot validation rejects relative/root/home paths and accepts a dedicated directory', async () => {
  const dir = tmpDir('m3')
  try {
    assert.equal(validateUserRoot(''), null)
    assert.equal(validateUserRoot('   '), null)
    assert.match(validateUserRoot('relative/path'), /绝对路径/)
    assert.match(validateUserRoot('/'), /根目录/)
    assert.match(validateUserRoot(os.homedir()), /家目录/)
    assert.match(validateUserRoot('~'), /家目录/)
    assert.equal(validateUserRoot(path.join(dir, 'palace')), null)
    assert.equal(validateUserRoot('~/.dsh/llm-wiki'), null)

    const bad = new Engine(fakeCtx(), rawConfig(dir, { userRoot: 'relative/path' }))
    assert.throws(() => bad.userRoot(), /绝对路径/)

    const raw = rawConfig(dir)
    const editor = {
      async edit(_entry, change) {
        Object.assign(raw, change({ ...raw }))
      },
    }
    const ctx = {
      get(name) {
        return name === 'configEditor' ? editor : undefined
      },
      fiber: { entry: {} },
    }
    const engine = new Engine(ctx, raw)
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { userRoot: 'relative/path' } }),
      (err) => err.status === 400,
    )
    await assert.rejects(
      () => handleApi(engine, 'updateConfig', { patch: { userRoot: '/' } }),
      (err) => err.status === 400,
    )
    const good = path.join(dir, 'user-palace')
    const updated = await handleApi(engine, 'updateConfig', { patch: { userRoot: good } })
    assert.equal(updated.config.userRoot, good)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-M4: capture marks a turn seen only after durable write, so a failed flush can retry', async () => {
  const dir = tmpDir('m4')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(fakeCtx(), rawConfig(dir, { compileEnabled: false }))
    engine.compiler = { schedule() {} }
    const store = engine.workStore(workdir, { init: true })
    const capture = createCapture(engine)
    const session = { id: 'abcd1234-0000-4000-8000-000000000001', header: { cwd: workdir } }

    const originalWrite = store.writeInboxDrawer.bind(store)
    let failOnce = true
    store.writeInboxDrawer = (...args) => {
      if (failOnce) {
        failOnce = false
        throw new Error('simulated disk failure')
      }
      return originalWrite(...args)
    }
    const emitTurn = () => {
      capture.handle(session, { type: 'turn/start', seq: 1, data: { turn: 1 } })
      capture.handle(session, {
        type: 'user/message',
        seq: 2,
        data: { source: { kind: 'user' }, content: [{ type: 'text', text: '记住失败重试' }] },
      })
      capture.handle(session, { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'completed' } } })
    }

    emitTurn()
    await sleep(100)
    assert.equal(store.listInboxIds().length, 0, 'first write failed and must not create a drawer')

    emitTurn()
    await waitFor(() => store.listInboxIds().length === 1)
    assert.match(store.listInboxEntries()[0].body, /记住失败重试/)

    // A third duplicate turn/end after success must still be deduped.
    emitTurn()
    await sleep(100)
    assert.equal(store.listInboxIds().length, 1)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-H1a: compile batches are packed by character budget so one huge drawer cannot starve others', async () => {
  const dir = tmpDir('h1a')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const bigId = 'd-20261225-aaa00001-t1'
    const smallId = 'd-20261225-zzz00001-t1'
    const seen = []
    const llm = fakeLlmFrom((opts) => {
      const kickoff = opts.messages[0].content.map((b) => b.text || '').join('')
      const ids = [...new Set([...kickoff.matchAll(/d-20261225-[a-z0-9]+-t1/g)].map((m) => m[0]))]
      return toolCallChunks([
        ...ids.map((id) => ({ name: 'file_drawer', args: { drawer: id, wing: 'misc', room: 'chatter' } })),
        { name: 'done', args: { summary: 'ok' } },
      ])
    }, seen)
    const engine = new Engine(fakeCtx({ llm }), rawConfig(dir, { compileMaxBatch: 4, compileMaxInputChars: 20000 }))
    const store = engine.workStore(workdir, { init: true })
    engine.noteModel(store.root, { provider: 'fake', model: 'fake-model' })
    store.setPlace({ wing: 'misc', room: 'chatter', title: '流水' })
    store.writeInboxDrawer({ id: bigId, data: { id: bigId, created: new Date().toISOString() }, body: '大'.repeat(30000) })
    store.writeInboxDrawer({ id: smallId, data: { id: smallId, created: new Date().toISOString() }, body: '小'.repeat(100) })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    try {
      compiler.trigger(store, { force: true })
      await waitFor(() => store.listInboxIds().length === 0, 6000)
      await waitFor(() => compiler.statusFor(store.root).state === 'idle', 4000)
      assert.ok(seen.length >= 2)
      const firstKickoff = seen[0].messages[0].content.map((b) => b.text || '').join('')
      assert.match(firstKickoff, new RegExp(bigId))
      assert.doesNotMatch(firstKickoff, new RegExp(smallId), 'the small drawer must not join the oversized first batch')
      assert.equal(compiler.statusFor(store.root).lastResult, 'done')
    } finally {
      compiler.dispose()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-H1b: wrap-up round disables exploration tools and lets the model finish archiving', async () => {
  const dir = tmpDir('h1b')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const id = 'd-20261225-wrap0001-t1'
    const seen = []
    const llm = fakeLlmFrom((opts) => {
      const names = (opts.tools || []).map((t) => t.name)
      if (names.includes('walk')) {
        return toolCallChunks([{ name: 'walk', args: {} }])
      }
      return toolCallChunks([
        { name: 'file_drawer', args: { drawer: id, wing: 'misc', room: 'chatter' } },
        { name: 'done', args: { summary: '收尾归档' } },
      ])
    }, seen)
    const engine = new Engine(fakeCtx({ llm }), rawConfig(dir, { compileMaxRounds: 2, compileMaxBatch: 4 }))
    const store = engine.workStore(workdir, { init: true })
    engine.noteModel(store.root, { provider: 'fake', model: 'fake-model' })
    store.setPlace({ wing: 'misc', room: 'chatter', title: '流水' })
    store.writeInboxDrawer({ id, data: { id, created: new Date().toISOString() }, body: '待归档内容' })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    try {
      compiler.trigger(store, { force: true })
      await waitFor(() => store.listInboxIds().length === 0, 6000)
      await waitFor(() => compiler.statusFor(store.root).state === 'idle', 4000)
      assert.equal(seen.length, 3, 'two exploration rounds + one wrap-up round')
      const wrapTools = (seen[2].tools || []).map((t) => t.name)
      assert.ok(wrapTools.includes('file_drawer'))
      assert.ok(wrapTools.includes('done'))
      assert.ok(!wrapTools.includes('walk'))
      assert.ok(!wrapTools.includes('open'))
      assert.ok(!wrapTools.includes('search'))
      const wrapPrompt = seen[2].messages.find(
        (m) => m.role === 'user' && m.content.map((b) => b.text || '').join('').includes('轮数将尽'),
      )
      assert.ok(wrapPrompt, 'wrap-up round must append the wrap-up instruction as a user message')
      assert.equal(compiler.statusFor(store.root).lastResult, 'done')
      assert.equal(compiler.statusFor(store.root).failures, 0)
    } finally {
      compiler.dispose()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-H2: compiler open result is not silently re-truncated below its advertised range', async () => {
  const dir = tmpDir('h2')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const id = 'd-20261225-open0001-t1'
    let toolResultText = ''
    let round = 0
    const llm = fakeLlmFrom((opts) => {
      round += 1
      if (round === 1) return toolCallChunks([{ name: 'open', args: { address: id, limit: 20000 } }])
      const toolMsg = [...opts.messages].reverse().find((m) => m.role === 'tool')
      toolResultText = (toolMsg?.content || []).map((b) => b.text || '').join('')
      return toolCallChunks([
        { name: 'file_drawer', args: { drawer: id, wing: 'misc', room: 'chatter' } },
        { name: 'done', args: { summary: 'ok' } },
      ])
    })
    const engine = new Engine(fakeCtx({ llm }), rawConfig(dir, { compileMaxRounds: 3 }))
    const store = engine.workStore(workdir, { init: true })
    engine.noteModel(store.root, { provider: 'fake', model: 'fake-model' })
    store.setPlace({ wing: 'misc', room: 'chatter', title: '流水' })
    store.writeInboxDrawer({ id, data: { id, created: new Date().toISOString() }, body: '甲'.repeat(50000) })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    try {
      compiler.trigger(store, { force: true })
      await waitFor(() => store.listInboxIds().length === 0, 6000)
      await waitFor(() => compiler.statusFor(store.root).state === 'idle', 4000)
      assert.match(toolResultText, /本次显示 0-20000/)
      assert.ok(toolResultText.length <= 24000, `tool result ${toolResultText.length} must stay under the tool-result cap`)
      assert.ok(!toolResultText.includes('已截断'), 'open result must not be silently truncated')
      const body = toolResultText.split('\n\n').slice(1).join('\n\n')
      assert.equal(body.length, 20000, 'body delivered to the model must match the advertised 0-20000 range')
    } finally {
      compiler.dispose()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('R9-L1: truncate always respects maxChars including tiny budgets', () => {
  assert.equal(truncate('abcdef', 0), '')
  assert.equal(truncate('abcdef', 3).length, 3)
  assert.equal(truncate('abcdef', 4, '…').length, 4)
  assert.equal(truncate('abcdef', 10), 'abcdef')
})

test('R9-L2: lint reports door metadata double-links and invalid corridor rooms; structure stays usable', () => {
  const dir = tmpDir('l2')
  try {
    const root = path.join(dir, 'palace')
    const store = new PalaceStore({ root, kind: 'user', id: 'user' })
    store.init()
    store.setPlace({ wing: 'w', room: 'r', title: '室一' })
    store.setPlace({ wing: 'w', room: 'r2', title: '室二' })
    const id = 'd-20261225-lint0001-t1'
    store.writeInboxDrawer({ id, data: { id, created: new Date().toISOString() }, body: '内容' })
    store.moveDrawerToRoom(id, 'w', 'r')
    store.writePage({ wing: 'w', room: 'r', page: 'p', markdown: '# P\n正文', sources: [id] })
    store.putCorridor({ slug: 'c1', title: '廊一', rooms: ['w/r', 'w/r2'] })

    const wingDoor = path.join(root, 'wings', 'w', '_wing.md')
    const roomDoor = path.join(root, 'wings', 'w', 'rooms', 'r', '_room.md')
    const corridorFile = path.join(root, 'corridors', 'c1.md')
    fs.writeFileSync(wingDoor, serializeMarkdown({ type: 'wing', title: '坏[[翼]]', summary: 'x', keywords: [] }, ''))
    fs.writeFileSync(roomDoor, serializeMarkdown({ type: 'room', title: '室一', summary: '含[[双链]]', keywords: [], cues: [] }, ''))
    fs.writeFileSync(
      corridorFile,
      serializeMarkdown(
        { type: 'corridor', title: '廊一', summary: '', updated: new Date().toISOString(), rooms: ['w/r', 'w/r2', 'bad room'] },
        '# 廊一\n',
      ),
    )
    for (const f of [wingDoor, roomDoor, corridorFile]) store._forgetFile(f)

    // Structure / search docs must not throw on door metadata containing double-link markers.
    const structure = store.structure()
    assert.equal(structure.wings.length, 1)
    assert.equal(structure.wings[0].rooms.length, 2)
    assert.equal(store.collectDocs({ includeDrawers: false }).some((d) => d.type === 'page'), true)

    const issues = store.lint()
    assert.equal(issues.filter((i) => i.code === 'door-double-link').length, 2)
    assert.ok(issues.some((i) => i.code === 'corridor-room-invalid'))
    assert.ok(issues.some((i) => i.code === 'corridor-room-invalid' && /bad room/.test(i.message)))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
