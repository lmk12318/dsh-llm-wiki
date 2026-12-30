import { nowIso } from './util.js'
import { snippet } from './search.js'
import { NUMERIC_LIMITS, isValidWorkspaceDirName } from './config.js'
import { validateUserRoot } from './engine.js'
import { normalizeProfileAddress } from './user-profile.js'

const API_PREFIX = '/llm-wiki/api'
const MAX_BODY_BYTES = 1 << 20
const CONFIG_KEYS = {
  enabled: 'boolean',
  captureEnabled: 'boolean',
  compileEnabled: 'boolean',
  recallEnabled: 'boolean',
  compileModel: 'string',
  compileProvider: 'string',
  compileDebounceMs: 'number',
  compileMaxWaitMs: 'number',
  compileMinPendingChars: 'number',
  compileMaxRounds: 'number',
  compileMaxBatch: 'number',
  compileMaxInputChars: 'number',
  compileTimeoutMs: 'number',
  idleCompileEnabled: 'boolean',
  idleCompileDelayMs: 'number',
  idleCompileIntervalMs: 'number',
  recallBudgetChars: 'number',
  recallMaxRooms: 'number',
  recallMinScore: 'number',
  pageHistoryLimit: 'number',
  userProfileEnabled: 'boolean',
  userProfileAddress: 'string',
  userRoot: 'string',
  workspaceDirName: 'string',
  captureMaxToolResultChars: 'number',
  captureMaxToolArgsChars: 'number',
}

// ── request fence (loopback / trusted-host / bind host / same-origin) ─────
function parseAuthority(authority, scheme = 'http:') {
  try {
    return new URL(`${scheme}//${authority}`)
  } catch {
    return undefined
  }
}
function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  const parts = hostname.split('.')
  return parts.length === 4 && parts[0] === '127' && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)
}
function canonicalAuthority(entry, url, scheme) {
  void scheme
  const otherScheme = url.protocol === 'http:' ? 'https:' : 'http:'
  const port = url.port !== '' ? url.port : new URL(`${otherScheme}//${entry}`).port
  return port === '' ? url.hostname : `${url.hostname}:${port}`
}
function matchesTrustedAuthority(hostUrl, entries, scheme) {
  return entries.some((entry) => {
    const entryUrl = parseAuthority(entry, scheme)
    if (!entryUrl) return false
    return canonicalAuthority(entry, entryUrl, scheme) === entryUrl.hostname
      ? entryUrl.hostname === hostUrl.hostname
      : entryUrl.host === hostUrl.host
  })
}
function readTrustedHostsFromArgv(argv = process.argv) {
  const out = []
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i])
    if (arg !== '--trusted-host' && !arg.startsWith('--trusted-host=')) continue
    const eq = arg.indexOf('=')
    if (eq !== -1) {
      const v = arg.slice(eq + 1).trim()
      if (v) out.push(v)
      continue
    }
    let j = i + 1
    while (j < argv.length && !String(argv[j]).startsWith('-')) {
      const v = String(argv[j]).trim()
      if (v) out.push(v)
      j++
    }
    i = j - 1
  }
  return out
}
function readTrustedHosts(ctx) {
  try {
    const conn = ctx?.connection ?? ctx?.get?.('connection')
    if (conn && Array.isArray(conn.trustedHosts)) {
      const list = conn.trustedHosts.filter((v) => typeof v === 'string' && v.trim() !== '')
      if (list.length) return list
    }
  } catch {
    // optional service
  }
  try {
    const configService = ctx?.config ?? ctx?.get?.('config')
    let conf = configService?.resolveConfigByPackage?.('@deepseek-ai/dsh-client-connection')
    let hosts = conf?.trustedHosts
    if (hosts && typeof hosts.get === 'function') hosts = hosts.get()
    if (Array.isArray(hosts)) {
      const list = hosts.filter((v) => typeof v === 'string' && v.trim() !== '')
      if (list.length) return list
    }
  } catch {
    // optional service
  }
  for (const name of ['webStartup', 'webRuntime']) {
    try {
      const svc = ctx?.[name] ?? ctx?.get?.(name)
      if (svc && Array.isArray(svc.trustedHosts) && svc.trustedHosts.length) {
        return svc.trustedHosts.filter((v) => typeof v === 'string' && v.trim() !== '')
      }
    } catch {
      // try the next source
    }
  }
  return readTrustedHostsFromArgv()
}
function normalizeHostname(raw) {
  let host = String(raw).trim().toLowerCase()
  const zone = host.indexOf('%')
  if (zone !== -1) host = host.slice(0, zone)
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  return host
}
function readBindHostname(ctx) {
  try {
    const svc = ctx?.webServer ?? ctx?.get?.('webServer')
    if (svc && typeof svc.host === 'string' && svc.host.trim()) return normalizeHostname(svc.host)
  } catch {
    // optional
  }
  return undefined
}
function hostFenceAllows(host, ctx, scheme) {
  if (typeof host !== 'string' || !host) return false
  const hostUrl = parseAuthority(host, scheme)
  if (!hostUrl) return false
  if (isLoopbackHostname(hostUrl.hostname)) return true
  const bind = readBindHostname(ctx)
  if (bind !== undefined && normalizeHostname(hostUrl.hostname) === bind) return true
  return matchesTrustedAuthority(hostUrl, readTrustedHosts(ctx), scheme)
}
function isSameAuthorityOrigin(origin, host) {
  let originUrl
  try {
    originUrl = new URL(origin)
  } catch {
    return false
  }
  const scheme = originUrl.protocol === 'https:' ? 'https:' : originUrl.protocol === 'http:' ? 'http:' : undefined
  if (!scheme) return false
  const hostUrl = parseAuthority(host, scheme)
  return Boolean(hostUrl) && originUrl.host === hostUrl.host
}
function requestFenceAllows(headers, ctx, scheme) {
  if (!hostFenceAllows(headers.host, ctx, scheme)) return false
  if (headers['sec-fetch-site'] === 'cross-site') return false
  const origin = headers.origin
  if (origin === undefined || origin === null) return true
  return typeof origin === 'string' && isSameAuthorityOrigin(origin, String(headers.host))
}

async function readJsonBody(req) {
  const chunks = []
  let total = 0
  let tooLarge = false
  // Drain the whole request stream before answering: throwing inside the async
  // iterator closes the socket before the 400 response can be written.
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk)
    total += buffer.length
    if (total > MAX_BODY_BYTES) {
      tooLarge = true
      chunks.length = 0
      continue
    }
    if (!tooLarge) chunks.push(buffer)
  }
  if (tooLarge) throw badRequest('request body too large')
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw badRequest('request body is not valid JSON')
  }
}
function badRequest(message) {
  const err = new Error(message)
  err.code = 'bad-request'
  err.status = 400
  return err
}
function writeJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers })
  res.end(JSON.stringify(body))
}
function writeOk(res, value) {
  writeJson(res, 200, { ok: true, value })
}
function writeError(res, err) {
  const status = err?.status || (err?.code === 'stale' ? 409 : 500)
  writeJson(res, status, {
    ok: false,
    error: { code: err?.code || 'internal', message: err instanceof Error ? err.message : String(err) },
  })
}

function localAddressOfDoc(doc) {
  if (doc.type === 'room') return `${doc.wing}/${doc.room}`
  if (doc.type === 'page') return `${doc.wing}/${doc.room}/${doc.page}`
  if (doc.type === 'corridor') return `corridors/${doc.slug}`
  return String(doc.id ?? doc.address ?? '')
}

async function overview(engine) {
  const cfg = engine.cfg()
  const palaces = await engine.listKnownPalaces({ includeMissing: false })
  return {
    config: cfg,
    palaces: palaces.map((p) => {
      const stats = engine.palaceStats(p.store)
      return {
        id: p.id,
        kind: p.kind,
        title: p.title,
        root: p.root,
        exists: p.exists,
        stats,
        status: { ...(engine.compiler?.statusFor(p.store.root) || {}), pending: stats.pending },
      }
    }),
    lastRecall: engine.lastRecall,
    now: nowIso(),
  }
}

export async function handleApi(engine, method, payload) {
  if (method === 'overview') return overview(engine)

  if (method === 'models') {
    return engine.listModelGroups()
  }

  if (method === 'tree') {
    const palaceId = String(payload?.palace || 'user')
    const store = await engine.resolvePalaceById(palaceId)
    if (!store.exists()) {
      return {
        palace: { id: palaceId, kind: store.kind, title: store.title, root: store.root, exists: false },
        tree: { inbox: [], wings: [], corridors: [] },
      }
    }
    return {
      palace: { id: palaceId, kind: store.kind, title: store.title, root: store.root, exists: true },
      tree: store.structure(),
    }
  }

  if (method === 'open') {
    const store = await engine.resolvePalaceById(String(payload?.palace || 'user'))
    const address = String(payload?.address || '')
    if (!address) throw badRequest('address 不能为空')
    let target
    try {
      target = engine.readTarget(store, address)
    } catch (err) {
      throw badRequest(err?.message ?? String(err))
    }
    return {
      palace: String(payload?.palace || 'user'),
      kind: target.kind,
      address: target.address,
      localAddress: address,
      content: target.raw,
      hash: target.hash,
      editable: target.editable,
      meta: target.meta,
    }
  }

  if (method === 'search') {
    const query = String(payload?.query || '').trim()
    if (!query) return { hits: [] }
    let stores
    const palaceId = payload?.palace
    if (!palaceId || palaceId === 'all') {
      stores = (await engine.listKnownPalaces({ includeMissing: false })).filter((p) => p.exists).map((p) => p.store)
    } else {
      stores = [await engine.resolvePalaceById(String(palaceId))]
    }
    const { hits, tokens } = engine.searchStores(stores, query, { limit: 24, includeDrawers: true })
    return {
      hits: hits.map(({ store, doc, score }) => ({
        palaceId: store.id,
        palaceKind: store.kind,
        type: doc.type,
        address: localAddressOfDoc(doc),
        title: doc.title,
        score,
        snippet: snippet(doc.summary || doc.body || '', tokens, 200),
      })),
    }
  }

  if (method === 'savePage') {
    const palaceId = String(payload?.palace || 'user')
    const store = await engine.resolvePalaceById(palaceId)
    const address = String(payload?.address || '')
    if (typeof payload?.content !== 'string') throw badRequest('content 必须是字符串')
    const content = payload.content
    let expectedHash
    if (payload?.expectedHash !== undefined && payload?.expectedHash !== null) {
      if (typeof payload.expectedHash !== 'string' || !payload.expectedHash) throw badRequest('expectedHash 无效')
      expectedHash = payload.expectedHash
    }
    let segments
    try {
      segments = engine.localSegments(store, address).segments
    } catch (err) {
      throw badRequest(err?.message ?? String(err))
    }
    let wing
    let room
    let page
    if (segments.length === 3) {
      wing = segments[0]
      room = segments[1]
      page = segments[2]
    } else if (segments.length === 4 && segments[2] === 'pages') {
      wing = segments[0]
      room = segments[1]
      page = segments[3]
    } else {
      throw badRequest('只允许编辑 翼/室/页 地址')
    }
    if (!wing || !room || !page) throw badRequest('只允许编辑 翼/室/页 地址')
    return engine.withLock(store.root, () => {
      store.beginBatch()
      try {
        const result = store.savePageRaw({
          wing,
          room,
          page,
          content,
          expectedHash,
          historyLimit: engine.cfg().pageHistoryLimit,
        })
        store.appendLog(`人工编辑页面 ${result.address}`)
        return result
      } finally {
        store.endBatch()
      }
    })
  }

  if (method === 'compile') {
    const palaceId = String(payload?.palace || 'user')
    if (!engine.cfg().enabled) throw badRequest('记忆宫殿总开关已关闭，无法触发编译')
    const store = await engine.resolvePalaceById(palaceId)
    if (!store.exists()) throw badRequest('这座记忆宫还没有建立')
    const pending = store.listInboxIds().length
    if (!pending) return { accepted: false, pending: 0, status: engine.compiler?.statusFor(store.root) || null }
    engine.compiler?.trigger(store, { force: true })
    return { accepted: true, pending, status: { ...(engine.compiler?.statusFor(store.root) || {}), pending } }
  }

  if (method === 'compileStatus') {
    const palaceId = String(payload?.palace || 'user')
    const store = await engine.resolvePalaceById(palaceId)
    if (!store.exists()) throw badRequest('这座记忆宫还没有建立')
    const pending = store.listInboxIds().length
    return { ...(engine.compiler?.statusFor(store.root) || { state: 'idle' }), pending }
  }

  if (method === 'lint') {
    let stores
    const palaceId = payload?.palace
    if (palaceId && palaceId !== 'all') {
      stores = [await engine.resolvePalaceById(String(palaceId))]
    } else {
      stores = (await engine.listKnownPalaces({ includeMissing: false })).filter((p) => p.exists).map((p) => p.store)
    }
    return { issues: engine.lintStores(stores) }
  }

  if (method === 'updateConfig') {
    const patch = payload?.patch
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw badRequest('patch must be an object')
    const clean = {}
    for (const [key, value] of Object.entries(patch)) {
      const type = Object.hasOwn(CONFIG_KEYS, key) ? CONFIG_KEYS[key] : undefined
      if (!type) throw badRequest(`不允许修改的配置项：${key}`)
      if (type === 'boolean') {
        if (typeof value !== 'boolean') throw badRequest(`${key} 必须是布尔值`)
        clean[key] = value
      } else if (type === 'number') {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw badRequest(`${key} 必须是数字`)
        }
        const limits = NUMERIC_LIMITS[key] || { min: 0, max: Number.MAX_SAFE_INTEGER }
        if (value < limits.min || value > limits.max) {
          throw badRequest(`${key} 必须是 ${limits.min}~${limits.max} 之间的数字`)
        }
        if (key !== 'recallMinScore' && !Number.isInteger(value)) {
          throw badRequest(`${key} 必须是整数`)
        }
        clean[key] = value
      } else if (type === 'string') {
        if (typeof value !== 'string') throw badRequest(`${key} 必须是字符串`)
        if (key === 'workspaceDirName' && !isValidWorkspaceDirName(value)) {
          throw badRequest('workspaceDirName 必须是隐藏目录名（如 .dsh-llm-wiki），不能含斜杠或 ..')
        }
        if (key === 'userRoot') {
          const msg = validateUserRoot(value)
          if (msg) throw badRequest(msg)
        }
        if (key === 'userProfileAddress') {
          const parsed = normalizeProfileAddress(value)
          if (!parsed.ok) throw badRequest(`userProfileAddress 非法：${parsed.error}`)
        }
        clean[key] = value
      }
    }
    if (!Object.keys(clean).length) throw badRequest('patch 为空')
    const result = await engine.updateConfig(clean)
    return { result, config: engine.cfg() }
  }

  throw badRequest(`未知方法：${method}`)
}

export function registerApi(ctx, engine) {
  ctx.inject(['webServer'], (wctx) => {
    const webServer = wctx.webServer
    if (!webServer || typeof webServer.register !== 'function') return
    const scheme = webServer.protocol === 'https:' ? 'https:' : 'http:'
    wctx.effect(() =>
      webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        handler: async (req, res) => {
          const fenceCtx = wctx
          if (!requestFenceAllows(req.headers, fenceCtx, scheme)) {
            writeJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'forbidden' } })
            return
          }
          if (req.method !== 'POST') {
            writeJson(
              res,
              405,
              { ok: false, error: { code: 'method-error', message: 'method not allowed' } },
              { allow: 'POST' },
            )
            return
          }
          let pathname
          try {
            pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname
          } catch {
            writeJson(res, 400, { ok: false, error: { code: 'bad-request', message: 'invalid request url' } })
            return
          }
          const method = pathname.startsWith(`${API_PREFIX}/`) ? pathname.slice(API_PREFIX.length + 1) : ''
          if (!method || method.includes('/')) {
            writeJson(res, 404, { ok: false, error: { code: 'not-found', message: 'unknown api method' } })
            return
          }
          try {
            const payload = await readJsonBody(req)
            const value = await handleApi(engine, method, payload)
            writeOk(res, value)
          } catch (err) {
            writeError(res, err)
          }
        },
      }),
    )
  })
}
