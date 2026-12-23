import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {
  compactDate,
  dateHeading,
  ensureDir,
  exists,
  expandHome,
  hashText,
  isDir,
  nowIso,
  parseMarkdown,
  randomHex,
  readText,
  safeFileStamp,
  shortSession,
  truncate,
  writeTextAtomic,
  asArray,
} from './util.js'
import { PLUGIN_NAME, snapshotConfig } from './config.js'
import { parseAddress } from './address.js'
import { searchDocs, snippet, tokenize } from './search.js'
import { PalaceStore } from './store.js'

const DRAWER_ID_RE = /d-\d{8}-[a-z0-9]{1,16}-t\d+|m-\d{8}-[a-z0-9]{4,12}|p-[a-z0-9-]+/g

function canonicalCwd(cwd) {
  const abs = path.resolve(cwd)
  try {
    return fs.realpathSync(abs)
  } catch {
    return abs
  }
}

export class Engine {
  constructor(ctx, rawConfig) {
    this.ctx = ctx
    this.rawConfig = rawConfig
    this.stores = new Map() // root → PalaceStore
    this.locks = new Map()
    this.fallbackModels = new Map() // root → {provider, model}
    this.compiler = null
    this.recall = null
    this.lastRecall = null
  }

  cfg() {
    return snapshotConfig(this.rawConfig)
  }

  log(level, message) {
    const fn = console[level] || console.log
    fn(`[llm-wiki] ${message}`)
  }

  dshHome() {
    return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  }

  userRoot() {
    const c = this.cfg()
    if (c.userRoot && c.userRoot.trim()) return path.resolve(expandHome(c.userRoot.trim()))
    return path.join(this.dshHome(), 'llm-wiki')
  }

  workRoot(cwd) {
    return path.join(canonicalCwd(cwd), this.cfg().workspaceDirName)
  }

  _store(root, kind, id, title) {
    const key = path.resolve(root)
    let store = this.stores.get(key)
    if (!store) {
      store = new PalaceStore({ root: key, kind, id, title })
      this.stores.set(key, store)
    }
    return store
  }

  userStore({ init = false } = {}) {
    const store = this._store(this.userRoot(), 'user', 'user', '用户宫')
    if (init) this._ensureInit(store)
    return store
  }

  workStore(cwd, { init = false } = {}) {
    if (!cwd) throw new Error('会话没有工作目录，无法使用工作区宫')
    const abs = canonicalCwd(cwd)
    const store = this._store(this.workRoot(abs), 'work', `work:${abs}`, `工作区宫 · ${path.basename(abs)}`)
    if (init) this._ensureInit(store)
    return store
  }

  _ensureInit(store) {
    if (!store._initialized) {
      store.init()
      store._initialized = true
    } else if (!store.exists()) {
      store.init()
    }
  }

  presetCwd(session) {
    const cwd = session?.header?.cwd
    if (typeof cwd === 'string' && cwd) return cwd
    try {
      const wd = this.ctx.get?.('workingDirectory')
      if (wd && typeof wd.get === 'function') {
        const resolved = wd.get(session)
        if (typeof resolved === 'string' && resolved) return resolved
      }
    } catch {
      // optional service
    }
    return null
  }

  sessionStores(session) {
    const cwd = this.presetCwd(session)
    return {
      cwd,
      work: cwd ? this.workStore(cwd) : null,
      user: this.userStore(),
    }
  }

  storeByScope(scope, session, { init = false } = {}) {
    const { cwd, work, user } = this.sessionStores(session)
    if (scope === 'user') return init ? this.userStore({ init: true }) : user
    if (scope === 'work') {
      if (!cwd) throw new Error('当前会话没有工作目录，无法使用工作区宫')
      return init ? this.workStore(cwd, { init: true }) : work
    }
    if (cwd) return init ? this.workStore(cwd, { init: true }) : work
    return init ? this.userStore({ init: true }) : user
  }

  /** Known palaces for the panel: user + registered/existing workspaces + cached work stores. */
  async listKnownPalaces({ includeMissing = false } = {}) {
    const result = []
    const user = this.userStore()
    result.push({ id: 'user', kind: 'user', title: '用户宫', root: user.root, store: user, exists: user.exists() })
    const byId = new Map([['user', result[0]]])
    try {
      const registry = this.ctx.get?.('workspaceRegistry')
      if (registry && typeof registry.list === 'function') {
        let list = registry.list()
        if (list && typeof list.then === 'function') list = await list
        for (const ws of list || []) {
          if (!ws || typeof ws.path !== 'string' || !ws.path) continue
          const abs = canonicalCwd(ws.path)
          const store = this.workStore(abs)
          if (!includeMissing && !store.exists() && !this.stores.has(path.resolve(store.root))) continue
          if (byId.has(store.id)) continue
          const entry = {
            id: store.id,
            kind: 'work',
            title: `工作区宫 · ${ws.title || path.basename(abs)}`,
            root: store.root,
            store,
            exists: store.exists(),
          }
          byId.set(store.id, entry)
          result.push(entry)
        }
      }
    } catch {
      // optional service
    }
    for (const store of this.stores.values()) {
      if (store.kind !== 'work') continue
      if (!includeMissing && !store.exists()) continue
      if (byId.has(store.id)) continue
      const entry = {
        id: store.id,
        kind: 'work',
        title: store.title,
        root: store.root,
        store,
        exists: store.exists(),
      }
      byId.set(store.id, entry)
      result.push(entry)
    }
    return result
  }

  async resolvePalaceById(id) {
    if (id === 'user') return this.userStore()
    const palaces = await this.listKnownPalaces({ includeMissing: true })
    const hit = palaces.find((p) => p.id === id)
    if (!hit) throw new Error(`未知的宫殿 id：${id}`)
    return hit.store
  }

  async withLock(root, fn) {
    const key = path.resolve(root)
    const prev = this.locks.get(key) || Promise.resolve()
    const run = prev.then(() => fn())
    const tail = run.then(
      () => undefined,
      () => undefined,
    )
    this.locks.set(key, tail)
    try {
      return await run
    } finally {
      if (this.locks.get(key) === tail) this.locks.delete(key)
    }
  }

  // ── model selection ──────────────────────────────────────────────────────

  noteModel(root, headerConfig) {
    if (!headerConfig || typeof headerConfig !== 'object') return
    const provider = headerConfig.provider
    const model = headerConfig.model
    if (typeof provider === 'string' && provider && typeof model === 'string' && model) {
      this.fallbackModels.set(path.resolve(root), { provider, model })
    }
  }

  async resolveModel(root) {
    const cfg = this.cfg()
    const configuredProvider = String(cfg.compileProvider || '').trim()
    const configured = String(cfg.compileModel || '').trim()
    const llm = this.ctx.get?.('llm') || this.ctx.llm
    if (configuredProvider && configured) {
      return { provider: configuredProvider, model: configured }
    }
    if (configured) {
      if (llm && typeof llm.listProviders === 'function') {
        try {
          for (const p of llm.listProviders() || []) {
            try {
              const models = await llm.listModels(p.id)
              const hit = (models || []).find(
                (m) =>
                  m.id === configured ||
                  `${p.id}/${m.id}` === configured ||
                  (m.provider && `${m.provider}/${m.id}` === configured),
              )
              if (hit) return { provider: hit.provider || p.id, model: hit.id }
            } catch {
              // one provider's catalog failing must not hide the others
            }
          }
        } catch {
          // keep trying fallbacks
        }
      }
      if (configured.includes('/')) {
        const idx = configured.indexOf('/')
        const provider = configured.slice(0, idx).trim()
        const model = configured.slice(idx + 1).trim()
        if (provider && model) return { provider, model }
      }
      try {
        const def = this.ctx.get?.('agentDefaultModel')?.currentSelection?.()
        if (def?.provider && def?.model) return { provider: def.provider, model: configured }
      } catch {
        // ignore
      }
    }
    const fallback = this.fallbackModels.get(path.resolve(root))
    if (fallback?.provider && fallback?.model) return { ...fallback }
    try {
      const sel = this.ctx.get?.('agentDefaultModel')?.currentSelection?.()
      if (sel?.provider && sel?.model) return { provider: sel.provider, model: sel.model }
    } catch {
      // ignore
    }
    return null
  }

  async listModelGroups() {
    const llm = this.ctx.get?.('llm') || this.ctx.llm
    const groups = []
    const errors = []
    if (llm && typeof llm.listProviders === 'function') {
      let providers = []
      try {
        providers = llm.listProviders() || []
      } catch (err) {
        errors.push({ provider: '*', message: err?.message ?? String(err) })
      }
      for (const p of providers) {
        try {
          if (typeof llm.listModels !== 'function') break
          const models = await llm.listModels(p.id)
          if (Array.isArray(models) && models.length) {
            groups.push({
              id: p.id,
              name: p.name || p.id,
              models: models.map((m) => ({
                id: m.id,
                name: m.name || m.id,
                description: m.description || '',
              })),
            })
          }
        } catch (err) {
          errors.push({ provider: p.id, message: err?.message ?? String(err) })
        }
      }
    } else {
      errors.push({ provider: '*', message: 'llm 服务不可用' })
    }
    let defaultSelection = null
    try {
      const sel = this.ctx.get?.('agentDefaultModel')?.currentSelection?.()
      if (sel?.provider && sel?.model) defaultSelection = { provider: sel.provider, model: sel.model }
    } catch {
      // optional service
    }
    return { groups, errors, defaultSelection }
  }

  // ── address resolution ───────────────────────────────────────────────────

  localSegments(store, address) {
    const parsed = parseAddress(address)
    if (parsed.drawerId) return { drawerId: parsed.drawerId, segments: [] }
    if (parsed.palace && parsed.palace !== store.kind) {
      throw new Error(`地址属于 ${parsed.palace} 宫，而当前宫是 ${store.kind}`)
    }
    return { drawerId: null, segments: parsed.segments }
  }

  resolveStoreForAddress(session, address, { write = false } = {}) {
    const parsed = parseAddress(address)
    if (parsed.drawerId) {
      const { work, user } = this.sessionStores(session)
      if (work?.exists() && work.findDrawer(parsed.drawerId)) return work
      if (user?.exists() && user.findDrawer(parsed.drawerId)) return user
      return write ? this.storeByScope(null, session, { init: true }) : work?.exists() ? work : user
    }
    if (parsed.palace === 'user') return this.userStore({ init: write })
    if (parsed.palace === 'work') return this.storeByScope('work', session, { init: write })
    return this.storeByScope(null, session, { init: write })
  }

  readTarget(store, address) {
    if (!store.exists()) throw new Error('这座记忆宫还没有建立')
    const parsed = parseAddress(address)
    if (parsed.drawerId) {
      const found = store.findDrawer(parsed.drawerId)
      if (!found) throw new Error(`抽屉不存在：${parsed.drawerId}`)
      const addressOut = found.where === 'inbox'
        ? `${store.kind}:inbox/drawers/${found.id}`
        : `${store.kind}:${found.wing}/${found.room}/drawers/${found.id}`
      return {
        kind: 'drawer',
        address: addressOut,
        raw: found.raw,
        hash: hashText(found.raw),
        editable: false,
        meta: found.data,
        drawerId: found.id,
        wing: found.wing || null,
        room: found.room || null,
      }
    }
    const segments = parsed.segments.slice()
    let rel
    let kind
    let addressOut
    if (segments.length === 0) {
      rel = 'palace.md'
      kind = 'map'
      addressOut = `${store.kind}:`
    } else if (segments.length === 1 && segments[0] === 'inbox') {
      rel = 'inbox/_room.md'
      kind = 'inbox'
      addressOut = `${store.kind}:inbox`
    } else if (segments[0] === 'corridors') {
      if (segments.length === 1) {
        rel = 'palace.md'
        kind = 'map'
        addressOut = `${store.kind}:`
      } else {
        rel = `corridors/${segments[1]}.md`
        kind = 'corridor'
        addressOut = `${store.kind}:corridors/${segments[1]}`
      }
    } else if (segments.length === 1) {
      rel = `wings/${segments[0]}/_wing.md`
      kind = 'wing'
      addressOut = `${store.kind}:${segments[0]}`
    } else if (segments.length === 2) {
      rel = `wings/${segments[0]}/rooms/${segments[1]}/_room.md`
      kind = 'room'
      addressOut = `${store.kind}:${segments[0]}/${segments[1]}`
    } else if (segments.length === 3) {
      rel = `wings/${segments[0]}/rooms/${segments[1]}/pages/${segments[2]}.md`
      kind = 'page'
      addressOut = `${store.kind}:${segments.join('/')}`
    } else if (segments.length === 4 && segments[2] === 'pages') {
      rel = `wings/${segments[0]}/rooms/${segments[1]}/pages/${segments[3]}.md`
      kind = 'page'
      addressOut = `${store.kind}:${segments[0]}/${segments[1]}/${segments[3]}`
    } else if (segments.length === 4 && segments[2] === 'drawers') {
      const found = store.findDrawer(segments[3])
      if (!found) throw new Error(`抽屉不存在：${segments[3]}`)
      return this.readTarget(store, found.id)
    } else {
      throw new Error('无法识别的地址')
    }
    const file = store.abs(rel)
    if (!exists(file)) {
      if (kind === 'map' || kind === 'wing' || kind === 'room' || kind === 'inbox') {
        store.refreshDoors()
      }
    }
    if (!exists(file)) throw new Error(`找不到目标（${kind}）：${addressOut}`)
    const raw = readText(file)
    let meta = {}
    try {
      meta = parseMarkdown(raw).data
    } catch {
      meta = {}
    }
    return { kind, address: addressOut, raw, hash: hashText(raw), editable: kind === 'page', meta, file, rel }
  }

  walkText(store, at) {
    if (!store.exists()) return '（这座记忆宫还没有建立）'
    try {
      const target = this.readTarget(store, at || '')
      return truncate(target.raw, 6000)
    } catch (err) {
      return `无法行走：${err?.message ?? err}`
    }
  }

  openText(store, address, { offset = 0, limit = 6000 } = {}) {
    const target = this.readTarget(store, address)
    const raw = target.raw
    const start = Math.max(0, Number(offset) || 0)
    const max = Math.max(100, Math.min(20000, Number(limit) || 6000))
    const slice = raw.slice(start, start + max)
    const head = `〔${target.kind}〕${target.address}（共 ${raw.length} 字符${raw.length > start + slice.length ? `，本次显示 ${start}-${start + slice.length}` : ''}）`
    return `${head}\n\n${slice}`
  }

  searchForSession(session, query, { palace = 'auto', limit = 8, includeDrawers = true } = {}) {
    const { work, user } = this.sessionStores(session)
    let stores
    if (palace === 'user') stores = [user]
    else if (palace === 'work') stores = work ? [work] : []
    else stores = [work, user].filter(Boolean)
    return this.searchStores(stores.filter((s) => s && s.exists()), query, { limit, includeDrawers })
  }

  searchStores(stores, query, { limit = 8, includeDrawers = true } = {}) {
    const tokens = tokenize(query)
    const hits = []
    for (const store of stores) {
      if (!store || !store.exists()) continue
      let docs = []
      try {
        docs = store.collectDocs({ includeDrawers })
      } catch (err) {
        this.log('warn', `读取记忆宫失败（${store.id}）：${err?.message ?? err}`)
        continue
      }
      const result = searchDocs(docs, query, {
        limit,
        types: includeDrawers ? null : ['room', 'page', 'corridor'],
      })
      for (const hit of result.hits) {
        hits.push({ store, doc: hit.doc, score: hit.score, tokens })
      }
    }
    hits.sort((a, b) => b.score - a.score)
    return { tokens, hits: hits.slice(0, limit) }
  }

  formatSearchHits(hits, query) {
    if (!hits.length) return `没有找到与「${truncate(query, 40)}」相关的记忆。`
    const lines = []
    for (let i = 0; i < hits.length; i++) {
      const { store, doc, score, tokens } = hits[i]
      const palace = store.kind
      let addr = `${palace}:${doc.address}`
      if (doc.type === 'page') addr = `${palace}:${doc.wing}/${doc.room}/${doc.page}`
      if (doc.type === 'corridor') addr = `${palace}:corridors/${doc.slug}`
      const text = doc.summary || doc.body || ''
      lines.push(`${i + 1}. [${doc.type}] ${doc.title} — ${addr}（score ${Number(score).toFixed(1)}）`)
      const snip = snippet(text, tokens, 200)
      if (snip) lines.push(`   ${snip}`)
    }
    return lines.join('\n')
  }

  // ── mutating palace operations (used by compiler, tools, API) ────────────

  async setPlace(store, { address, title, summary, keywords, cues }) {
    const { drawerId, segments } = this.localSegments(store, address)
    if (drawerId) throw new Error('set_place 需要翼或室地址')
    if (segments.length < 1 || segments.length > 2) throw new Error('set_place 只接受翼或室地址')
    const [wing, room] = segments
    return this.withLock(store.root, () => {
      this._ensureInit(store)
      const result = store.setPlace({ wing, room: room || null, title, summary, keywords, cues })
      store.appendLog(`${result.created ? '建立' : '更新'}${room ? '室' : '翼'} ${result.address}${title ? `（${title}）` : ''}`)
      return result
    })
  }

  async fileDrawer(store, { drawer, wing, room }) {
    return this.withLock(store.root, () => {
      if (!store.exists()) throw new Error('这座记忆宫还没有建立')
      const result = store.moveDrawerToRoom(String(drawer), String(wing), String(room))
      store.appendLog(`归档抽屉 ${drawer} → ${wing}/${room}${result.moved ? '' : '（幂等）'}`)
      return result
    })
  }

  async writePageOp(store, { address, markdown, title, sources, keywords, status }) {
    const { drawerId, segments } = this.localSegments(store, address)
    if (drawerId) throw new Error('write_page 需要 翼/室/页 地址')
    let [wing, room, page] = segments
    if (segments.length === 4 && segments[2] === 'pages') page = segments[3]
    if (!wing || !room || !page || segments.length > 4) throw new Error('write_page 需要 翼/室/页 地址')
    const body = String(markdown ?? '')
    let sourcesList
    if (Array.isArray(sources)) sourcesList = asArray(sources).map(String)
    else sourcesList = Array.from(new Set(body.match(DRAWER_ID_RE) || []))
    const cfg = this.cfg()
    return this.withLock(store.root, () => {
      this._ensureInit(store)
      const result = store.writePage({
        wing,
        room,
        page,
        markdown: body,
        title,
        sources: sourcesList,
        keywords,
        status,
        historyLimit: cfg.pageHistoryLimit,
      })
      store.appendLog(`写页 ${result.address}（来源 ${sourcesList.join('、') || '无'}）`)
      return { ...result, sources: sourcesList }
    })
  }

  async putCorridorOp(store, { slug, title, summary, rooms, notes }) {
    return this.withLock(store.root, () => {
      this._ensureInit(store)
      const result = store.putCorridor({ slug, title, summary, rooms, notes })
      store.appendLog(`建廊道 corridors/${slug}：${result.rooms.join(' → ')}`)
      return result
    })
  }

  async promoteOp(store, { drawer }) {
    if (store.kind !== 'work') throw new Error('只有工作区宫可以把抽屉提升到用户宫')
    return this.withLock(store.root, async () => {
      const user = this.userStore({ init: true })
      return this.withLock(user.root, () => {
        const result = store.promoteDrawer(String(drawer), user)
        user.appendLog(result.copied ? `自我提升：复制来自工作区宫的抽屉 ${drawer}` : `自我提升：抽屉 ${drawer} 已在用户宫，跳过`)
        if (result.copied && this.compiler) {
          this.compiler.schedule(user, { reason: 'promote' })
        }
        return result
      })
    })
  }

  async saveManualNote({ session, content, palace = 'auto', room = '' }) {
    const scope = palace === 'user' ? 'user' : palace === 'work' ? 'work' : 'auto'
    const store = this.storeByScope(scope === 'auto' ? null : scope, session, { init: true })
    const sid = String(session?.id || '')
    const id = `m-${compactDate()}-${randomHex(3)}`
    const body = `# 手动备忘\n\n${String(content ?? '').trim()}\n`
    return this.withLock(store.root, () => {
      const written = store.writeInboxDrawer({
        id,
        data: {
          type: 'drawer',
          id,
          session: sid,
          created: nowIso(),
          reason: 'manual',
          origin: 'manual',
          suggested_room: room || undefined,
        },
        body,
      })
      store.appendLog(`手动备忘入门厅 ${id}`)
      if (this.compiler) this.compiler.schedule(store, { reason: 'manual-note' })
      return { id, palace: store.kind, created: written.created }
    })
  }

  async updateConfig(patch) {
    const editor = this.ctx.get?.('configEditor')
    const entry = this.ctx.fiber?.entry
    if (editor && entry) {
      await editor.edit(entry, (current) => ({ ...current, ...patch }))
      return { ok: true, via: 'configEditor' }
    }
    const settings = this.ctx.get?.('settings')
    if (settings && typeof settings.update === 'function') {
      await settings.update(PLUGIN_NAME, patch)
      return { ok: true, via: 'settings' }
    }
    throw new Error('当前 profile 无法保存插件配置（缺少 configEditor/settings）')
  }

  formatLint(issues, palaceLabel) {
    if (!issues.length) return `${palaceLabel}：体检通过，未发现问题。`
    const lines = [`${palaceLabel}：共 ${issues.length} 条`]
    for (const issue of issues) {
      lines.push(`- [${issue.level}] ${issue.message}${issue.address ? `（${issue.address}）` : ''}`)
    }
    return lines.join('\n')
  }

  lintStores(stores) {
    const all = []
    for (const store of stores) {
      if (!store || !store.exists()) continue
      for (const issue of store.lint()) all.push({ ...issue, palace: store.kind, root: store.root })
    }
    return all
  }

  // ── panel helpers ────────────────────────────────────────────────────────

  palaceStats(store) {
    if (!store.exists()) return { exists: false, pending: 0, rooms: 0, pages: 0, drawers: 0, corridors: 0 }
    const s = store.structure()
    let rooms = 0
    let pages = 0
    let drawers = 0
    for (const w of s.wings) {
      rooms += w.rooms.length
      for (const r of w.rooms) {
        pages += r.pages.length
        drawers += r.drawers.length
      }
    }
    return {
      exists: true,
      pending: s.inbox.length,
      rooms,
      pages,
      drawers: drawers + s.inbox.length,
      corridors: s.corridors.length,
    }
  }

  statusFor(store) {
    if (!store) return null
    return this.compiler?.statusFor(store.root) || { state: 'idle', pending: store.exists() ? store.listInboxIds().length : 0 }
  }
}
