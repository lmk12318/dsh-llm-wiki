import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine } from '../src/engine.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-palace-list-${name}-`))
}

function rawConfig(dir, extra = {}) {
  return {
    enabled: true,
    userRoot: path.join(dir, 'user-palace'),
    workspaceDirName: '.dsh-llm-wiki',
    captureEnabled: true,
    captureMaxToolResultChars: 8000,
    captureMaxToolArgsChars: 8000,
    compileEnabled: false,
    compileDebounceMs: 5,
    compileMaxWaitMs: 1000,
    compileMinPendingChars: 5,
    compileModel: '',
    compileProvider: '',
    compileMaxRounds: 5,
    compileMaxBatch: 4,
    compileMaxInputChars: 20000,
    compileTimeoutMs: 3000,
    idleCompileEnabled: false,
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

function fakeCtx(registry) {
  return { get: (key) => (key === 'workspaceRegistry' ? registry : undefined) }
}

function makePalace(dir) {
  const store = new Engine(fakeCtx(), rawConfig(dir)).workStore(dir, { init: true })
  return store
}

test('listKnownPalaces enumerates registered workspaces via environments.mainDirectory', async () => {
  const root = tmpDir('main')
  const wsA = path.join(root, 'alpha')
  const wsB = path.join(root, 'beta')
  const wsC = path.join(root, 'gamma')
  fs.mkdirSync(wsA)
  fs.mkdirSync(wsB)
  fs.mkdirSync(wsC)
  makePalace(wsA)
  makePalace(wsB)
  // gamma has no palace directory on disk

  const dirs = { envA: wsA, envB: wsB, envC: wsC }
  const registry = {
    environments: {
      mainDirectory: (id) => {
        if (!dirs[id]) throw new Error(`unknown environment ${id}`)
        return dirs[id]
      },
    },
    list: () => [
      { title: '甲工作区', defaultEnvironmentId: 'envA' },
      { title: '乙工作区', defaultEnvironmentId: 'envB' },
      { title: '丙工作区', defaultEnvironmentId: 'envC' },
    ],
  }
  const engine = new Engine(fakeCtx(registry), rawConfig(root))

  const existing = await engine.listKnownPalaces({ includeMissing: false })
  const titles = existing.map((p) => p.title)
  assert.deepEqual(titles, ['用户宫', '工作区宫 · 甲工作区', '工作区宫 · 乙工作区'])
  assert.equal(existing[1].root, path.resolve(wsA, '.dsh-llm-wiki'))
  assert.equal(existing[1].id, `work:${fs.realpathSync(wsA)}`)
  assert.equal(existing[1].kind, 'work')
  assert.equal(existing[1].exists, true)

  const all = await engine.listKnownPalaces({ includeMissing: true })
  assert.equal(all.length, 4)
  assert.equal(all[3].title, '工作区宫 · 丙工作区')
  assert.equal(all[3].exists, false)
})

test('listKnownPalaces falls back to environments.get resources and skips broken environments', async () => {
  const root = tmpDir('resources')
  const wsA = path.join(root, 'one')
  const wsB = path.join(root, 'two')
  const wsC = path.join(root, 'three')
  fs.mkdirSync(wsA)
  fs.mkdirSync(wsB)
  fs.mkdirSync(wsC)
  makePalace(wsA)
  makePalace(wsB)

  const registry = {
    environments: {
      get: (id) => {
        if (id === 'envA') return { resources: [{ kind: 'dir', path: wsA }] }
        if (id === 'envB') return { resources: [{ kind: 'dir', path: wsB }] }
        return undefined
      },
    },
    list: () => [
      { title: '一', defaultEnvironmentId: 'envA' },
      { title: '二', defaultEnvironmentId: 'envB' },
      { title: '丢失环境', defaultEnvironmentId: 'envMissing' },
      { title: '无环境', defaultEnvironmentId: undefined },
    ],
  }
  const engine = new Engine(fakeCtx(registry), rawConfig(root))
  const palaces = await engine.listKnownPalaces()
  assert.deepEqual(palaces.map((p) => p.title), ['用户宫', '工作区宫 · 一', '工作区宫 · 二'])
})

test('listKnownPalaces keeps legacy ws.path support and dedupes cached work stores', async () => {
  const root = tmpDir('legacy')
  const wsA = path.join(root, 'legacy-ws')
  fs.mkdirSync(wsA)
  makePalace(wsA)

  const registry = {
    list: () => [{ title: '旧宿主', path: wsA }],
  }
  const engine = new Engine(fakeCtx(registry), rawConfig(root))
  // Pre-populate engine.stores as if a session in this cwd had already run.
  engine.workStore(fs.realpathSync(wsA))

  const palaces = await engine.listKnownPalaces()
  assert.deepEqual(palaces.map((p) => p.title), ['用户宫', '工作区宫 · 旧宿主'])
  assert.equal(palaces.length, 2)
})
