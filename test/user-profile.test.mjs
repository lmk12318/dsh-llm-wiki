import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine } from '../src/engine.js'
import { createCompiler, compilerToolsFor } from '../src/compile.js'
import {
  DEFAULT_PROFILE_ADDRESS,
  PROFILE_PAGE_MAX_CHARS,
  PROFILE_SECTIONS,
  RESERVED_PROFILE_SLUGS,
  USER_PROFILE_MAX_CALLS,
  USER_PROFILE_NOTE_MAX_CHARS,
  buildProfileSkeleton,
  buildProfileSourceBody,
  isReservedProfileSlug,
  mergeProfile,
  normalizeProfileAddress,
  parseProfileSections,
  profileSourceDrawerId,
  takeNoteUserQuota,
} from '../src/user-profile.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-profile-${name}-`))
}

function rawConfig(dir, extra = {}) {
  return {
    enabled: true,
    userRoot: path.join(dir, 'palace'),
    workspaceDirName: '.dsh-llm-wiki',
    captureEnabled: false,
    compileEnabled: true,
    compileDebounceMs: 5,
    compileMaxWaitMs: 1000,
    compileMinPendingChars: 5,
    compileModel: '',
    compileProvider: '',
    compileMaxRounds: 4,
    compileMaxBatch: 4,
    compileMaxInputChars: 20000,
    compileTimeoutMs: 3000,
    recallEnabled: false,
    pageHistoryLimit: 2,
    userProfileEnabled: true,
    userProfileAddress: DEFAULT_PROFILE_ADDRESS,
    ...extra,
  }
}

function fakeCtx(extra = {}) {
  return { get: () => undefined, ...extra }
}

function toolCallChunks(calls) {
  const chunks = []
  calls.forEach((call, i) => {
    const id = call.id || `call-${i}`
    const args = JSON.stringify(call.args ?? {})
    chunks.push({ type: 'block-start', index: i, blockType: 'tool-call' })
    chunks.push({ type: 'tool-call-delta', index: i, id, name: call.name, argumentsDelta: args })
    chunks.push({ type: 'block-end', index: i, block: { type: 'tool-call', id, name: call.name, arguments: args } })
  })
  chunks.push({ type: 'finish', reason: { kind: 'tool-calls' } })
  return chunks
}

function textChunks(text) {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

function fakeLlmFrom(handler, seen = []) {
  return {
    stream(options) {
      seen.push(options)
      const chunks = handler(options, seen.length)
      return (async function* () {
        for (const c of chunks || []) yield c
      })()
    },
  }
}

async function waitFor(predicate, timeoutMs = 6000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await new Promise((r) => setTimeout(r, 15))
  }
  throw new Error('waitFor timeout')
}

/** A work palace with one placed room and one real drawer to cite. */
function seedWorkPalace(engine, dir, id = 'd-20261230-abcdef12-t1') {
  const workdir = path.join(dir, 'proj')
  fs.mkdirSync(workdir, { recursive: true })
  const store = engine.workStore(workdir, { init: true })
  store.setPlace({ wing: 'proj', room: 'alpha', title: '项目甲' })
  store.writeInboxDrawer({
    id,
    data: { id, created: new Date().toISOString(), session: 'sess', turn: 1 },
    body: '# 第 1 轮\n\n用户说以后回答先给结论。\n',
  })
  return { store, workdir, id }
}

// ── 1. merge algorithm (pure) ───────────────────────────────────────────────

test('mergeProfile: an empty page becomes a sectioned profile', () => {
  const { body, added, total, dropped } = mergeProfile('', '## 偏好\n\n- 先给结论\n- 中文回答\n')
  assert.equal(added, 2)
  assert.equal(total, 2)
  assert.equal(dropped, 0)
  assert.match(body, /^## 偏好$/m)
  assert.match(body, /^- 先给结论$/m)
  assert.match(body, /^- 中文回答$/m)
})

test('mergeProfile: duplicate bullets in one call are collapsed', () => {
  const { body, added, total } = mergeProfile('', '## 偏好\n\n- 先给结论\n-  先给结论  \n- 先给结论\n')
  assert.equal(added, 1)
  assert.equal(total, 1)
  assert.equal((body.match(/先给结论/g) || []).length, 1)
})

test('mergeProfile: same section across calls merges, dedupes and keeps old bullets', () => {
  const first = mergeProfile('', '## 偏好\n\n- 先给结论\n')
  const second = mergeProfile(first.body, '## 偏好\n\n- 先给结论\n- 用中文\n')
  assert.equal(second.added, 1, 'only the new bullet is new')
  assert.equal(second.total, 2)
  assert.match(second.body, /^- 先给结论$/m)
  assert.match(second.body, /^- 用中文$/m)
  assert.ok(second.body.length > first.body.length)
})

test('mergeProfile: sections follow the canonical skeleton order, extras last', () => {
  const { body } = mergeProfile('', '## 近期关注\n\n- 在看编译链\n\n## 自定义\n\n- 额外\n\n## 偏好\n\n- 先给结论\n')
  const idx = (name) => body.indexOf(`## ${name}`)
  assert.ok(idx('偏好') < idx('近期关注'), 'skeleton order wins over input order')
  assert.ok(idx('近期关注') < idx('自定义'), 'unknown sections go last')
})

test('mergeProfile: bullets without a heading land in the fallback section', () => {
  const { body, added } = mergeProfile('', '- 先给结论\n- 中文回答\n')
  assert.equal(added, 2)
  assert.match(body, /^## 其他要点$/m)
})

test('mergeProfile: an old page without sections is preserved under the fallback', () => {
  const { body, total } = mergeProfile('# 用户画像\n\n手写的一段无小节内容\n', '## 偏好\n\n- 先给结论\n')
  assert.match(body, /^# 用户画像$/m)
  assert.match(body, /手写的一段无小节内容/)
  // Only section bullets are counted; the hand-written preamble is preserved as is.
  assert.equal(total, 1)
})

test('mergeProfile: empty incoming changes nothing', () => {
  const before = '## 偏好\n\n- 先给结论\n'
  const after = mergeProfile(before, '   \n\n')
  assert.equal(after.added, 0)
  assert.equal(after.total, 1)
  assert.match(after.body, /先给结论/)
})

test('mergeProfile: over-long profiles drop the oldest bullets and report it', () => {
  const old = `## 偏好\n\n${Array.from({ length: 40 }, (_, i) => `- 旧要点${i}`).join('\n')}\n`
  const incoming = '## 偏好\n\n- 最新要点\n'
  const merged = mergeProfile(old, incoming, { maxChars: 200 })
  assert.ok(merged.body.length <= 200, `body ${merged.body.length} must respect maxChars`)
  assert.ok(merged.dropped > 0, 'old bullets are dropped')
  assert.match(merged.body, /最新要点/, 'the newest bullet survives truncation')
  assert.match(merged.body, /^- 旧要点39$/m, 'the most recent old bullets are kept')
  assert.doesNotMatch(merged.body, /^- 旧要点0$/m, 'the oldest bullet is the first to go')
})

test('mergeProfile: the default cap is the documented 20000 characters', () => {
  const incoming = `## 偏好\n\n${Array.from({ length: 900 }, (_, i) => `- 要点${i}${'x'.repeat(30)}`).join('\n')}\n`
  const merged = mergeProfile('', incoming)
  assert.ok(merged.body.length <= PROFILE_PAGE_MAX_CHARS)
  assert.ok(merged.dropped > 0)
})

test('parseProfileSections keeps the page preamble separate', () => {
  const parsed = parseProfileSections('# 用户画像\n\n## 偏好\n\n- a\n\n## 近期关注\n\n- b\n')
  assert.deepEqual(parsed.preamble, ['# 用户画像'])
  assert.deepEqual(parsed.sections.map((s) => s.title), ['偏好', '近期关注'])
  assert.deepEqual(parsed.sections[0].items, ['a'])
})

test('buildProfileSkeleton lists every canonical section', () => {
  const skeleton = buildProfileSkeleton()
  for (const name of PROFILE_SECTIONS) assert.ok(skeleton.includes(`## ${name}`), name)
  assert.equal(PROFILE_SECTIONS.length, 7)
})

// ── 2. address normalization ────────────────────────────────────────────────

test('normalizeProfileAddress: two segments name wing/room and page takes the room slug', () => {
  const parsed = normalizeProfileAddress('profile/portrait')
  assert.equal(parsed.ok, true)
  assert.equal(parsed.wing, 'profile')
  assert.equal(parsed.room, 'portrait')
  assert.equal(parsed.page, 'portrait')
  assert.equal(parsed.address, 'profile/portrait/portrait')
})

test('normalizeProfileAddress: three segments are taken literally, palace prefixes stripped', () => {
  const parsed = normalizeProfileAddress('user:me/prefs/answers')
  assert.equal(parsed.ok, true)
  assert.equal(parsed.address, 'me/prefs/answers')
})

test('normalizeProfileAddress: illegal shapes are rejected with readable errors', () => {
  for (const bad of ['', '   ', 'onlywing', 'a/b/c/d', 'Bad Wing/x', 'a/Bad Room', 'a/b/Bad Page', undefined, null]) {
    const parsed = normalizeProfileAddress(bad)
    assert.equal(parsed.ok, false, `expected ${String(bad)} to fail`)
    assert.equal(typeof parsed.error, 'string')
  }
})

test('normalizeProfileAddress: structural directory names are refused as a wing', () => {
  const reserved = ['inbox', 'wings', 'corridors', 'history', 'log', 'palace', 'drawers', 'pages']
  for (const name of reserved) {
    const parsed = normalizeProfileAddress(`${name}/x`)
    assert.equal(parsed.ok, false, `${name} must not become a wing`)
    assert.match(parsed.error, /保留名/, `readable error for ${name}`)
    assert.match(parsed.error, new RegExp(name))
  }
  assert.equal(RESERVED_PROFILE_SLUGS.size, 9)
})

test('normalizeProfileAddress: structural directory names are refused as a room', () => {
  for (const name of ['inbox', 'wings', 'corridors', 'history', 'log', 'palace', 'drawers', 'pages']) {
    const parsed = normalizeProfileAddress(`me/${name}`)
    assert.equal(parsed.ok, false, `${name} must not become a room`)
    assert.match(parsed.error, /保留名/)
    assert.match(parsed.error, /画像室/)
  }
})

test('normalizeProfileAddress: file-shaped forms (SCHEMA, palace.md, any casing) are refused', () => {
  for (const value of ['SCHEMA/x', 'schema/x', 'palace.md/x', 'me/SCHEMA', 'me/palace.md', 'Pages/me']) {
    const parsed = normalizeProfileAddress(value)
    assert.equal(parsed.ok, false, `${value} must be refused`)
    assert.match(parsed.error, /保留名/, `${value} reports the reserved name, not a generic slug error`)
  }
  assert.equal(isReservedProfileSlug('SCHEMA'), true)
  assert.equal(isReservedProfileSlug('palace.md'), true)
})

test('normalizeProfileAddress: look-alike names are still accepted', () => {
  const legal = [
    'drawer/x',
    'drawersx/x',
    'page/x',
    'me/page',
    'profile/portrait',
    'logs/x',
    'inboxx/me',
    'history2/me',
    'me/schema2',
    'palaces/me',
    'paged/x',
    'me/prefs',
  ]
  for (const value of legal) {
    const parsed = normalizeProfileAddress(value)
    assert.equal(parsed.ok, true, `${value} must stay legal: ${parsed.error || ''}`)
  }
  // The shipped default is still valid.
  assert.equal(normalizeProfileAddress(DEFAULT_PROFILE_ADDRESS).ok, true)
  assert.equal(isReservedProfileSlug('drawer'), false)
  assert.equal(isReservedProfileSlug('pages2'), false)
})

// ── 3. limits & quota (pure) ────────────────────────────────────────────────

test('takeNoteUserQuota: exactly six calls per run, then a readable refusal', () => {
  const state = { noteUserCalls: 0 }
  for (let i = 0; i < USER_PROFILE_MAX_CALLS; i++) {
    assert.equal(takeNoteUserQuota(state), true, `call ${i + 1} allowed`)
  }
  assert.equal(takeNoteUserQuota(state), false, 'the seventh call is refused')
  assert.equal(state.noteUserCalls, USER_PROFILE_MAX_CALLS)
  assert.equal(USER_PROFILE_MAX_CALLS, 6)
})

test('takeNoteUserQuota: a missing state never throws', () => {
  assert.equal(takeNoteUserQuota(null), false)
  assert.equal(takeNoteUserQuota(undefined), false)
})

test('source drawer ids are stable per drawer set and never collide across palaces', () => {
  const a = profileSourceDrawerId('/work/one', ['d-a', 'd-b'])
  const b = profileSourceDrawerId('/work/one', ['d-b', 'd-a'])
  const c = profileSourceDrawerId('/work/two', ['d-a', 'd-b'])
  assert.equal(a, b, 'order-insensitive')
  assert.notEqual(a, c, 'different palaces differ')
  assert.match(a, /^p-[a-z0-9]+$/)
})

test('the source drawer body references drawer ids without copying原文', () => {
  const body = buildProfileSourceBody({ workRoot: '/work/one', drawerIds: ['d-a', 'd-b'] })
  assert.match(body, /d-a/)
  assert.match(body, /\/work\/one/)
  assert.match(body, /不含对话原文/)
})

// ── 4. note_user: refusal paths ─────────────────────────────────────────────

test('note_user refuses to run while the user palace itself is being compiled', async () => {
  const dir = tmpDir('self')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const user = engine.userStore({ init: true })
    await assert.rejects(
      () => engine.noteUserProfile(user, { markdown: '## 偏好\n\n- 先给结论\n' }),
      /只在编译工作区宫时可用/,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user refuses everything when userProfileEnabled=false', async () => {
  const dir = tmpDir('disabled')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir, { userProfileEnabled: false }))
    const { store } = seedWorkPalace(engine, dir)
    await assert.rejects(
      () => engine.noteUserProfile(store, { markdown: '## 偏好\n\n- 先给结论\n' }),
      /用户画像提取已关闭/,
    )
    // The tool is not advertised either.
    const names = compilerToolsFor({ userProfileEnabled: false }, { store }).map((t) => t.name)
    assert.equal(names.includes('note_user'), false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user rejects an over-long markdown with a readable message', async () => {
  const dir = tmpDir('toolong')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store } = seedWorkPalace(engine, dir)
    const huge = `${'x'.repeat(USER_PROFILE_NOTE_MAX_CHARS + 1)}`
    await assert.rejects(() => engine.noteUserProfile(store, { markdown: huge }), /过长/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user rejects sources that do not exist in the work palace', async () => {
  const dir = tmpDir('badsrc')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store } = seedWorkPalace(engine, dir)
    await assert.rejects(
      () => engine.noteUserProfile(store, { markdown: '## 偏好\n\n- a\n', sources: ['d-20260101-00000000-t9'] }),
      /不存在的工作区宫抽屉/,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user rejects an illegal address', async () => {
  const dir = tmpDir('badaddr')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store } = seedWorkPalace(engine, dir)
    await assert.rejects(
      () => engine.noteUserProfile(store, { markdown: '## 偏好\n\n- a\n', address: 'Bad Wing/x' }),
      /地址非法/,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ── 5. note_user: integration through the real stores ──────────────────────

test('note_user writes the user profile page plus a source drawer, and user lint stays clean', async () => {
  const dir = tmpDir('write')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store, id } = seedWorkPalace(engine, dir)
    const first = await engine.noteUserProfile(store, {
      markdown: '## 偏好\n\n- 先给结论\n- 中文回答\n\n## 工具与环境\n\n- 用 DSH\n',
      sources: [id],
    })
    assert.equal(first.merged, true)
    assert.equal(first.created, true)
    assert.equal(first.added, 3)
    assert.equal(first.address, 'profile/portrait/portrait')
    assert.equal(first.sources.length, 1)
    assert.match(first.sourceDrawerId, /^p-/)

    const user = engine.userStore()
    const page = user.readPage('profile', 'portrait', 'portrait')
    assert.ok(page, 'user palace got the profile page')
    assert.match(page.body, /## 偏好/)
    assert.match(page.body, /先给结论/)
    assert.equal(page.data.sources[0], first.sourceDrawerId)

    // The source drawer really exists inside the user palace (scheme a).
    assert.ok(user.findDrawer(first.sourceDrawerId), 'source drawer materialized in the user palace')

    // …and the user palace lints without any source-missing error.
    const issues = user.lint()
    const sourceMissing = issues.filter((i) => i.code === 'source-missing')
    assert.deepEqual(sourceMissing, [], 'no source-missing after note_user')
    const errors = issues.filter((i) => i.level === 'error')
    assert.deepEqual(errors, [], `user palace lint has no errors: ${JSON.stringify(errors)}`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user merges into the existing profile instead of overwriting it', async () => {
  const dir = tmpDir('merge')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store, id } = seedWorkPalace(engine, dir)
    await engine.noteUserProfile(store, { markdown: '## 偏好\n\n- 先给结论\n', sources: [id] })
    const second = await engine.noteUserProfile(store, {
      markdown: '## 偏好\n\n- 先给结论\n- 用中文\n\n## 近期关注\n\n- 在看编译链\n',
      sources: [id],
    })
    assert.equal(second.created, false)
    assert.equal(second.added, 2, 'only the two genuinely new bullets count')
    assert.equal(second.total, 3)
    assert.equal(second.sources.length, 1, 'the same source drawer is reused, not duplicated')

    const page = engine.userStore().readPage('profile', 'portrait', 'portrait')
    assert.match(page.body, /- 先给结论/)
    assert.match(page.body, /- 用中文/)
    assert.match(page.body, /## 近期关注/)
    assert.equal((page.body.match(/先给结论/g) || []).length, 1)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user writes a whole page (no merge) for a non-default address', async () => {
  const dir = tmpDir('other')
  try {
    const engine = new Engine(fakeCtx(), rawConfig(dir))
    const { store, id } = seedWorkPalace(engine, dir)
    await engine.noteUserProfile(store, { address: 'me/prefs/answers', markdown: '- 先给结论\n', sources: [id] })
    const second = await engine.noteUserProfile(store, { address: 'me/prefs/answers', markdown: '- 只有这一条\n', sources: [id] })
    assert.equal(second.merged, false)
    const page = engine.userStore().readPage('me', 'prefs', 'answers')
    assert.match(page.body, /只有这一条/)
    assert.doesNotMatch(page.body, /先给结论/, 'whole-page write replaces the body')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('note_user refuses when userRoot collides with the work palace root', async () => {
  const dir = tmpDir('collide')
  try {
    const workdir = path.join(dir, 'proj')
    fs.mkdirSync(workdir, { recursive: true })
    const engine = new Engine(fakeCtx(), rawConfig(dir, { userRoot: path.join(workdir, '.dsh-llm-wiki') }))
    const store = engine.workStore(workdir, { init: true })
    store.setPlace({ wing: 'proj', room: 'alpha', title: 'A' })
    await assert.rejects(
      () => engine.noteUserProfile(store, { markdown: '## 偏好\n\n- a\n' }),
      /目录相同/,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ── 6. compiler wiring: tool visibility, quota and one real compile run ─────

test('note_user is offered to the work-palace compiler and hidden from the user palace', () => {
  const enabled = compilerToolsFor({ userProfileEnabled: true }, { store: { kind: 'work' } }).map((t) => t.name)
  const userPalace = compilerToolsFor({ userProfileEnabled: true }, { store: { kind: 'user' } }).map((t) => t.name)
  const wrapUp = compilerToolsFor({ userProfileEnabled: true }, { store: { kind: 'work' }, wrapUp: true }).map((t) => t.name)
  assert.ok(enabled.includes('note_user'))
  assert.equal(userPalace.includes('note_user'), false)
  assert.ok(wrapUp.includes('note_user'), 'the wrap-up round may still record the profile')
  assert.equal(wrapUp.includes('walk'), false)
})

test('compiler: note_user writes the user palace, and the 7th call is refused readably', async () => {
  const dir = tmpDir('compile')
  try {
    const seen = []
    const llm = fakeLlmFrom((options, round) => {
      if (round === 1) {
        const calls = Array.from({ length: USER_PROFILE_MAX_CALLS + 1 }, (_, i) => ({
          name: 'note_user',
          args: { markdown: `## 偏好\n\n- 要点${i}\n` },
        }))
        return toolCallChunks(calls)
      }
      return toolCallChunks([{ name: 'file_drawer', args: { drawer: 'd-20261230-abcdef12-t1', wing: 'misc', room: 'chatter' } }, { name: 'done', args: { summary: '完成' } }])
    }, seen)
    const engine = new Engine(fakeCtx({ llm }), rawConfig(dir))
    const { store, id } = seedWorkPalace(engine, dir)
    store.setPlace({ wing: 'misc', room: 'chatter', title: '流水' })
    engine.noteModel(store.root, { provider: 'fake', model: 'fake-model' })
    const compiler = createCompiler(engine)
    engine.compiler = compiler
    try {
      compiler.trigger(store, { force: true })
      await waitFor(() => compiler.statusFor(store.root).state === 'idle')
      // The first round advertises the tool; the second round carries the results.
      assert.ok((seen[0].tools || []).some((t) => t.name === 'note_user'))
      const toolTexts = (seen[1].messages || [])
        .filter((m) => m.role === 'tool')
        .map((m) => (m.content || []).map((b) => b.text || '').join(''))
      // `messages` is the live array, so later rounds append to it too: assert the
      // round-1 results are all present rather than an exact total.
      assert.ok(toolTexts.length >= USER_PROFILE_MAX_CALLS + 1, 'every call got a result')
      assert.equal(toolTexts.some((t) => /已达上限/.test(t)), true, 'the 7th call is refused readably')
      assert.equal(toolTexts.filter((t) => /已写入用户宫/.test(t)).length, USER_PROFILE_MAX_CALLS)

      // Six calls all merged into one profile page.
      const page = engine.userStore().readPage('profile', 'portrait', 'portrait')
      assert.ok(page, 'the compile produced a user profile page')
      assert.equal((page.body.match(/^- 要点\d$/gm) || []).length, USER_PROFILE_MAX_CALLS)
      assert.ok(store.listInboxIds().includes(id) === false, 'the work drawer still got filed')
    } finally {
      compiler.dispose()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
