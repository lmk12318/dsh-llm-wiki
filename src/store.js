import fs from 'node:fs'
import path from 'node:path'
import {
  ensureDir,
  exists,
  isDir,
  readText,
  writeTextAtomic,
  removeFile,
  listDirs,
  listFiles,
  slugOk,
  nowIso,
  monthStamp,
  hashText,
  parseMarkdown,
  serializeMarkdown,
  asArray,
  safeFileStamp,
} from './util.js'
import { SCHEMA_TEMPLATE } from './schema.js'
import { normalizeRoomRef } from './address.js'

const ROOM_DOOR_DEFAULTS = { type: 'room', title: '', summary: '', keywords: [], cues: [] }
const WING_DOOR_DEFAULTS = { type: 'wing', title: '', summary: '', keywords: [] }

function summaryOf(body) {
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#') || t.startsWith('>')) continue
    return t.slice(0, 140)
  }
  return ''
}

function cleanMeta(meta, defaults) {
  const out = { ...defaults, ...meta }
  out.type = defaults.type
  out.title = typeof out.title === 'string' && out.title.trim() ? out.title.trim() : String(defaults.title || '')
  out.summary = typeof out.summary === 'string' ? out.summary : ''
  if (defaults.keywords) out.keywords = asArray(out.keywords).map(String)
  if (defaults.cues) out.cues = asArray(out.cues).map(String)
  return out
}

function mergeMeta(meta, patch) {
  const out = { ...meta }
  if (typeof patch.title === 'string' && patch.title.trim()) out.title = patch.title.trim()
  if (typeof patch.summary === 'string') out.summary = patch.summary
  if (Array.isArray(patch.keywords)) out.keywords = asArray(patch.keywords).map(String)
  if (Array.isArray(patch.cues)) out.cues = asArray(patch.cues).map(String)
  return out
}

export class PalaceStore {
  constructor({ root, kind, id, title }) {
    this.root = path.resolve(root)
    this.kind = kind
    this.id = id
    this.title = title || (kind === 'user' ? '用户宫' : '工作区宫')
  }

  abs(rel) {
    return path.join(this.root, rel)
  }

  exists() {
    return isDir(this.root)
  }

  init() {
    ensureDir(this.root)
    for (const rel of ['inbox/drawers', 'wings', 'corridors', 'log', 'history']) {
      ensureDir(this.abs(rel))
    }
    if (!exists(this.abs('SCHEMA.md'))) writeTextAtomic(this.abs('SCHEMA.md'), SCHEMA_TEMPLATE)
    if (!exists(this.abs('inbox/_room.md'))) {
      writeTextAtomic(
        this.abs('inbox/_room.md'),
        serializeMarkdown(
          { ...ROOM_DOOR_DEFAULTS, title: '门厅', summary: '待归档的原文抽屉（临时暂存）', keywords: [], cues: [] },
          '',
        ),
      )
    }
    this.refreshDoors()
    return this
  }

  writeFile(rel, text) {
    writeTextAtomic(this.abs(rel), text)
  }

  readFile(rel) {
    return readText(this.abs(rel))
  }

  _readOrInit(rel, defaults) {
    const file = this.abs(rel)
    if (exists(file)) {
      const { data } = parseMarkdown(readText(file))
      return cleanMeta(data, defaults)
    }
    const data = cleanMeta(defaults, defaults)
    writeTextAtomic(file, serializeMarkdown({ ...data, updated: nowIso() }, ''))
    return data
  }

  _writeDoor(rel, meta, body) {
    writeTextAtomic(this.abs(rel), serializeMarkdown({ ...meta, updated: nowIso() }, body))
  }

  // ── drawers ──────────────────────────────────────────────────────────────

  listInboxEntries() {
    const dir = this.abs('inbox/drawers')
    return listFiles(dir, '.md').map((name) => {
      const raw = readText(path.join(dir, name))
      const parsed = parseMarkdown(raw)
      const id = String(parsed.data.id || name.replace(/\.md$/, ''))
      return { id, data: parsed.data, body: parsed.body, raw, file: path.join(dir, name) }
    })
  }

  listInboxIds() {
    return this.listInboxEntries().map((entry) => entry.id)
  }

  drawerExists(id) {
    return Boolean(this.findDrawer(id))
  }

  findDrawer(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) return null
    const inboxFile = this.abs(path.join('inbox', 'drawers', `${id}.md`))
    if (exists(inboxFile)) {
      const raw = readText(inboxFile)
      const parsed = parseMarkdown(raw)
      return { where: 'inbox', id, file: inboxFile, raw, data: parsed.data, body: parsed.body }
    }
    for (const wing of listDirs(this.abs('wings'))) {
      for (const room of listDirs(this.abs(path.join('wings', wing, 'rooms')))) {
        const file = this.abs(path.join('wings', wing, 'rooms', room, 'drawers', `${id}.md`))
        if (exists(file)) {
          const raw = readText(file)
          const parsed = parseMarkdown(raw)
          return { where: 'room', wing, room, id, file, raw, data: parsed.data, body: parsed.body }
        }
      }
    }
    return null
  }

  writeInboxDrawer({ id, data, body }) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) throw new Error('抽屉 id 非法')
    const existing = this.findDrawer(id)
    if (existing) return { created: false, id, file: existing.file }
    ensureDir(this.abs('inbox/drawers'))
    const file = this.abs(path.join('inbox', 'drawers', `${id}.md`))
    const meta = { ...(data || {}), type: 'drawer', id }
    writeTextAtomic(file, serializeMarkdown(meta, body || ''))
    this.refreshDoors()
    return { created: true, id, file }
  }

  moveDrawerToRoom(id, wing, room) {
    if (!slugOk(wing) || !slugOk(room)) throw new Error('翼/室 slug 非法')
    if (!isDir(this.abs(path.join('wings', wing, 'rooms', room)))) {
      throw new Error(`室不存在：${wing}/${room}（先用 set_place 建室）`)
    }
    const src = this.findDrawer(id)
    if (!src) throw new Error(`抽屉不存在：${id}`)
    if (src.where === 'room') {
      if (src.wing === wing && src.room === room) return { moved: false, already: true, id, wing, room }
      return this._relocateFiledDrawer(src, wing, room)
    }
    const target = this.abs(path.join('wings', wing, 'rooms', room, 'drawers', `${id}.md`))
    ensureDir(path.dirname(target))
    const data = { ...src.data, type: 'drawer', id, filed_at: src.data.filed_at || nowIso() }
    if (exists(target)) {
      // crash recovery: target already written, source leftover
      removeFile(this.abs(path.join('inbox', 'drawers', `${id}.md`)))
      this.refreshDoors()
      return { moved: false, already: true, id, wing, room }
    }
    writeTextAtomic(target, serializeMarkdown(data, src.body))
    removeFile(src.file)
    this.refreshDoors()
    return { moved: true, id, wing, room }
  }

  _relocateFiledDrawer(src, wing, room) {
    const target = this.abs(path.join('wings', wing, 'rooms', room, 'drawers', `${src.id}.md`))
    if (exists(target)) return { moved: false, already: true, id: src.id, wing, room }
    ensureDir(path.dirname(target))
    const data = { ...src.data, type: 'drawer', id: src.id, filed_at: src.data.filed_at || nowIso() }
    writeTextAtomic(target, serializeMarkdown(data, src.body))
    removeFile(src.file)
    this.refreshDoors()
    return { moved: true, id: src.id, wing, room }
  }

  promoteDrawer(id, targetStore) {
    const src = this.findDrawer(id)
    if (!src) throw new Error(`抽屉不存在：${id}`)
    const existing = targetStore.findDrawer(id)
    if (existing) return { copied: false, already: true, id }
    const data = {
      ...src.data,
      type: 'drawer',
      id,
      promoted_from: `${this.kind}:${this.root}`,
      promoted_at: nowIso(),
    }
    const written = targetStore.writeInboxDrawer({ id, data, body: src.body })
    return { copied: written.created, already: !written.created, id }
  }

  // ── rooms / wings / metadata ─────────────────────────────────────────────

  setPlace({ wing, room = null, title, summary, keywords, cues }) {
    if (!slugOk(wing)) throw new Error('翼 slug 非法')
    if (room !== null && !slugOk(room)) throw new Error('室 slug 非法')
    const wingRel = `wings/${wing}/_wing.md`
    const wingDir = this.abs(path.join('wings', wing))
    const createdWing = !exists(wingDir)
    ensureDir(wingDir)
    const wingMetaBefore = this._readOrInit(wingRel, { ...WING_DOOR_DEFAULTS, title: wing })
    const patch = { title, summary, keywords, cues }
    if (room === null) {
      const next = mergeMeta(wingMetaBefore, patch)
      this._writeDoor(wingRel, next, '')
      this.refreshDoors()
      return { address: wing, kind: 'wing', created: createdWing }
    }
    ensureDir(this.abs(path.join('wings', wing, 'rooms', room, 'pages')))
    ensureDir(this.abs(path.join('wings', wing, 'rooms', room, 'drawers')))
    const roomRel = `wings/${wing}/rooms/${room}/_room.md`
    const createdRoom = !exists(this.abs(roomRel))
    const metaBefore = this._readOrInit(roomRel, { ...ROOM_DOOR_DEFAULTS, title: room })
    const next = mergeMeta(metaBefore, patch)
    this._writeDoor(roomRel, next, '')
    this.refreshDoors()
    return { address: `${wing}/${room}`, kind: 'room', created: createdRoom, createdWing }
  }

  // ── pages ────────────────────────────────────────────────────────────────

  _historyDir(wing, room) {
    return this.abs(path.join('history', wing, room))
  }

  _pruneHistory(wing, room, page, limit) {
    if (limit <= 0) return
    const dir = this._historyDir(wing, room)
    const files = listFiles(dir, '.md').filter((name) => name.startsWith(`${page}@`))
    files.sort()
    for (const name of files.slice(0, Math.max(0, files.length - limit))) {
      removeFile(path.join(dir, name))
    }
  }

  writePage({ wing, room, page, markdown, title, sources, keywords, status, historyLimit = 10 }) {
    if (!slugOk(wing) || !slugOk(room) || !slugOk(page)) throw new Error('翼/室/页 slug 非法')
    if (!isDir(this.abs(path.join('wings', wing, 'rooms', room)))) {
      throw new Error(`室不存在：${wing}/${room}（先用 set_place 建室）`)
    }
    let body = String(markdown ?? '').trim()
    if (/\[\[|\]\]/.test(body)) throw new Error('页面不得包含 [[ 或 ]]（本插件以宫殿位置代替双链）')
    let pageTitle = typeof title === 'string' && title.trim() ? title.trim() : ''
    if (!pageTitle) pageTitle = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || page
    if (!/^\s*#\s+/.test(body)) body = `# ${pageTitle}\n\n${body}`
    const sourcesList = asArray(sources).map(String).filter(Boolean)
    for (const id of sourcesList) {
      if (!this.drawerExists(id)) throw new Error(`来源抽屉不存在：${id}`)
    }
    const keywordsList = asArray(keywords).map(String)
    ensureDir(this.abs(path.join('wings', wing, 'rooms', room, 'pages')))
    const file = this.abs(path.join('wings', wing, 'rooms', room, 'pages', `${page}.md`))
    let historyPath = null
    if (exists(file) && historyLimit > 0) {
      const histDir = this._historyDir(wing, room)
      ensureDir(histDir)
      historyPath = path.join(histDir, `${page}@${safeFileStamp()}.md`)
      writeTextAtomic(historyPath, readText(file))
    }
    const data = {
      type: 'page',
      title: pageTitle,
      updated: nowIso(),
      sources: sourcesList,
      keywords: keywordsList,
      status: status || 'active',
    }
    const raw = serializeMarkdown(data, body)
    writeTextAtomic(file, raw)
    if (historyLimit > 0) this._pruneHistory(wing, room, page, historyLimit)
    this.refreshDoors()
    return { address: `${wing}/${room}/${page}`, file, history: historyPath, hash: hashText(raw) }
  }

  savePageRaw({ wing, room, page, content, expectedHash }) {
    if (!slugOk(wing) || !slugOk(room) || !slugOk(page)) throw new Error('翼/室/页 slug 非法')
    const file = this.abs(path.join('wings', wing, 'rooms', room, 'pages', `${page}.md`))
    if (!exists(file)) throw new Error('页不存在')
    const current = readText(file)
    if (expectedHash && hashText(current) !== expectedHash) {
      const err = new Error('页已被其他写入改动，请刷新后再保存')
      err.code = 'stale'
      throw err
    }
    if (/\[\[|\]\]/.test(content)) throw new Error('页面不得包含 [[ 或 ]]（本插件以宫殿位置代替双链）')
    const { data, body } = parseMarkdown(current)
    const incoming = parseMarkdown(String(content).trimEnd() + '\n')
    if (incoming.data.type && incoming.data.type !== 'page') {
      throw new Error('保存内容必须保持 type: page 的 frontmatter')
    }
    const nextData = { ...data, ...incoming.data, type: 'page', updated: nowIso() }
    if (!nextData.title) nextData.title = page
    const raw = serializeMarkdown(nextData, incoming.body)
    writeTextAtomic(file, raw)
    this.refreshDoors()
    return { address: `${wing}/${room}/${page}`, hash: hashText(raw) }
  }

  readPage(wing, room, page) {
    const file = this.abs(path.join('wings', wing, 'rooms', room, 'pages', `${page}.md`))
    if (!exists(file)) return null
    const raw = readText(file)
    const { data, body } = parseMarkdown(raw)
    return { file, raw, data, body }
  }

  // ── corridors ────────────────────────────────────────────────────────────

  listCorridorDocs() {
    const dir = this.abs('corridors')
    return listFiles(dir, '.md').map((name) => {
      const slug = name.replace(/\.md$/, '')
      const file = path.join(dir, name)
      const raw = readText(file)
      const { data, body } = parseMarkdown(raw)
      const rooms = asArray(data.rooms)
        .map((ref) => normalizeRoomRef(ref))
        .filter(Boolean)
      return {
        slug,
        file,
        raw,
        data: {
          ...data,
          type: 'corridor',
          title: String(data.title || slug),
          summary: String(data.summary || ''),
          rooms,
        },
        body,
      }
    })
  }

  existsRoom(wing, room) {
    return isDir(this.abs(path.join('wings', wing, 'rooms', room)))
  }

  putCorridor({ slug, title, summary, rooms, notes = [] }) {
    if (!slugOk(slug)) throw new Error('廊道 slug 非法')
    if (!Array.isArray(rooms) || rooms.length < 2) throw new Error('廊道至少需要两间室')
    const refs = rooms.map((ref) => normalizeRoomRef(ref)).filter(Boolean)
    if (refs.length !== rooms.length) throw new Error('廊道 rooms 里有非法室地址')
    const lines = [`# 廊：${title || slug}`, '']
    if (summary) lines.push(`> ${summary}`, '')
    const noteArr = asArray(notes).map(String)
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i]
      const [wing, room] = ref.split('/')
      if (!this.existsRoom(wing, room)) throw new Error(`廊道引用了不存在的室：${ref}`)
      let roomTitle = room
      const door = this.abs(path.join('wings', wing, 'rooms', room, '_room.md'))
      if (exists(door)) {
        const { data } = parseMarkdown(readText(door))
        if (data.title) roomTitle = String(data.title)
      }
      lines.push(`${i + 1}. ${ref} — ${roomTitle}`)
      if (noteArr[i]) lines.push(`   - 引路：${noteArr[i]}`)
    }
    const data = { type: 'corridor', title: title || slug, summary: summary || '', updated: nowIso(), rooms: refs }
    writeTextAtomic(this.abs(path.join('corridors', `${slug}.md`)), serializeMarkdown(data, lines.join('\n') + '\n'))
    this.refreshDoors()
    return { address: `corridors/${slug}`, rooms: refs }
  }

  // ── listing / search docs ────────────────────────────────────────────────

  _roomMeta(wing, room) {
    const door = this.abs(path.join('wings', wing, 'rooms', room, '_room.md'))
    const { data } = parseMarkdown(readText(door))
    return cleanMeta(data, { ...ROOM_DOOR_DEFAULTS, title: room })
  }

  _wingMeta(wing) {
    const door = this.abs(path.join('wings', wing, '_wing.md'))
    const { data } = parseMarkdown(readText(door))
    return cleanMeta(data, { ...WING_DOOR_DEFAULTS, title: wing })
  }

  _roomPages(wing, room) {
    const dir = this.abs(path.join('wings', wing, 'rooms', room, 'pages'))
    return listFiles(dir, '.md').map((name) => {
      const slug = name.replace(/\.md$/, '')
      const raw = readText(path.join(dir, name))
      const { data, body } = parseMarkdown(raw)
      return {
        slug,
        title: String(data.title || slug),
        updated: String(data.updated || ''),
        sources: asArray(data.sources),
        keywords: asArray(data.keywords),
        status: String(data.status || 'active'),
        body,
        raw,
      }
    })
  }

  _roomDrawers(wing, room) {
    const dir = this.abs(path.join('wings', wing, 'rooms', room, 'drawers'))
    return listFiles(dir, '.md').map((name) => {
      const raw = readText(path.join(dir, name))
      const { data, body } = parseMarkdown(raw)
      return {
        id: String(data.id || name.replace(/\.md$/, '')),
        created: String(data.created || ''),
        filedAt: String(data.filed_at || ''),
        session: String(data.session || ''),
        turn: data.turn,
        body,
        raw,
      }
    })
  }

  collectDocs({ includeDrawers = false } = {}) {
    const docs = []
    for (const wing of listDirs(this.abs('wings'))) {
      for (const room of listDirs(this.abs(path.join('wings', wing, 'rooms')))) {
        if (!this.existsRoom(wing, room)) continue
        const meta = this._roomMeta(wing, room)
        docs.push({
          type: 'room',
          wing,
          room,
          address: `${wing}/${room}`,
          title: meta.title,
          summary: meta.summary,
          keywords: meta.keywords,
          cues: meta.cues,
          body: meta.summary,
          updated: meta.updated || '',
        })
        for (const page of this._roomPages(wing, room)) {
          docs.push({
            type: 'page',
            wing,
            room,
            page: page.slug,
            address: `${wing}/${room}/${page.slug}`,
            title: page.title,
            summary: '',
            keywords: page.keywords,
            cues: [],
            sources: page.sources,
            updated: page.updated,
            status: page.status,
            body: page.body,
          })
        }
        if (includeDrawers) {
          for (const drawer of this._roomDrawers(wing, room)) {
            docs.push({
              type: 'drawer',
              wing,
              room,
              id: drawer.id,
              address: drawer.id,
              title: `抽屉 ${drawer.id}`,
              summary: '',
              keywords: [],
              cues: [],
              created: drawer.created,
              filedAt: drawer.filedAt,
              body: drawer.body,
            })
          }
        }
      }
    }
    for (const corridor of this.listCorridorDocs()) {
      docs.push({
        type: 'corridor',
        slug: corridor.slug,
        address: `corridors/${corridor.slug}`,
        title: corridor.data.title,
        summary: corridor.data.summary,
        rooms: corridor.data.rooms,
        keywords: [],
        cues: [],
        updated: corridor.data.updated || '',
        body: corridor.body,
      })
    }
    if (includeDrawers) {
      for (const entry of this.listInboxEntries()) {
        docs.push({
          type: 'drawer',
          inbox: true,
          id: entry.id,
          address: entry.id,
          title: `抽屉 ${entry.id}（门厅）`,
          summary: '',
          keywords: [],
          cues: [],
          created: String(entry.data.created || ''),
          body: entry.body,
        })
      }
    }
    return docs
  }

  structure() {
    const inbox = this.listInboxEntries().map((e) => ({
      id: e.id,
      created: String(e.data.created || ''),
      session: String(e.data.session || ''),
      turn: e.data.turn,
      origin: String(e.data.origin || 'capture'),
    }))
    const corridors = this.listCorridorDocs().map((c) => ({
      slug: c.slug,
      title: c.data.title,
      summary: c.data.summary,
      rooms: c.data.rooms,
    }))
    const wings = []
    for (const wing of listDirs(this.abs('wings'))) {
      const wMeta = this._wingMeta(wing)
      const rooms = []
      for (const room of listDirs(this.abs(path.join('wings', wing, 'rooms')))) {
        if (!this.existsRoom(wing, room)) continue
        const meta = this._roomMeta(wing, room)
        rooms.push({
          slug: room,
          title: meta.title,
          summary: meta.summary,
          keywords: meta.keywords,
          cues: meta.cues,
          pages: this._roomPages(wing, room).map((p) => ({
            slug: p.slug,
            title: p.title,
            updated: p.updated,
            sources: p.sources,
            keywords: p.keywords,
          })),
          drawers: this._roomDrawers(wing, room).map((d) => ({
            id: d.id,
            created: d.created,
            filedAt: d.filedAt,
          })),
        })
      }
      wings.push({
        slug: wing,
        title: wMeta.title,
        summary: wMeta.summary,
        rooms,
      })
    }
    return { inbox, wings, corridors }
  }

  // ── generated doors ──────────────────────────────────────────────────────

  refreshDoors() {
    if (!this.exists()) return
    const corridors = this.listCorridorDocs().map((c) => ({
      slug: c.slug,
      title: c.data.title,
      summary: c.data.summary,
      rooms: c.data.rooms,
    }))
    const wings = []
    for (const wing of listDirs(this.abs('wings'))) {
      const wMeta = this._readOrInit(`wings/${wing}/_wing.md`, { ...WING_DOOR_DEFAULTS, title: wing })
      const rooms = []
      for (const room of listDirs(this.abs(path.join('wings', wing, 'rooms')))) {
        ensureDir(this.abs(path.join('wings', wing, 'rooms', room, 'pages')))
        ensureDir(this.abs(path.join('wings', wing, 'rooms', room, 'drawers')))
        const meta = this._readOrInit(`wings/${wing}/rooms/${room}/_room.md`, {
          ...ROOM_DOOR_DEFAULTS,
          title: room,
        })
        rooms.push({
          slug: room,
          meta,
          pages: this._roomPages(wing, room),
          drawers: this._roomDrawers(wing, room),
        })
      }
      wings.push({ slug: wing, meta: wMeta, rooms })
    }
    const titleOf = new Map()
    for (const w of wings) for (const r of w.rooms) titleOf.set(`${w.slug}/${r.slug}`, r.meta.title)

    for (const w of wings) {
      for (const r of w.rooms) {
        const addr = `${w.slug}/${r.slug}`
        const myCorridors = corridors.filter((c) => c.rooms.includes(addr))
        const neighbors = []
        for (const c of myCorridors) {
          for (const other of c.rooms) {
            if (other === addr) continue
            neighbors.push({
              address: other,
              title: titleOf.get(other) || other,
              corridor: c.title,
              corridorSlug: c.slug,
            })
          }
        }
        const lines = [`# 室：${r.meta.title}`, '']
        if (r.meta.summary) lines.push(`> ${r.meta.summary}`, '')
        lines.push('## 引路')
        if (r.meta.cues.length) for (const cue of r.meta.cues) lines.push(`- ${cue}`)
        else lines.push('（还没有引路句）')
        lines.push('', '## 页')
        if (r.pages.length) {
          for (const p of r.pages) {
            lines.push(
              `- ${p.title}（pages/${p.slug}.md）${p.keywords.length ? ` — 关键词：${p.keywords.join('、')}` : ''}`,
            )
          }
        } else lines.push('（空）')
        lines.push('', '## 抽屉')
        if (r.drawers.length) {
          for (const d of r.drawers) lines.push(`- ${d.id}（drawers/${d.id}.md）${d.created ? ` — ${d.created}` : ''}`)
        } else lines.push('（空）')
        lines.push('', '## 廊道')
        if (myCorridors.length) {
          for (const c of myCorridors) {
            lines.push(`- ${c.title}（corridors/${c.slug}.md）`)
            for (const n of neighbors.filter((x) => x.corridorSlug === c.slug)) {
              lines.push(`  - 邻室：${n.title}（${n.address}）`)
            }
          }
        } else lines.push('（还没有廊道）')
        this._writeDoor(`wings/${w.slug}/rooms/${r.slug}/_room.md`, r.meta, lines.join('\n') + '\n')
      }
    }

    for (const w of wings) {
      const lines = [`# 翼：${w.meta.title}`, '']
      if (w.meta.summary) lines.push(`> ${w.meta.summary}`, '')
      lines.push('## 室')
      if (w.rooms.length) {
        for (const r of w.rooms) {
          lines.push(`- ${r.meta.title}（rooms/${r.slug}/_room.md）${r.meta.summary ? ` — ${r.meta.summary}` : ''}`)
        }
      } else lines.push('（空）')
      const myCorridors = corridors.filter((c) => c.rooms.some((ref) => ref.startsWith(`${w.slug}/`)))
      lines.push('', '## 廊道')
      if (myCorridors.length) {
        for (const c of myCorridors) lines.push(`- ${c.title}（corridors/${c.slug}.md）`)
      } else lines.push('（空）')
      this._writeDoor(`wings/${w.slug}/_wing.md`, w.meta, lines.join('\n') + '\n')
    }

    // inbox door
    const inboxMeta = this._readOrInit('inbox/_room.md', {
      ...ROOM_DOOR_DEFAULTS,
      title: '门厅',
      summary: '待归档的原文抽屉（临时暂存）',
    })
    const inboxEntries = this.listInboxEntries()
    const inboxLines = [`# 门厅：${inboxMeta.title}`, '', `> ${inboxMeta.summary}`, '', '## 待归档抽屉']
    if (inboxEntries.length) {
      for (const e of inboxEntries) inboxLines.push(`- ${e.id}（drawers/${e.id}.md）${e.data.created ? ` — ${e.data.created}` : ''}`)
    } else inboxLines.push('（空）')
    this._writeDoor('inbox/_room.md', inboxMeta, inboxLines.join('\n') + '\n')

    // palace map
    const mapLines = [`# ${this.title} · 记忆宫殿`, '', '> 位置即关系：同室、同廊、同翼。没有 [[双链]]，也没有反链。', '']
    mapLines.push('## 翼')
    if (wings.length) {
      for (const w of wings) mapLines.push(`- ${w.meta.title}（wings/${w.slug}/_wing.md）${w.meta.summary ? ` — ${w.meta.summary}` : ''}`)
    } else mapLines.push('（空）')
    mapLines.push('', '## 廊道')
    if (corridors.length) {
      for (const c of corridors) mapLines.push(`- ${c.title}（corridors/${c.slug}.md）：${c.rooms.join(' → ')}`)
    } else mapLines.push('（空）')
    writeTextAtomic(
      this.abs('palace.md'),
      serializeMarkdown({ type: 'palace', title: this.title, updated: nowIso() }, mapLines.join('\n') + '\n'),
    )
  }

  appendLog(message) {
    ensureDir(this.abs('log'))
    const file = this.abs(path.join('log', `${monthStamp()}.md`))
    if (!exists(file)) writeTextAtomic(file, `# 馆务日志 ${monthStamp()}\n\n`)
    const line = `- ${nowIso()} ${String(message).replace(/\s+/g, ' ').trim()}\n`
    fs.appendFileSync(file, line, 'utf8')
  }

  // ── lint ─────────────────────────────────────────────────────────────────

  lint() {
    const issues = []
    const add = (level, code, message, address = '') => issues.push({ level, code, message, address })
    const inbox = this.listInboxEntries()
    for (const e of inbox) {
      const created = Date.parse(String(e.data.created || ''))
      if (Number.isFinite(created) && Date.now() - created > 24 * 3600 * 1000) {
        add('warn', 'inbox-stale', `抽屉 ${e.id} 在门厅停留超过 24 小时`, 'inbox')
      }
    }
    const drawerSeen = new Map()
    const registerDrawer = (id, where) => {
      if (drawerSeen.has(id)) add('error', 'duplicate-drawer', `抽屉 id 重复：${id}（${where} 与 ${drawerSeen.get(id)}）`, id)
      else drawerSeen.set(id, where)
    }
    for (const e of inbox) registerDrawer(e.id, 'inbox')
    const roomTitles = new Map()
    for (const wing of listDirs(this.abs('wings'))) {
      for (const room of listDirs(this.abs(path.join('wings', wing, 'rooms')))) {
        if (!this.existsRoom(wing, room)) continue
        const meta = this._roomMeta(wing, room)
        const doorFile = this.abs(path.join('wings', wing, 'rooms', room, '_room.md'))
        if (!exists(doorFile)) add('warn', 'room-door-missing', `室 ${wing}/${room} 缺少室门`, `${wing}/${room}`)
        if (!meta.title) add('warn', 'room-title-missing', `室 ${wing}/${room} 缺少标题`, `${wing}/${room}`)
        if (meta.title) {
          if (!roomTitles.has(meta.title)) roomTitles.set(meta.title, new Set())
          roomTitles.get(meta.title).add(`${wing}/${room}`)
        }
        const pages = this._roomPages(wing, room)
        const drawers = this._roomDrawers(wing, room)
        if (pages.length === 0 && drawers.length === 0) add('info', 'room-empty', `室 ${wing}/${room} 是空的`, `${wing}/${room}`)
        for (const d of drawers) registerDrawer(d.id, `${wing}/${room}`)
        for (const p of pages) {
          const addr = `${wing}/${room}/${p.slug}`
          if (!p.sources.length) add('warn', 'page-no-sources', `页 ${addr} 没有 sources`, addr)
          for (const s of p.sources) {
            if (!this.drawerExists(String(s))) add('error', 'source-missing', `页 ${addr} 的来源抽屉不存在：${s}`, addr)
          }
          if (/\[\[|\]\]/.test(p.body)) add('error', 'double-link', `页 ${addr} 含有 [[双链]] 写法`, addr)
          if (/\[\[|\]\]/.test(p.raw)) add('error', 'double-link', `页 ${addr} 文件含有 [[ 或 ]]`, addr)
        }
      }
    }
    for (const [title, addrs] of roomTitles) {
      if (title && addrs.size > 1) add('warn', 'duplicate-room-title', `多个室使用了相同的标题「${title}」：${[...addrs].join('、')}`)
    }
    for (const c of this.listCorridorDocs()) {
      if (/\[\[|\]\]/.test(c.body)) add('error', 'double-link', `廊道 corridors/${c.slug} 含有 [[ 或 ]]`, `corridors/${c.slug}`)
      if (c.data.rooms.length < 2) add('error', 'corridor-short', `廊道 corridors/${c.slug} 少于两间室`, `corridors/${c.slug}`)
      for (const ref of c.data.rooms) {
        const [wing, room] = ref.split('/')
        if (!this.existsRoom(wing, room)) add('error', 'corridor-room-missing', `廊道 corridors/${c.slug} 引用了不存在的室：${ref}`, `corridors/${c.slug}`)
      }
    }
    for (const e of inbox) {
      if (/\[\[|\]\]/.test(e.body)) add('warn', 'double-link', `门厅抽屉 ${e.id} 正文含有 [[ 或 ]]（原文保留，仅提示）`, 'inbox')
    }
    return issues
  }
}
