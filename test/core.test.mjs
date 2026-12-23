import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  parseMarkdown,
  serializeMarkdown,
  blocksText,
  hashText,
  compactDate,
  shortSession,
  truncate,
} from '../src/util.js'
import { parseAddress, normalizeRoomRef } from '../src/address.js'
import { tokenize, scoreDoc, excerpt } from '../src/search.js'
import { PalaceStore } from '../src/store.js'

function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `llm-wiki-${name}-`))
}

test('frontmatter roundtrip and block lists', () => {
  const data = {
    type: 'page',
    title: '回答风格',
    updated: '2026-12-18T00:00:00.000Z',
    sources: ['d-20261218-abcdef12-t1'],
    keywords: ['回答', '结论'],
    cues: ['若你在想怎么回话，这里放着答案。'],
  }
  const raw = serializeMarkdown(data, '# 回答风格\n\n结论先行。\n')
  const parsed = parseMarkdown(raw)
  assert.equal(parsed.data.title, '回答风格')
  assert.deepEqual(parsed.data.sources, data.sources)
  assert.deepEqual(parsed.data.keywords, data.keywords)
  assert.deepEqual(parsed.data.cues, data.cues)
  assert.match(parsed.body, /结论先行/)
  const block = parseMarkdown('---\ntype: drawer\nkeywords:\n  - 甲\n  - "乙"\n---\n正文\n')
  assert.deepEqual(block.data.keywords, ['甲', '乙'])
  assert.equal(block.body, '正文\n')
})

test('blocksText excludes reasoning and captures attachments', () => {
  const text = blocksText([
    { type: 'reasoning', text: 'secret' },
    { type: 'text', text: '你好' },
    { type: 'image', attachment: { name: 'a.png' } },
    { type: 'tool-call', name: 'bash', arguments: '{}' },
  ])
  assert.match(text, /你好/)
  assert.match(text, /图片：a.png/)
  assert.doesNotMatch(text, /secret/)
})

test('time and id helpers', () => {
  const d = new Date('2026-12-18T01:02:03Z')
  assert.equal(compactDate(d).length, 8)
  assert.equal(shortSession('session-abc-123456'), 'sessiona')
  assert.equal(truncate('abcdef', 4, '…').length, 4)
})

test('address parsing and room refs', () => {
  assert.deepEqual(parseAddress('user:prefs/answer/style'), {
    palace: 'user',
    segments: ['prefs', 'answer', 'style'],
    drawerId: null,
  })
  assert.equal(parseAddress('d-20261218-abcdef12-t1').drawerId, 'd-20261218-abcdef12-t1')
  assert.deepEqual(parseAddress('inbox').segments, ['inbox'])
  assert.throws(() => parseAddress('work:../x'))
  assert.throws(() => parseAddress('user:prefs/answer/style/extra/too-deep'))
  assert.equal(normalizeRoomRef('work:prefs/answer'), 'prefs/answer')
  assert.equal(normalizeRoomRef('a/b/c'), null)
})

test('tokenize / score / excerpt', () => {
  const tokens = tokenize('以后回答先给结论 DSH plugin')
  assert.ok(tokens.has('回答'))
  assert.ok(tokens.has('结论'))
  assert.ok(tokens.has('dsh'))
  assert.ok(tokens.has('plugin'))
  const doc = { title: '回答风格', keywords: ['回答', '结论'], summary: '用户希望回答结论先行', cues: [], body: '结论先行，再给理由。' }
  assert.ok(scoreDoc(tokens, doc).score > 0)
  assert.match(excerpt('很多很多很多前置文字，然后才出现回答风格四个字，后面还有很多很多很多文字。', tokens, 30), /回答/)
})

test('PalaceStore: drawers, rooms, pages, corridor, promote, savePageRaw, lint', () => {
  const dir = tmpDir('store')
  try {
    const store = new PalaceStore({ root: path.join(dir, 'user'), kind: 'user', id: 'user', title: '用户宫' })
    store.init()
    assert.ok(fs.existsSync(path.join(store.root, 'SCHEMA.md')))
    assert.ok(fs.existsSync(path.join(store.root, 'palace.md')))
    assert.ok(fs.existsSync(path.join(store.root, 'inbox/_room.md')))
    assert.match(store.readFile('palace.md'), /位置即关系/)

    const id = 'd-20261218-abcd1234-t1'
    const created = new Date().toISOString()
    const w = store.writeInboxDrawer({
      id,
      data: { type: 'drawer', id, session: 'abcd1234-session', turn: 1, created, reason: 'completed' },
      body: '# 第 1 轮\n\n## 用户\n以后回答先给结论\n',
    })
    assert.equal(w.created, true)
    assert.deepEqual(store.listInboxIds(), [id])
    assert.match(store.readFile('inbox/_room.md'), new RegExp(id))
    assert.equal(store.writeInboxDrawer({ id, data: {}, body: 'x' }).created, false)

    store.setPlace({ wing: 'prefs', title: '偏好', summary: '跨项目的个人偏好' })
    assert.ok(fs.existsSync(path.join(store.root, 'wings/prefs/_wing.md')))
    store.setPlace({
      wing: 'prefs',
      room: 'answer',
      title: '回答风格',
      summary: '用户希望回答结论先行',
      keywords: ['回答', '结论'],
      cues: ['若你在想怎么回话，这里放着答案。'],
    })
    assert.equal(store.existsRoom('prefs', 'answer'), true)
    const moved = store.moveDrawerToRoom(id, 'prefs', 'answer')
    assert.equal(moved.moved, true)
    assert.equal(store.findDrawer(id).where, 'room')
    assert.equal(store.listInboxIds().length, 0)

    const pageRes = store.writePage({
      wing: 'prefs',
      room: 'answer',
      page: 'style',
      title: '回答风格',
      markdown: `# 回答风格\n\n结论先行，再给理由。\n\n佐证：${id}`,
      sources: [id],
      keywords: ['回答', '结论'],
      historyLimit: 3,
    })
    assert.ok(fs.existsSync(pageRes.file))
    assert.match(fs.readFileSync(pageRes.file, 'utf8'), /sources: \["d-20261218-abcd1234-t1"\]/)
    const roomDoor = store.readFile('wings/prefs/rooms/answer/_room.md')
    assert.match(roomDoor, /回答风格（pages\/style\.md）/)
    assert.match(roomDoor, new RegExp(id))
    assert.match(store.readFile('inbox/_room.md'), /（空）/)

    const second = store.writePage({
      wing: 'prefs',
      room: 'answer',
      page: 'style',
      title: '回答风格',
      markdown: `# 回答风格\n\n结论先行，再给理由与下一步。\n\n佐证：${id}`,
      sources: [id],
      keywords: ['回答'],
      historyLimit: 3,
    })
    assert.ok(second.history && fs.existsSync(second.history))
    assert.throws(
      () =>
        store.writePage({
          wing: 'prefs',
          room: 'answer',
          page: 'bad',
          markdown: '# 坏页\n\n[[双链]]\n',
          sources: [id],
          historyLimit: 3,
        }),
      /双链/,
    )
    assert.throws(
      () =>
        store.writePage({
          wing: 'prefs',
          room: 'answer',
          page: 'bad',
          markdown: '# 坏页\n\n内容\n',
          sources: ['d-missing'],
          historyLimit: 3,
        }),
      /来源抽屉不存在/,
    )

    store.setPlace({ wing: 'prefs', room: 'tools', title: '工具', summary: '工具使用偏好' })
    const corridor = store.putCorridor({
      slug: 'answer-tools',
      title: '从回答到工具',
      summary: '回答时需要的工具',
      rooms: ['prefs/answer', 'prefs/tools'],
      notes: ['先谈回答', '再谈工具'],
    })
    assert.equal(corridor.address, 'corridors/answer-tools')
    const doorAfter = store.readFile('wings/prefs/rooms/answer/_room.md')
    assert.match(doorAfter, /从回答到工具/)
    assert.match(doorAfter, /邻室：工具（prefs\/tools）/)
    assert.throws(() => store.putCorridor({ slug: 'x', title: 'x', rooms: ['prefs/answer', 'prefs/nope'] }))

    // promote: copy a work drawer into the user palace inbox
    const work = new PalaceStore({ root: path.join(dir, 'work'), kind: 'work', id: 'work:x', title: '工作区宫' })
    work.init()
    const id2 = 'd-20261218-abcd1234-t2'
    work.writeInboxDrawer({ id: id2, data: { type: 'drawer', id: id2, created }, body: '# 第 2 轮\n\n## 用户\n个人偏好\n' })
    const promoted = work.promoteDrawer(id2, store)
    assert.equal(promoted.copied, true)
    assert.equal(store.findDrawer(id2).where, 'inbox')
    assert.equal(work.findDrawer(id2).where, 'inbox')
    assert.match(store.findDrawer(id2).raw, /promoted_from: "work:/)

    // savePageRaw stale guard
    const before = fs.readFileSync(pageRes.file, 'utf8')
    const h = hashText(before)
    assert.throws(
      () => store.savePageRaw({ wing: 'prefs', room: 'answer', page: 'style', content: before, expectedHash: 'deadbeef' }),
      /改动/,
    )
    const saved = store.savePageRaw({
      wing: 'prefs',
      room: 'answer',
      page: 'style',
      content: before.replace('结论先行，再给理由与下一步。', '结论先行，再给理由、例子与下一步。'),
      expectedHash: h,
    })
    assert.notEqual(saved.hash, h)
    assert.throws(
      () =>
        store.savePageRaw({
          wing: 'prefs',
          room: 'answer',
          page: 'style',
          content: before + '\n[[x]]\n',
          expectedHash: saved.hash,
        }),
      /双链/,
    )

    // lint catches a manually planted bad page
    const badPath = path.join(store.root, 'wings/prefs/rooms/answer/pages/bad.md')
    fs.writeFileSync(
      badPath,
      serializeMarkdown({ type: 'page', title: '坏页', sources: ['d-missing'] }, '# 坏页\n\n[[x]]\n'),
      'utf8',
    )
    const issues = store.lint()
    assert.ok(issues.some((i) => i.code === 'source-missing'))
    assert.ok(issues.some((i) => i.code === 'double-link'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
