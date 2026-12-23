import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine } from '../src/engine.js'
import { handleApi, registerApi } from '../src/api.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-api-${name}-`))
}

function configFor(dir) {
  return {
    enabled: true,
    userRoot: path.join(dir, 'palace'),
    workspaceDirName: '.dsh-llm-wiki',
    captureEnabled: true,
    captureMaxToolResultChars: 8000,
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
    recallEnabled: true,
    recallBudgetChars: 2000,
    recallMaxRooms: 3,
    pageHistoryLimit: 3,
  }
}

function makeEngine(raw, { llm } = {}) {
  const edits = []
  const editor = {
    async edit(entry, change) {
      const next = change({ ...raw })
      edits.push(next)
      Object.assign(raw, next)
    },
  }
  const ctx = {
    get(name) {
      if (name === 'configEditor') return editor
      if (name === 'llm') return llm
      return undefined
    },
    fiber: { entry: {} },
    llm,
  }
  const engine = new Engine(ctx, raw)
  return { engine, edits }
}

function seed(engine) {
  const user = engine.userStore({ init: true })
  const id = 'd-20261218-abcd1234-t1'
  user.writeInboxDrawer({
    id,
    data: { type: 'drawer', id, created: new Date().toISOString(), session: 'abcd1234-session', turn: 1 },
    body: '# 第 1 轮\n\n## 用户\n以后回答先给结论\n',
  })
  user.setPlace({ wing: 'prefs', title: '偏好', summary: '个人偏好' })
  user.setPlace({ wing: 'prefs', room: 'answer', title: '回答风格', summary: '用户希望回答结论先行', keywords: ['回答', '结论'] })
  user.moveDrawerToRoom(id, 'prefs', 'answer')
  const page = user.writePage({
    wing: 'prefs',
    room: 'answer',
    page: 'style',
    title: '回答风格',
    markdown: `# 回答风格\n\n结论先行，再给理由。\n\n佐证：${id}`,
    sources: [id],
    keywords: ['回答', '结论'],
    historyLimit: 3,
  })
  return { user, id, page }
}

test('handleApi: overview / tree / open / search / savePage / updateConfig / lint / compile', async () => {
  const dir = tmpDir('backend')
  try {
    const raw = configFor(dir)
    const { engine } = makeEngine(raw)
    const { user, id, page } = seed(engine)
    engine.compiler = {
      triggers: [],
      trigger(store) {
        this.triggers.push(store.id)
      },
      statusFor() {
        return { state: 'queued', lastCompileAt: null, lastError: null }
      },
    }

    const overview = await handleApi(engine, 'overview', {})
    assert.equal(overview.palaces.length >= 1, true)
    assert.equal(overview.palaces[0].id, 'user')
    assert.equal(overview.config.recallEnabled, true)
    assert.equal(overview.palaces[0].stats.pages, 1)

    const tree = await handleApi(engine, 'tree', { palace: 'user' })
    assert.equal(tree.palace.id, 'user')
    assert.equal(tree.tree.wings.length, 1)
    assert.equal(tree.tree.wings[0].rooms[0].pages[0].title, '回答风格')

    const opened = await handleApi(engine, 'open', { palace: 'user', address: 'prefs/answer/style' })
    assert.equal(opened.kind, 'page')
    assert.equal(opened.editable, true)
    assert.match(opened.content, /结论先行/)
    assert.ok(opened.hash.length > 10)

    const openedDrawer = await handleApi(engine, 'open', { palace: 'user', address: id })
    assert.equal(openedDrawer.kind, 'drawer')
    assert.equal(openedDrawer.editable, false)

    const search = await handleApi(engine, 'search', { palace: 'user', query: '回答' })
    assert.ok(search.hits.some((h) => h.type === 'page' && h.address === 'prefs/answer/style'))
    assert.ok(search.hits.some((h) => h.snippet.includes('回答') || h.title.includes('回答')))

    const edited = opened.content.replace('结论先行，再给理由。', '结论先行，再给理由与例子。')
    const saved = await handleApi(engine, 'savePage', {
      palace: 'user',
      address: 'prefs/answer/style',
      content: edited,
      expectedHash: opened.hash,
    })
    assert.notEqual(saved.hash, opened.hash)
    const openedAgain = await handleApi(engine, 'open', { palace: 'user', address: 'prefs/answer/style' })
    assert.match(openedAgain.content, /理由与例子/)

    await assert.rejects(
      () =>
        handleApi(engine, 'savePage', {
          palace: 'user',
          address: 'prefs/answer/style',
          content: edited,
          expectedHash: opened.hash,
        }),
      (err) => err.code === 'stale' && /改动/.test(err.message),
    )

    await assert.rejects(
      () => handleApi(engine, 'savePage', { palace: 'user', address: 'prefs/answer/style', content: edited + '\n[[x]]', expectedHash: saved.hash }),
      /双链/,
    )

    const before = await handleApi(engine, 'overview', {})
    const updated = await handleApi(engine, 'updateConfig', { patch: { recallEnabled: false, recallBudgetChars: 1500 } })
    assert.equal(updated.config.recallEnabled, false)
    assert.equal(updated.config.recallBudgetChars, 1500)
    assert.equal(before.config.recallEnabled, true)
    assert.equal(engine.cfg().recallEnabled, false)
    await assert.rejects(() => handleApi(engine, 'updateConfig', { patch: { hack: true } }), /不允许修改/)
    await assert.rejects(() => handleApi(engine, 'updateConfig', { patch: { enabled: 'yes' } }), /布尔值/)

    const lint = await handleApi(engine, 'lint', { palace: 'user' })
    assert.ok(Array.isArray(lint.issues))

    const compiling = await handleApi(engine, 'compile', { palace: 'user' })
    assert.equal(compiling.accepted, false)
    assert.equal(compiling.pending, 0)

    user.writeInboxDrawer({ id: 'm-20261218-abcdef', data: { type: 'drawer', id: 'm-20261218-abcdef', created: new Date().toISOString() }, body: '备忘' })
    const compiling2 = await handleApi(engine, 'compile', { palace: 'user' })
    assert.equal(compiling2.accepted, true)
    assert.equal(compiling2.pending, 1)
    assert.deepEqual(engine.compiler.triggers, ['user'])
    assert.equal(page.address, 'prefs/answer/style')
    assert.ok(user.listInboxIds().includes('m-20261218-abcdef'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('models catalog and compiler model resolution', async () => {
  const dir = tmpDir('models')
  try {
    const raw = configFor(dir)
    const fakeLlm = {
      listProviders() {
        return [
          { id: 'baidu', name: 'QianFan' },
          { id: 'zai', name: 'ZAI' },
          { id: 'broken', name: 'Broken' },
        ]
      },
      async listModels(id) {
        if (id === 'baidu') {
          return [{ provider: 'baidu', id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash' }]
        }
        if (id === 'zai') return [{ provider: 'zai', id: 'GLM-4.7-Flash', name: 'GLM 4.7 Flash' }]
        throw new Error('provider offline')
      },
    }
    const { engine } = makeEngine(raw, { llm: fakeLlm })
    const catalog = await handleApi(engine, 'models', {})
    assert.equal(catalog.groups.length, 2)
    assert.deepEqual(catalog.groups[0], {
      id: 'baidu',
      name: 'QianFan',
      models: [{ id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash', description: '' }],
    })
    assert.equal(catalog.groups[1].id, 'zai')
    assert.ok(catalog.errors.some((e) => e.provider === 'broken'))

    // Explicit provider + model (what the panel dropdown writes)
    await handleApi(engine, 'updateConfig', { patch: { compileProvider: 'zai', compileModel: 'GLM-4.7-Flash' } })
    assert.deepEqual(await engine.resolveModel(path.join(dir, 'x')), { provider: 'zai', model: 'GLM-4.7-Flash' })

    // Model id only: resolved by scanning configured providers
    await handleApi(engine, 'updateConfig', { patch: { compileProvider: '', compileModel: 'GLM-4.7-Flash' } })
    assert.deepEqual(await engine.resolveModel(path.join(dir, 'x')), { provider: 'zai', model: 'GLM-4.7-Flash' })

    // Legacy provider/model text
    await handleApi(engine, 'updateConfig', { patch: { compileProvider: '', compileModel: 'baidu/deepseek-v4.1-flash-1214' } })
    assert.deepEqual(await engine.resolveModel(path.join(dir, 'x')), {
      provider: 'baidu',
      model: 'deepseek-v4.1-flash-1214',
    })

    // Auto: recent session model, then default selection
    await handleApi(engine, 'updateConfig', { patch: { compileProvider: '', compileModel: '' } })
    assert.equal(await engine.resolveModel(path.join(dir, 'x')), null)
    engine.noteModel(path.join(dir, 'x'), { provider: 'baidu', model: 'deepseek-v4.1-flash-1214' })
    assert.deepEqual(await engine.resolveModel(path.join(dir, 'x')), {
      provider: 'baidu',
      model: 'deepseek-v4.1-flash-1214',
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('registerApi: route prefix, method checks, and request fence', async () => {
  const dir = tmpDir('route')
  try {
    const raw = configFor(dir)
    const { engine } = makeEngine(raw)
    seed(engine)
    let route = null
    let disposed = false
    const wctx = {
      webServer: {
        protocol: 'http:',
        host: '127.0.0.1',
        register(spec) {
          route = spec
          return () => {
            disposed = true
          }
        },
      },
      effect(fn) {
        const d = fn()
        return d
      },
    }
    const ctx = {
      inject(deps, cb) {
        cb(wctx)
      },
    }
    registerApi(ctx, engine)
    assert.ok(route)
    assert.equal(route.kind, 'prefix')
    assert.equal(route.path, '/llm-wiki/api')

    async function call(method, payload, headers = { host: '127.0.0.1:13080', 'content-type': 'application/json' }) {
      const body = Buffer.from(JSON.stringify(payload ?? {}))
      const req = { method: 'POST', url: `/llm-wiki/api/${method}`, headers }
      req[Symbol.asyncIterator] = async function* () {
        yield body
      }
      let status = 0
      let text = ''
      const res = {
        writeHead(code) {
          status = code
        },
        end(chunk) {
          text += chunk ? String(chunk) : ''
        },
      }
      await route.handler(req, res)
      return { status, body: text ? JSON.parse(text) : null }
    }

    const ok = await call('overview', {})
    assert.equal(ok.status, 200)
    assert.equal(ok.body.ok, true)
    assert.equal(ok.body.value.palaces[0].id, 'user')

    const bad = await call('overview', {}, { host: '127.0.0.1:13080', 'sec-fetch-site': 'cross-site' })
    assert.equal(bad.status, 403)

    const sameOrigin = await call('overview', {}, { host: '127.0.0.1:13080', origin: 'http://127.0.0.1:13080' })
    assert.equal(sameOrigin.status, 200)

    const wrongOrigin = await call('overview', {}, { host: '127.0.0.1:13080', origin: 'http://evil.example' })
    assert.equal(wrongOrigin.status, 403)

    const unknown = await call('nope', {})
    assert.equal(unknown.status, 400)
    assert.equal(unknown.body.ok, false)
    void disposed
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
