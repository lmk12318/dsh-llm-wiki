/**
 * Pure palace-choice logic for the memory-palace panel.
 *
 * Lives outside client.jsx so node:test can exercise it directly: the panel
 * renders inside a Cordis client slot and cannot be imported by the host-side
 * test runner, but these decisions (which palace to open first, when that
 * choice may still be revised, which palace a save belongs to) are pure data
 * transformations and are the parts users actually feel when they break.
 */

/** Pseudo-palace id: search every existing palace instead of one of them. */
export const ALL_PALACES = 'all'

/** Remembers the last explicitly chosen palace (never the pseudo "all" scope). */
export const PALACE_STORE_KEY = 'llm-wiki.palaceId'

function storageOf(storage) {
  if (storage && typeof storage.getItem === 'function') return storage
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Last explicitly chosen palace id, or '' when unknown/unavailable. */
export function readStoredPalace(storage) {
  const store = storageOf(storage)
  if (!store) return ''
  try {
    const value = store.getItem(PALACE_STORE_KEY)
    return typeof value === 'string' && value ? value : ''
  } catch {
    return ''
  }
}

/** Persist an explicit choice; the "all" scope and empty ids are never stored. */
export function writeStoredPalace(id, storage) {
  if (typeof id !== 'string' || !id || id === ALL_PALACES) return false
  const store = storageOf(storage)
  if (!store) return false
  try {
    store.setItem(PALACE_STORE_KEY, id)
    return true
  } catch {
    return false
  }
}

/** True when a palace holds anything worth browsing or searching. */
export function statsHaveContent(stats) {
  const s = stats || {}
  return (
    (Number(s.rooms) || 0) +
      (Number(s.pages) || 0) +
      (Number(s.drawers) || 0) +
      (Number(s.corridors) || 0) >
    0
  )
}

/**
 * Pick the palace to open first: the remembered choice, else the first palace
 * that actually has content, else the user palace, else the first entry.
 */
export function chooseInitialPalace(palaces, stored) {
  const list = Array.isArray(palaces) ? palaces : []
  if (!list.length) return 'user'
  if (stored && stored !== ALL_PALACES && list.some((p) => p.id === stored)) return stored
  const withContent = list.find((p) => statsHaveContent(p?.stats))
  if (withContent) return withContent.id
  if (list.some((p) => p.id === 'user')) return 'user'
  return list[0].id
}

/**
 * Decide whether the first successful overview should (re)settle the palace.
 *
 * `state` carries the two latches the panel keeps in refs:
 *  - `userLocked`: the user picked a palace by hand — never auto-settle again.
 *  - `autoSettled`: an automatic pick already landed — a 4s overview poll must
 *    not move the user off that palace either.
 *
 * A failed first overview leaves BOTH latches untouched, so the next successful
 * poll settles normally instead of giving up permanently (the P2 regression).
 */
export function settleOnOverview(state, palaces, stored) {
  if (!state || state.userLocked || state.autoSettled) return { settled: false, palaceId: null }
  if (!Array.isArray(palaces) || palaces.length === 0) return { settled: false, palaceId: null }
  return { settled: true, palaceId: chooseInitialPalace(palaces, stored) }
}

/**
 * Which palace a page save belongs to. With the "all palaces" search scope
 * active `palaceId` is a pseudo id, so the document's own palace wins.
 */
export function saveTargetPalace(doc, palaceId) {
  const owned = doc && typeof doc.palace === 'string' ? doc.palace : ''
  return owned || palaceId || 'user'
}

/**
 * Normalize one search gesture. An empty/blank keyword is reported as `empty`
 * with the locale key to show, so the panel answers instead of doing nothing.
 */
export function planSearch(rawQuery, palaceId) {
  const query = String(rawQuery ?? '').trim()
  if (!query) return { kind: 'empty', hint: 'searchNeedQuery', query: '', palace: palaceId }
  return { kind: 'search', hint: null, query, palace: palaceId }
}
