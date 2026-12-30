import crypto from 'node:crypto'
import { slugOk } from './util.js'

/**
 * Pure user-profile logic: address normalization, sectioned merging and the
 * compact source drawers that keep the user palace's lint clean.
 *
 * Lives outside engine.js so node:test can exercise the merge rules directly
 * (dedupe, same-section merging, truncation) without a Cordis context.
 */

/** Canonical section skeleton. Empty sections are omitted from the page. */
export const PROFILE_SECTIONS = [
  '身份与背景',
  '偏好',
  '禁忌与不喜',
  '工作方式与习惯',
  '工具与环境',
  '目标与计划',
  '近期关注',
]

/** Section used when the model sends bullets without a `## 标题`. */
export const PROFILE_FALLBACK_SECTION = '其他要点'

/** Configured default profile page address (wing/room → page named after the room). */
export const DEFAULT_PROFILE_ADDRESS = 'profile/portrait'

/** One note_user call may not exceed this many characters. */
export const USER_PROFILE_NOTE_MAX_CHARS = 6000

/** The profile page is truncated (oldest bullets first) beyond this size. */
export const PROFILE_PAGE_MAX_CHARS = 20000

/** note_user may be called at most this many times per compile run. */
export const USER_PROFILE_MAX_CALLS = 6

/** Default page title when neither the page nor the call provides one. */
export const PROFILE_PAGE_TITLE = '用户画像'

/**
 * Structural names that must never become a wing or room slug.
 *
 * They sit next to (or shadow) the palace's own directories and door-list files:
 * a wing named `drawers` would create `wings/drawers/rooms/…`, and a door list
 * printed as `drawers/<id>.md` would then be ambiguous with a real room address.
 * `schema` covers the SCHEMA.md file form.
 */
export const RESERVED_PROFILE_SLUGS = new Set([
  'inbox',
  'wings',
  'corridors',
  'history',
  'log',
  'palace',
  'drawers',
  'pages',
  'schema',
])

/**
 * Reserved-name test: case-insensitive and tolerant of the `*.md` door-list
 * form, so `SCHEMA` and `palace.md` are refused too.
 */
export function isReservedProfileSlug(value) {
  const bare = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.md$/, '')
  return RESERVED_PROFILE_SLUGS.has(bare)
}

const LIST_MARKER = /^(?:[-*+]|\d+[.)])\s+/

/** Collapse whitespace so "  先给结论 " and "先给结论" dedupe together. */
export function normalizeItemText(line) {
  return String(line ?? '')
    .replace(LIST_MARKER, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Split a profile body into its page title/preamble and `## 小节` sections.
 * Anything before the first `## ` heading is kept verbatim as the preamble.
 */
export function parseProfileSections(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/)
  const preamble = []
  const sections = []
  let current = null
  for (const raw of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(raw)
    if (heading) {
      current = { title: heading[1].trim(), items: [] }
      sections.push(current)
      continue
    }
    if (current === null) {
      const text = raw.trim()
      if (text) preamble.push(text)
      continue
    }
    const text = normalizeItemText(raw)
    if (text) current.items.push(text)
  }
  return { preamble, sections }
}

/** Order sections by the canonical skeleton, then by first appearance. */
function orderSections(titles) {
  const known = PROFILE_SECTIONS.filter((name) => titles.includes(name))
  const extra = titles.filter((name) => !PROFILE_SECTIONS.includes(name))
  return [...known, ...extra]
}

function renderProfile(preamble, sections) {
  const lines = []
  for (const line of preamble) lines.push(line)
  if (preamble.length) lines.push('')
  for (const title of orderSections(sections.map((s) => s.title))) {
    const section = sections.find((s) => s.title === title)
    if (!section || section.items.length === 0) continue // empty sections are omitted
    lines.push(`## ${title}`, '')
    for (const item of section.items) lines.push(`- ${item}`)
    lines.push('')
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n')
}

/** Bullets the model sent without any `## 标题`. */
function unsectionedItems(markdown) {
  const items = []
  for (const raw of String(markdown ?? '').split(/\r?\n/)) {
    if (/^#{1,6}\s+/.test(raw)) continue
    const text = normalizeItemText(raw)
    if (text) items.push(text)
  }
  return items
}

/** Skeleton template, handy for a brand-new profile page and for tests. */
export function buildProfileSkeleton(title = PROFILE_PAGE_TITLE) {
  const lines = [`# ${title}`, '']
  for (const name of PROFILE_SECTIONS) lines.push(`## ${name}`, '')
  return lines.join('\n').trimEnd()
}

/**
 * Merge incoming bullets into an existing profile body.
 *
 * Rules: sections merge by title, bullets dedupe per section (whitespace and
 * list markers ignored), old bullets are kept and new ones appended, sections
 * follow the canonical skeleton order, empty sections are omitted. When the
 * result exceeds `maxChars`, the OLDEST bullets are dropped first (newest
 * knowledge survives) and the count is reported for logging.
 *
 * @returns {{body: string, added: number, total: number, dropped: number, sections: string[]}}
 */
export function mergeProfile(existingBody, incomingMarkdown, options = {}) {
  const maxChars = Number.isFinite(Number(options.maxChars)) && Number(options.maxChars) > 0
    ? Math.floor(Number(options.maxChars))
    : PROFILE_PAGE_MAX_CHARS
  const parsed = parseProfileSections(existingBody)
  const sections = parsed.sections.map((s) => ({ title: s.title, items: [...s.items] }))
  const preamble = [...parsed.preamble]

  let incoming = parseProfileSections(incomingMarkdown).sections
  if (!incoming.length) {
    const loose = unsectionedItems(incomingMarkdown)
    if (loose.length) incoming = [{ title: PROFILE_FALLBACK_SECTION, items: loose }]
  }

  let added = 0
  for (const source of incoming) {
    let target = sections.find((s) => s.title === source.title)
    if (!target) {
      target = { title: source.title, items: [] }
      sections.push(target)
    }
    const seen = new Set(target.items)
    for (const item of source.items) {
      if (!item || seen.has(item)) continue
      seen.add(item)
      target.items.push(item)
      added += 1
    }
  }

  let body = renderProfile(preamble, sections)
  let dropped = 0
  // Truncate oldest-first: every section's first bullet is its oldest one.
  while (body.length > maxChars) {
    let victim = null
    for (const section of sections) {
      if (!section.items.length) continue
      if (victim === null || section.items.length > victim.items.length) victim = section
    }
    if (!victim || !victim.items.length) break
    victim.items.shift()
    dropped += 1
    body = renderProfile(preamble, sections)
  }

  const total = sections.reduce((sum, s) => sum + s.items.length, 0)
  return { body, added, total, dropped, sections: orderSections(sections.filter((s) => s.items.length).map((s) => s.title)) }
}

/**
 * Normalize a configured/called profile address to `翼/室/页`.
 *
 * Two segments (`profile/portrait`, the shipped default) name the wing and the
 * room; the page then carries the room's own slug, so the default resolves to
 * `profile/portrait/portrait`. Three segments are taken literally.
 */
export function normalizeProfileAddress(value) {
  const raw = String(value ?? '').trim().replace(/^(?:user|work):/, '')
  if (!raw) return { ok: false, error: '画像地址不能为空' }
  const parts = raw.split('/').filter(Boolean)
  if (parts.length !== 2 && parts.length !== 3) {
    return { ok: false, error: `画像地址应为「翼/室」或「翼/室/页」：${raw}` }
  }
  const [wing, room] = parts
  // Reserved names first: they are reported as such even when their casing would
  // already fail the slug rule (e.g. `SCHEMA`), which reads better than "slug 非法".
  if (isReservedProfileSlug(wing)) return { ok: false, error: `画像翼不能使用保留名：${wing}` }
  if (isReservedProfileSlug(room)) return { ok: false, error: `画像室不能使用保留名：${room}` }
  if (!slugOk(wing)) return { ok: false, error: `画像翼 slug 非法：${wing}` }
  if (!slugOk(room)) return { ok: false, error: `画像室 slug 非法：${room}` }
  const page = parts.length === 3 ? parts[2] : room
  if (!slugOk(page)) return { ok: false, error: `画像页 slug 非法：${page}` }
  return { ok: true, wing, room, page, address: `${wing}/${room}/${page}` }
}

/** Stable id for the compact source drawer of one (work palace, drawer set) pair. */
export function profileSourceDrawerId(workRoot, drawerIds) {
  const ids = Array.from(new Set((drawerIds || []).map(String).filter(Boolean))).sort()
  const digest = crypto.createHash('sha1').update(`${String(workRoot ?? '')}|${ids.join(',')}`).digest('hex')
  return `p-${digest.slice(0, 12)}`
}

/** Body of the compact source drawer: references only, never the conversation text. */
export function buildProfileSourceBody({ workRoot = '', drawerIds = [] } = {}) {
  const ids = Array.from(new Set((drawerIds || []).map(String).filter(Boolean))).sort()
  const lines = [
    '# 用户画像来源',
    '',
    '本抽屉只记录画像要点的溯源引用，不含对话原文；原文仍留在对应工作区宫。',
    '',
  ]
  if (workRoot) lines.push(`- 工作区宫：${workRoot}`)
  for (const id of ids) lines.push(`- 工作区宫抽屉：${id}`)
  return `${lines.join('\n')}\n`
}

/**
 * Consume one slot of the per-run note_user quota.
 * @returns {boolean} true when the call is allowed.
 */
export function takeNoteUserQuota(state, max = USER_PROFILE_MAX_CALLS) {
  if (!state || typeof state !== 'object') return false
  const used = Number(state.noteUserCalls) || 0
  if (used >= max) return false
  state.noteUserCalls = used + 1
  return true
}
