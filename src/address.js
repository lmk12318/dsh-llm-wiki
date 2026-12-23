import { slugOk } from './util.js'

const DRAWER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export function isDrawerId(value) {
  return typeof value === 'string' && /^[dmp]-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)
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
  const segments = rest
    .split('/')
    .filter((part) => part !== '')
    .map(checkSegment)
  if (segments.length > 4) throw new Error('地址层级过深')
  if (segments[0] === 'inbox') {
    if (segments.length !== 1) throw new Error('inbox 只能作为门厅地址使用')
    return { palace, segments, drawerId: null }
  }
  if (segments[0] === 'corridors') {
    if (segments.length > 2 || (segments[1] && !slugOk(segments[1]))) throw new Error('廊道地址非法')
    return { palace, segments, drawerId: null }
  }
  if (segments.length >= 1 && !slugOk(segments[0])) throw new Error('翼 slug 非法')
  if (segments.length >= 2 && !slugOk(segments[1])) throw new Error('室 slug 非法')
  if (segments.length === 3) {
    if (!slugOk(segments[2]) && !DRAWER_ID_RE.test(segments[2])) throw new Error('页 slug 非法')
  }
  if (segments.length === 4) {
    if (segments[2] !== 'pages' && segments[2] !== 'drawers') throw new Error('地址层级非法')
    if (segments[2] === 'pages' && !slugOk(segments[3])) throw new Error('页 slug 非法')
    if (segments[2] === 'drawers' && !DRAWER_ID_RE.test(segments[3])) throw new Error('抽屉 id 非法')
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