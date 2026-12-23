import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

export function exists(p) {
  try {
    return fs.existsSync(p)
  } catch {
    return false
  }
}

export function isDir(p) {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

export function readText(file, fallback = '') {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return fallback
  }
}

export function writeTextAtomic(file, text) {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(tmp, text, 'utf8')
  fs.renameSync(tmp, file)
}

export function removeFile(file) {
  try {
    fs.rmSync(file, { force: true })
  } catch {
    // ignore
  }
}

export function listDirs(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

export function listFiles(dir, ext = '') {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && (!ext || entry.name.endsWith(ext)))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

export function slugOk(slug) {
  return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)
}

export function toSlug(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function makeSlug(text, fallbackPrefix = 'x') {
  const slug = toSlug(text)
  if (slug) return slug
  return `${fallbackPrefix}-${crypto.createHash('sha1').update(String(text ?? '')).digest('hex').slice(0, 8)}`
}

export function expandHome(p) {
  const s = String(p ?? '').trim()
  if (s === '~') return os.homedir()
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(os.homedir(), s.slice(2))
  return s
}

export function nowIso() {
  return new Date().toISOString()
}

export function compactDate(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}${m}${day}`
}

export function monthStamp(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function dateHeading(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function hashText(text) {
  return crypto.createHash('sha256').update(String(text ?? '')).digest('hex')
}

export function shortSession(id) {
  const s = String(id ?? '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  return s.slice(0, 8) || 'sess'
}

export function randomHex(bytes = 3) {
  return crypto.randomBytes(bytes).toString('hex')
}

export function safeFileStamp(d = new Date()) {
  return d.toISOString().replace(/[:.]/g, '-')
}

/**
 * Parse a Markdown file with a restricted YAML-like frontmatter.
 * Only simple scalar keys and inline JSON arrays / block "- item" lists are supported.
 */
export function parseMarkdown(text) {
  const raw = String(text ?? '')
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)
  if (!match) return { data: {}, body: raw }
  const data = {}
  let listKey = null
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue
    const item = /^\s+-\s+(.*)$/.exec(line)
    if (item && listKey) {
      if (!Array.isArray(data[listKey])) data[listKey] = []
      data[listKey].push(parseScalar(item[1]))
      continue
    }
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (!kv) {
      listKey = null
      continue
    }
    const key = kv[1]
    const rawValue = kv[2].trim()
    if (rawValue === '') {
      data[key] = ''
      listKey = key
    } else {
      data[key] = parseScalar(rawValue)
      listKey = null
    }
  }
  return { data, body: raw.slice(match[0].length) }
}

function parseScalar(raw) {
  const s = String(raw).trim()
  if (s.startsWith('[') || s.startsWith('{') || s.startsWith('"')) {
    try {
      return JSON.parse(s)
    } catch {
      return s
    }
  }
  if (s === 'true') return true
  if (s === 'false') return false
  if (s !== '' && /^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  return s
}

function scalarOut(value) {
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value) || (value && typeof value === 'object')) return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return '""'
}

export function serializeMarkdown(data, body = '') {
  const lines = ['---']
  for (const [key, value] of Object.entries(data ?? {})) {
    if (value === undefined) continue
    if (value === null) {
      lines.push(`${key}: ""`)
      continue
    }
    lines.push(`${key}: ${scalarOut(value)}`)
  }
  lines.push('---', '')
  let out = lines.join('\n')
  if (body) {
    out += String(body)
    if (!out.endsWith('\n')) out += '\n'
  }
  return out
}

export function textLength(value) {
  return typeof value === 'string' ? value.length : JSON.stringify(value ?? '').length
}

export function truncate(text, maxChars, marker = '…（已截断）') {
  const s = String(text ?? '')
  if (s.length <= maxChars) return s
  return s.slice(0, Math.max(0, maxChars - marker.length)) + marker
}

/**
 * Extract plain text from DSH message content blocks. Images/files become short placeholders;
 * reasoning blocks are intentionally excluded from captured drawers.
 */
export function blocksText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'text') parts.push(String(block.text ?? ''))
    else if (block.type === 'image') {
      const name = block.attachment?.name
      parts.push(name ? `〔图片：${name}〕` : '〔图片〕')
    } else if (block.type === 'file') {
      const name = block.attachment?.name
      parts.push(name ? `〔附件：${name}〕` : '〔附件〕')
    }
  }
  return parts.join('\n')
}

export function asArray(value, map = (x) => String(x)) {
  if (!Array.isArray(value)) return []
  return value.filter((item) => item !== null && item !== undefined).map(map)
}

export function quote(text) {
  return JSON.stringify(String(text ?? ''))
}
