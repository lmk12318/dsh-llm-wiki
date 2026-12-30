import { slugOk } from './util.js'

const DRAWER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export function isDrawerId(value) {
  return typeof value === 'string' && /^[dmp]-[A-Za-z0-9][A-Za-z0-9._-]{0,125}$/.test(value)
}

export function checkSegment(seg) {
  if (typeof seg !== 'string' || seg.length === 0 || seg.length > 128) throw new Error('非法地址段')
  if (seg === '.' || seg === '..' || seg.includes('\\') || seg.includes('\0')) throw new Error('非法地址段')
  return seg
}

/**
 * Parse an address:
 *   user:<wing>/<room>/<page>
 *   work:<wing>/<room>
 *   inbox
 *   corridors/<slug>
 *   d-... (drawer id shorthand)
 * Returns { palace, segments, drawerId }.
 */
export function parseAddress(input) {
  const s = String(input ?? '').trim()
  if (!s) return { palace: null, segments: [], drawerId: null }
  if (isDrawerId(s)) return { palace: null, segments: [], drawerId: s }
  let palace = null
  let rest = s
  const pref = /^(user|work):(.*)$/.exec(s)
  if (pref) {
    palace = pref[1]
    rest = pref[2]
  }
  if (isDrawerId(rest)) return { palace, segments: [], drawerId: rest }
  const rawSegments = rest
    .split('/')
    .filter((part) => part !== '')
    .map(checkSegment)
  if (rawSegments[0] === 'wings' ? rawSegments.length > 6 : rawSegments.length > 4) throw new Error('地址层级过深')
  const stripMd = (seg) => (seg.endsWith('.md') ? seg.slice(0, -3) : seg)
  const drawerOrThrow = (raw) => {
    const id = stripMd(raw)
    if (!DRAWER_ID_RE.test(id)) throw new Error('抽屉 id 非法')
    return id
  }
  const pageOrThrow = (raw) => {
    const slug = stripMd(raw)
    if (!slugOk(slug) || isDrawerId(slug)) throw new Error('页 slug 非法')
    return slug
  }

  let segments = rawSegments
  // Accept filesystem-style door paths (wings/w/_wing.md, wings/w/rooms/r/_room.md, ...),
  // relative door list paths (pages/foo.md, drawers/d-xxx.md), and canonical addresses.
  if (segments[0] === 'wings') {
    if (segments.length === 3 && stripMd(segments[2]) === '_wing') {
      segments = [segments[1]]
    } else if (segments.length === 5 && segments[2] === 'rooms' && stripMd(segments[4]) === '_room') {
      segments = [segments[1], segments[3]]
    } else if (segments.length === 6 && segments[2] === 'rooms' && segments[4] === 'pages') {
      return { palace, segments: [segments[1], segments[3], pageOrThrow(segments[5])], drawerId: null }
    } else if (segments.length === 6 && segments[2] === 'rooms' && segments[4] === 'drawers') {
      return { palace, segments: [segments[1], segments[3], 'drawers', drawerOrThrow(segments[5])], drawerId: null }
    } else {
      throw new Error('地址路径非法')
    }
  }
  if (segments.length === 1 && segments[0] === 'palace.md') return { palace, segments: [], drawerId: null }

  if (segments[0] === 'inbox') {
    if (segments.length === 3 && segments[1] === 'drawers') {
      return { palace, segments: [], drawerId: drawerOrThrow(segments[2]) }
    }
    if (segments.length === 2 && stripMd(segments[1]) === '_room') {
      return { palace, segments: ['inbox'], drawerId: null }
    }
    if (segments.length !== 1) throw new Error('inbox 只能作为门厅地址使用')
    return { palace, segments, drawerId: null }
  }
  if (segments[0] === 'corridors') {
    if (segments.length === 1) return { palace, segments, drawerId: null }
    if (segments.length === 2 && slugOk(stripMd(segments[1]))) {
      return { palace, segments: ['corridors', stripMd(segments[1])], drawerId: null }
    }
    throw new Error('廊道地址非法')
  }
  // Only the literal `.md` door-list forms are special-cased at 2 segments:
  // a real room slug can never contain a dot, so `pages/foo.md` never collides
  // with a room address like `pages/foo` (wing "pages", room "foo").
  if (segments.length === 2 && segments[0] === 'drawers' && segments[1].endsWith('.md')) {
    return { palace, segments: [], drawerId: drawerOrThrow(segments[1]) }
  }
  if (segments.length === 2 && segments[0] === 'pages' && segments[1].endsWith('.md')) {
    const slug = pageOrThrow(segments[1])
    return { palace, segments: ['pages', `${slug}.md`], drawerId: null }
  }
  if (segments.length >= 1 && !slugOk(segments[0])) throw new Error('翼 slug 非法')
  if (segments.length >= 2 && !slugOk(segments[1])) throw new Error('室 slug 非法')
  if (segments.length === 3) {
    if (segments[2].endsWith('.md')) {
      return { palace, segments: [segments[0], segments[1], pageOrThrow(segments[2])], drawerId: null }
    }
    if (!slugOk(segments[2]) || isDrawerId(segments[2])) throw new Error('页 slug 非法')
  }
  if (segments.length === 4) {
    if (segments[2] === 'pages') {
      return { palace, segments: [segments[0], segments[1], pageOrThrow(segments[3])], drawerId: null }
    }
    if (segments[2] === 'drawers') {
      return { palace, segments: [segments[0], segments[1], 'drawers', drawerOrThrow(segments[3])], drawerId: null }
    }
    throw new Error('地址层级非法')
  }
  return { palace, segments, drawerId: null }
}

/** Accept "work:w/r", "user:w/r", or bare "w/r" and return canonical "w/r". */
export function normalizeRoomRef(value) {
  if (typeof value !== 'string') return null
  const s = value.trim().replace(/^(user|work):/, '')
  const parts = s.split('/').filter(Boolean)
  if (parts.length !== 2) return null
  if (!slugOk(parts[0]) || !slugOk(parts[1])) return null
  return `${parts[0]}/${parts[1]}`
}
