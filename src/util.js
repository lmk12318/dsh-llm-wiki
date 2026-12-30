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

/** Read only the first `maxBytes` of a text file (enough for frontmatter metadata). */
export function readHeadText(file, maxBytes = 65536) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const buf = Buffer.alloc(maxBytes)
    let total = 0
    while (total < maxBytes) {
      const n = fs.readSync(fd, buf, total, maxBytes - total, total)
      if (!n) break
      total += n
    }
    return buf.toString('utf8', 0, total)
  } catch {
    return ''
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // ignore
      }
    }
  }
}

/** A validation error that should surface as HTTP 400. */
export function badRequest(message) {
  const err = new Error(message)
  err.code = 'bad-request'
  err.status = 400
  return err
}

export function writeTextAtomic(file, text) {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  try {
    fs.writeFileSync(tmp, text, 'utf8')
    fs.renameSync(tmp, file)
  } catch (err) {
    try {
      fs.unlinkSync(tmp)
    } catch {
      // best-effort cleanup; the original error matters more
    }
    throw err
  }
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
 * Supported: simple scalar keys, JSON flow arrays (`["a"]`), single-quoted flow
 * arrays (`['a', 'b']`), and block "- item" lists (with or without indentation).
 * Malformed flow arrays throw instead of being silently coerced to strings/[].
 */
export function parseMarkdown(text) {
  const raw = String(text ?? '')
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)
  if (!match) return { data: {}, body: raw }
  const data = {}
  let listKey = null
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue
    const item = /^\s*-\s+(.*)$/.exec(line)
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

function parseQuotedString(s, quote) {
  if (quote === '"') return JSON.parse(s)
  // YAML single-quoted scalar: '' escapes a single quote.
  const inner = s.slice(1, -1).replace(/''/g, "'")
  return inner
}

function parseFlowArray(s) {
  const trimmed = s.trim()
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    throw new Error(`无法解析 frontmatter 数组：${s.slice(0, 80)}`)
  }
  // Fast path: standard JSON (what serializeMarkdown writes).
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // fall through to YAML flow parsing
  }
  const inner = trimmed.slice(1, -1).trim()
  if (inner === '') return []
  const items = []
  let cur = ''
  let quote = null
  let depth = 0
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (quote) {
      cur += ch
      if (ch === quote) {
        if (quote === "'" && inner[i + 1] === "'") {
          cur += inner[++i]
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
      continue
    }
    if (ch === '[' || ch === '{') depth += 1
    else if (ch === ']' || ch === '}') depth -= 1
    if (ch === ',' && depth === 0) {
      items.push(parseScalar(cur))
      cur = ''
      continue
    }
    cur += ch
  }
  if (quote !== null || depth !== 0) {
    throw new Error(`无法解析 frontmatter 数组：${s.slice(0, 80)}`)
  }
  if (cur.trim() !== '') items.push(parseScalar(cur))
  return items
}

function parseScalar(raw) {
  const s = String(raw).trim()
  if (s === '') return ''
  if (s.startsWith('[')) return parseFlowArray(s)
  if (s.startsWith('{')) {
    try {
      return JSON.parse(s)
    } catch {
      throw new Error(`无法解析 frontmatter 对象：${s.slice(0, 80)}`)
    }
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s)
    } catch {
      throw new Error(`无法解析 frontmatter 字符串：${s.slice(0, 80)}`)
    }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return parseQuotedString(s, "'")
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
  const n = Number(maxChars)
  const max = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
  if (s.length <= max) return s
  if (max === 0) return ''
  if (max < marker.length) return marker.slice(0, max)
  return s.slice(0, max - marker.length) + marker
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
  if (value === null || value === undefined) return []
  // A manual YAML edit may write a single scalar where a list is expected; keep it
  // as a one-item list instead of silently dropping it.
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const s = String(value)
    return s === '' ? [] : [map(s)]
  }
  if (!Array.isArray(value)) return []
  return value.filter((item) => item !== null && item !== undefined).map(map)
}

export function quote(text) {
  return JSON.stringify(String(text ?? ''))
}
