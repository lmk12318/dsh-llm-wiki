import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ALL_PALACES,
  PALACE_STORE_KEY,
  chooseInitialPalace,
  planSearch,
  readStoredPalace,
  saveTargetPalace,
  settleOnOverview,
  statsHaveContent,
  writeStoredPalace,
} from '../src/palace-choice.js'

const EMPTY = { rooms: 0, pages: 0, drawers: 0, corridors: 0 }
const USER = { id: 'user', kind: 'user', stats: { ...EMPTY } }
const WORK_EMPTY = { id: 'work:/empty', kind: 'work', stats: { ...EMPTY } }
const WORK_FULL = { id: 'work:/full', kind: 'work', stats: { rooms: 2, pages: 3, drawers: 9, corridors: 1 } }

/** A tiny in-memory stand-in for window.localStorage. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    deleteItem: (key) => map.delete(key),
    get size() {
      return map.size
    },
  }
}

/**
 * Model the panel's settle effect exactly as client.jsx runs it, so the tests
 * exercise the same decisions the component makes (latches + arming + palace id).
 */
function newPanel(palaceId = 'user') {
  return { palaceId, autoSettled: false, userLocked: false, treeArmed: false }
}

function onOverview(state, overview, stored = '') {
  const decision = settleOnOverview(
    { userLocked: state.userLocked, autoSettled: state.autoSettled },
    overview?.palaces,
    stored,
  )
  if (!decision.settled) return state
  return { ...state, palaceId: decision.palaceId, autoSettled: true, treeArmed: true }
}

/** The error effect: arms the tree but must not burn the settlement latches. */
function onOverviewError(state) {
  return { ...state, treeArmed: true }
}

function onUserPick(state, id) {
  return { ...state, palaceId: id, autoSettled: true, userLocked: true, treeArmed: true }
}

// ── 1. chooseInitialPalace: the six branches the panel relies on ────────────

test('chooseInitialPalace: no preference lands on the first palace with content', () => {
  const palaces = [USER, WORK_EMPTY, WORK_FULL]
  assert.equal(chooseInitialPalace(palaces, ''), WORK_FULL.id)
  // A palace list whose first entries are empty must not win the tie.
  assert.equal(chooseInitialPalace([USER, WORK_EMPTY], ''), 'user')
})

test('chooseInitialPalace: a stored palace that still exists wins over content order', () => {
  const palaces = [USER, WORK_EMPTY, WORK_FULL]
  assert.equal(chooseInitialPalace(palaces, WORK_EMPTY.id), WORK_EMPTY.id)
  // Empty but remembered is still honoured: the user asked for it last time.
  assert.equal(statsHaveContent(WORK_EMPTY.stats), false)
})

test('chooseInitialPalace: a stale stored id falls back to a palace with content', () => {
  assert.equal(chooseInitialPalace([USER, WORK_FULL], 'work:/gone'), WORK_FULL.id)
})

test('chooseInitialPalace: every palace empty falls back to the user palace', () => {
  assert.equal(chooseInitialPalace([USER, WORK_EMPTY], ''), 'user')
  // No user palace at all: the first entry is the only sensible answer.
  assert.equal(chooseInitialPalace([WORK_EMPTY, WORK_FULL], 'nope'), WORK_FULL.id)
  assert.equal(chooseInitialPalace([WORK_EMPTY], ''), WORK_EMPTY.id)
})

test('chooseInitialPalace: the "all" pseudo scope is never treated as a palace', () => {
  assert.equal(chooseInitialPalace([USER, WORK_FULL], ALL_PALACES), WORK_FULL.id)
})

test('chooseInitialPalace: degenerate input is answered, never thrown', () => {
  assert.equal(chooseInitialPalace([], ''), 'user')
  assert.equal(chooseInitialPalace(undefined, ''), 'user')
  assert.equal(chooseInitialPalace(null, WORK_FULL.id), 'user')
})

test('statsHaveContent tolerates missing fields and numeric strings', () => {
  assert.equal(statsHaveContent(undefined), false)
  assert.equal(statsHaveContent({}), false)
  assert.equal(statsHaveContent({ pages: '0' }), false)
  assert.equal(statsHaveContent({ pages: '2' }), true)
  assert.equal(statsHaveContent({ corridors: 1 }), true)
})

// ── 2. P2: settle timing (failed overview must not give up for good) ────────

test('P2: a failed first overview still lets the next successful poll settle', () => {
  const overviewWithContent = { palaces: [USER, WORK_FULL] }

  // First overview request fails: the panel arms the tree, latches untouched.
  let panel = newPanel('user')
  panel = onOverviewError(panel)
  assert.equal(panel.treeArmed, true)
  assert.equal(panel.autoSettled, false, 'an error must not consume the settle latch')
  assert.equal(panel.userLocked, false)
  assert.equal(panel.palaceId, 'user', 'still on the fallback palace')

  // The 4s poll succeeds: the panel now settles on the palace with content.
  panel = onOverview(panel, overviewWithContent)
  assert.equal(panel.palaceId, WORK_FULL.id)
  assert.equal(panel.autoSettled, true)
})

test('P2: an empty palace list is not a settlement (overview not ready yet)', () => {
  let panel = newPanel('user')
  panel = onOverview(panel, { palaces: [] })
  assert.equal(panel.palaceId, 'user')
  assert.equal(panel.autoSettled, false)
  assert.equal(panel.treeArmed, false)
  // A missing overview payload behaves the same.
  assert.equal(settleOnOverview({}, undefined, '').settled, false)
  assert.equal(settleOnOverview({}, null, '').settled, false)
})

test('P2: repeated overview polls never move the palace after an auto settle', () => {
  let panel = newPanel('user')
  panel = onOverview(panel, { palaces: [USER, WORK_FULL] })
  assert.equal(panel.palaceId, WORK_FULL.id)
  for (let i = 0; i < 5; i++) {
    panel = onOverview(panel, { palaces: [USER, WORK_FULL] })
    assert.equal(panel.palaceId, WORK_FULL.id, `poll ${i} must not re-settle`)
  }
})

test('P2: a manual pick locks auto-selection, even for the "all" scope', () => {
  let panel = newPanel('user')
  panel = onOverviewError(panel)
  panel = onUserPick(panel, ALL_PALACES)
  assert.equal(panel.palaceId, ALL_PALACES)
  panel = onOverview(panel, { palaces: [USER, WORK_FULL] })
  assert.equal(panel.palaceId, ALL_PALACES, 'a hand-picked scope must survive the next poll')
  assert.equal(settleOnOverview({ userLocked: true }, [USER, WORK_FULL], '').settled, false)
})

test('P2: a stale stored palace is corrected on the first successful overview', () => {
  let panel = newPanel('work:/gone')
  panel = onOverview(panel, { palaces: [USER, WORK_FULL] }, 'work:/gone')
  assert.equal(panel.palaceId, WORK_FULL.id)
})

test('P2: the stored palace is honoured once the overview lists it', () => {
  let panel = newPanel('user')
  panel = onOverview(panel, { palaces: [USER, WORK_EMPTY, WORK_FULL] }, WORK_EMPTY.id)
  assert.equal(panel.palaceId, WORK_EMPTY.id)
})

// ── 3. Spec E: an empty keyword answers instead of doing nothing ────────────

test('planSearch: blank input reports the searchNeedQuery hint', () => {
  for (const raw of ['', '   ', '\t\n', undefined, null]) {
    const plan = planSearch(raw, 'user')
    assert.equal(plan.kind, 'empty')
    assert.equal(plan.hint, 'searchNeedQuery')
    assert.equal(plan.query, '')
  }
})

test('planSearch: a real keyword is trimmed and keeps the current scope', () => {
  const plan = planSearch('  记忆  ', ALL_PALACES)
  assert.equal(plan.kind, 'search')
  assert.equal(plan.hint, null)
  assert.equal(plan.query, '记忆')
  assert.equal(plan.palace, ALL_PALACES)
})

test('planSearch: non-string input is coerced, never thrown', () => {
  assert.equal(planSearch(42, 'user').query, '42')
  // 0 stringifies to "0", which is a (nonsense but non-empty) keyword: the panel
  // must search it rather than claim the box is empty.
  assert.equal(planSearch(0, 'user').kind, 'search')
  assert.equal(planSearch(0, 'user').query, '0')
})

// ── 4. Spec B/保存竞态: the "all" scope never leaks into savePage ───────────

test('saveTargetPalace: the document palace wins over the "all" pseudo scope', () => {
  assert.equal(saveTargetPalace({ palace: WORK_FULL.id }, ALL_PALACES), WORK_FULL.id)
  assert.equal(saveTargetPalace({ palace: 'user' }, ALL_PALACES), 'user')
})

test('saveTargetPalace: normal single-palace saves keep using the selected palace', () => {
  assert.equal(saveTargetPalace({}, WORK_FULL.id), WORK_FULL.id)
  assert.equal(saveTargetPalace(null, 'user'), 'user')
  assert.equal(saveTargetPalace({ palace: '' }, 'user'), 'user')
  assert.equal(saveTargetPalace(undefined, undefined), 'user')
})

// ── 5. storage helpers (last explicitly chosen palace) ──────────────────────

test('palace storage: remembers real palaces and refuses the pseudo scope', () => {
  const storage = memoryStorage()
  assert.equal(readStoredPalace(storage), '')
  assert.equal(writeStoredPalace(WORK_FULL.id, storage), true)
  assert.equal(readStoredPalace(storage), WORK_FULL.id)
  assert.equal(storage.getItem(PALACE_STORE_KEY), WORK_FULL.id)
  assert.equal(writeStoredPalace(ALL_PALACES, storage), false, 'the "all" scope is transient')
  assert.equal(readStoredPalace(storage), WORK_FULL.id)
  assert.equal(writeStoredPalace('', storage), false)
})

test('palace storage: unavailable/throwy storage degrades to no preference', () => {
  const throwy = {
    getItem() {
      throw new Error('denied')
    },
    setItem() {
      throw new Error('denied')
    },
  }
  assert.equal(readStoredPalace(throwy), '')
  assert.equal(writeStoredPalace('user', throwy), false)
  assert.equal(readStoredPalace(undefined), '')
})

// ── 6. regression guard: the error path must not consume the settle latch ───

test('client.jsx keeps settlement out of the error path (P2 regression guard)', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../src/client.jsx', import.meta.url), 'utf8')
  assert.equal(source.includes('palacePickDoneRef'), false, 'the one-shot latch is gone')
  assert.equal(source.includes('settleOnOverview('), true, 'the settle effect uses the tested helper')
  // The error effect arms the tree only — it must not touch autoSettledRef.
  const errorEffect = source.slice(source.indexOf('// A failed overview must not freeze'))
  const block = errorEffect.slice(0, errorEffect.indexOf('}, [error])'))
  assert.equal(block.includes('setTreeArmed(true)'), true)
  assert.equal(block.includes('autoSettledRef.current = true'), false)
  assert.equal(block.includes('userLockedRef.current = true'), false)
})
