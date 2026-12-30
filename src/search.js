const FIELD_WEIGHTS = { title: 4, keywords: 5, cues: 3, summary: 2, body: 1 }

export function tokenize(text) {
  const tokens = new Set()
  if (!text) return tokens
  const s = String(text).toLowerCase()
  for (const match of s.matchAll(/[\u3400-\u9fff]+/g)) {
    const run = match[0]
    if (run.length === 1) tokens.add(run)
    for (let i = 0; i < run.length - 1; i++) tokens.add(run.slice(i, i + 2))
  }
  for (const match of s.matchAll(/[a-z0-9][a-z0-9_-]*/g)) {
    if (match[0].length >= 2) tokens.add(match[0])
  }
  return tokens
}

// Memoize field tokenization so repeated queries do not re-tokenize the whole palace.
const tokenCache = new Map()
const TOKEN_CACHE_LIMIT = 4096

function tokenizeCached(text) {
  const key = String(text)
  const hit = tokenCache.get(key)
  if (hit) return hit
  const tokens = tokenize(key)
  if (tokenCache.size >= TOKEN_CACHE_LIMIT) tokenCache.clear()
  tokenCache.set(key, tokens)
  return tokens
}

export function clearSearchCache() {
  tokenCache.clear()
}

function fieldText(value) {
  if (Array.isArray(value)) return value.join(' ')
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

export function scoreDoc(tokens, doc) {
  if (!tokens || tokens.size === 0) return { score: 0, matched: 0, nonBody: 0 }
  let score = 0
  let matched = 0
  let nonBody = 0
  for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
    const text = fieldText(doc?.[field])
    if (!text) continue
    const fieldTokens = tokenizeCached(text)
    let lowerText = null
    let hits = 0
    for (const token of tokens) {
      if (fieldTokens.has(token)) {
        hits += 1
        matched += 1
      } else if (/^[\u3400-\u9fff]$/.test(token)) {
        if (lowerText === null) lowerText = String(text).toLowerCase()
        if (lowerText.includes(token)) {
          hits += 1
          matched += 1
        }
      }
    }
    const contribution = hits * weight
    score += contribution
    if (field !== 'body') nonBody += contribution
  }
  return { score, matched, nonBody }
}

export function excerpt(text, tokens, maxChars = 600) {
  const s = String(text ?? '')
  if (maxChars <= 0) return ''
  if (s.length <= maxChars) return s
  const lower = s.toLowerCase()
  let pos = -1
  for (const token of tokens || []) {
    const idx = lower.indexOf(token)
    if (idx !== -1 && (pos === -1 || idx < pos)) pos = idx
  }
  const start = pos === -1 ? 0 : Math.max(0, pos - 40)
  const head = start > 0 ? '…' : ''
  const end = Math.min(s.length, start + Math.max(1, maxChars - head.length - 1))
  const tail = end < s.length ? '…' : ''
  return head + s.slice(start, end) + tail
}

export function snippet(text, tokens, maxChars = 180) {
  return excerpt(text, tokens, maxChars).replace(/\s+/g, ' ').trim()
}

export function searchDocs(docs, query, options = {}) {
  const { limit = 8, types = null } = options
  const tokens = tokenize(query)
  if (tokens.size === 0) return { tokens, hits: [] }
  const hits = []
  for (const doc of docs) {
    if (types && !types.includes(doc.type)) continue
    const { score } = scoreDoc(tokens, doc)
    if (score > 0) hits.push({ doc, score })
  }
  hits.sort((a, b) => b.score - a.score)
  return { tokens, hits: hits.slice(0, limit) }
}
