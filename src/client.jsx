import * as React from 'react'

const NS = 'llm-wiki'

const zh = {
  title: '记忆宫殿',
  refresh: '刷新',
  compile: '立即编译',
  lint: '体检',
  search: '搜索',
  searchPlaceholder: '搜门、知识页、抽屉关键词…',
  palace: '宫殿',
  inbox: '门厅（待归档）',
  corridors: '廊道',
  wings: '翼',
  rooms: '室',
  pages: '页',
  drawers: '抽屉',
  noResults: '没有搜到相关记忆。',
  resultsTitle: '搜索结果',
  empty: '从左侧选一扇门、一张页，或搜索记忆。',
  emptyTree: '这座记忆宫还是空的。',
  readonly: '只读',
  editable: '可编辑',
  save: '保存',
  saved: '已保存。',
  discard: '当前页面有未保存的修改，确定放弃并切换？',
  toggleMaster: '总开关',
  toggleCapture: '捕获',
  toggleCompile: '自动编译',
  toggleRecall: '自动召回',
  compileModel: '馆员模型',
  compileModelEmpty: '自动（沿用会话/默认）',
  autoModel: '自动（沿用最近会话 / 默认模型）',
  refreshModels: '刷新模型',
  modelsLoading: '正在读取已配置模型…',
  modelsError: '模型目录加载失败',
  noModels: '未读到已配置模型',
  manualModel: '当前手动',
  saveModel: '保存模型',
  modelSaved: '模型已保存。',
  pending: '门厅',
  lastCompile: '上次编译',
  never: '从未',
  status: '状态',
  issues: '体检结果',
  noIssues: '体检通过，未发现问题。',
  error: '出错',
  refreshTree: '刷新树',
  loading: '加载中…',
  pageHint: '知识页可编辑（含 frontmatter）；不得出现 [[ 或 ]] 双链写法。',
  compiled: '已请求编译，稍后刷新查看结果。',
  savePage: '保存页面',
  model: '模型',
  lastError: '上次错误',
  recallBudget: '召回预算（字符）',
  saveConfig: '保存配置',
  palaceData: '宫',
  root: '根目录',
  searchAllPalaces: '搜索全部宫',
  close: '关闭',
}

const en = {
  title: 'Memory Palace',
  refresh: 'Refresh',
  compile: 'Compile now',
  lint: 'Lint',
  search: 'Search',
  searchPlaceholder: 'Search doors, pages, drawers…',
  palace: 'Palace',
  inbox: 'Door hall (pending)',
  corridors: 'Corridors',
  wings: 'Wings',
  rooms: 'Rooms',
  pages: 'Pages',
  drawers: 'Drawers',
  noResults: 'No related memories found.',
  resultsTitle: 'Search results',
  empty: 'Pick a door or page on the left, or search.',
  emptyTree: 'This palace is empty.',
  readonly: 'read only',
  editable: 'editable',
  save: 'Save',
  saved: 'Saved.',
  discard: 'You have unsaved changes. Discard and switch?',
  toggleMaster: 'Master',
  toggleCapture: 'Capture',
  toggleCompile: 'Auto compile',
  toggleRecall: 'Auto recall',
  compileModel: 'Compiler model',
  compileModelEmpty: 'auto (session / default)',
  autoModel: 'Auto (latest session / default model)',
  refreshModels: 'Refresh models',
  modelsLoading: 'Loading configured models…',
  modelsError: 'Model catalog failed to load',
  noModels: 'No configured models found',
  manualModel: 'Manual current',
  saveModel: 'Save model',
  modelSaved: 'Model saved.',
  pending: 'Pending',
  lastCompile: 'Last compile',
  never: 'never',
  status: 'Status',
  issues: 'Lint results',
  noIssues: 'Lint passed, no issues.',
  error: 'Error',
  refreshTree: 'Reload tree',
  loading: 'Loading…',
  pageHint: 'Pages are editable (including frontmatter); [[ or ]] is not allowed.',
  compiled: 'Compile requested; refresh shortly for the result.',
  savePage: 'Save page',
  model: 'Model',
  lastError: 'Last error',
  recallBudget: 'Recall budget (chars)',
  saveConfig: 'Save config',
  palaceData: 'Palace',
  root: 'Root',
  searchAllPalaces: 'Search all palaces',
  close: 'Close',
}

const C = {
  bg: 'var(--dsw-alias-bg-base, #fff)',
  layer1: 'var(--dsw-alias-bg-layer-1, #f7f8fa)',
  layer2: 'var(--dsw-alias-bg-layer-2, #eef0f4)',
  border1: 'var(--dsw-alias-border-l1, #e3e6ec)',
  border2: 'var(--dsw-alias-border-l2, #c9ced8)',
  text: 'var(--dsw-alias-label-primary, #1f2329)',
  sub: 'var(--dsw-alias-label-secondary, #6b7280)',
  brand: 'var(--dsw-alias-brand-primary, #4d6bfe)',
  error: 'var(--dsw-alias-state-error-primary, #d33)',
  warn: 'var(--dsw-alias-state-warn-primary, #b26a00)',
  ok: 'var(--dsw-alias-state-success-primary, #1a7f37)',
}

const S = {
  root: {
    height: '100%',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    background: C.bg,
    color: C.text,
    fontSize: 13,
    lineHeight: '1.5',
    fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)',
  },
  topbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: '12px 16px',
    borderBottom: `1px solid ${C.border1}`,
    background: C.layer1,
  },
  topTitle: { fontSize: 15, fontWeight: 600, marginRight: 8 },
  topGroup: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  select: {
    border: `1px solid ${C.border2}`,
    background: C.bg,
    color: C.text,
    borderRadius: 6,
    padding: '5px 8px',
    fontSize: 13,
    maxWidth: 260,
  },
  input: {
    border: `1px solid ${C.border2}`,
    background: C.bg,
    color: C.text,
    borderRadius: 6,
    padding: '6px 9px',
    fontSize: 13,
    outline: 'none',
    minWidth: 180,
  },
  btn: {
    border: `1px solid ${C.border2}`,
    background: C.layer1,
    color: C.text,
    borderRadius: 6,
    padding: '5px 10px',
    fontSize: 12,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnPrimary: {
    border: `1px solid ${C.brand}`,
    background: C.brand,
    color: '#fff',
    borderRadius: 6,
    padding: '5px 10px',
    fontSize: 12,
    cursor: 'pointer',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  btnDisabled: { opacity: 0.5, cursor: 'default' },
  body: { display: 'flex', flex: 1, minHeight: 0 },
  side: {
    width: 280,
    minWidth: 240,
    overflow: 'auto',
    borderRight: `1px solid ${C.border1}`,
    padding: 10,
    background: C.layer1,
  },
  main: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  notice: {
    padding: '6px 16px',
    background: C.layer2,
    color: C.sub,
    fontSize: 12,
    borderBottom: `1px solid ${C.border1}`,
  },
  errorBox: {
    margin: '10px 16px 0',
    padding: '8px 10px',
    border: `1px solid ${C.error}`,
    color: C.error,
    borderRadius: 6,
    background: C.layer1,
    fontSize: 12,
  },
  inboxZone: { marginBottom: 10 },
  zoneTitle: { fontWeight: 600, margin: '10px 0 6px', color: C.sub, fontSize: 12 },
  nodeBtn: {
    display: 'block',
    width: '100%',
    textAlign: 'left',
    border: 'none',
    background: 'transparent',
    color: C.text,
    padding: '3px 6px',
    borderRadius: 5,
    cursor: 'pointer',
    fontSize: 13,
    wordBreak: 'break-word',
  },
  nodeBtnActive: { background: C.layer2, color: C.brand },
  group: { marginLeft: 10, paddingLeft: 8, borderLeft: `1px solid ${C.border1}` },
  docHead: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    borderBottom: `1px solid ${C.border1}`,
    flexWrap: 'wrap',
  },
  docAddr: { fontFamily: 'ui-monospace, monospace', fontSize: 12, color: C.sub, flex: 1, wordBreak: 'break-all' },
  pre: {
    margin: 0,
    padding: '12px 16px',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    overflow: 'auto',
    flex: 1,
    minHeight: 0,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12.5,
    lineHeight: 1.55,
    background: C.bg,
  },
  textarea: {
    margin: '12px 16px',
    padding: 12,
    flex: 1,
    minHeight: 0,
    resize: 'none',
    border: `1px solid ${C.border2}`,
    borderRadius: 6,
    background: C.bg,
    color: C.text,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12.5,
    lineHeight: 1.55,
    outline: 'none',
    boxSizing: 'border-box',
  },
  hint: { padding: '6px 16px', color: C.sub, fontSize: 12 },
  empty: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: C.sub,
    padding: 24,
    textAlign: 'center',
  },
  searchResult: {
    border: `1px solid ${C.border1}`,
    background: C.bg,
    borderRadius: 6,
    padding: '7px 9px',
    marginBottom: 6,
    cursor: 'pointer',
    display: 'block',
    textAlign: 'left',
    width: '100%',
    color: C.text,
  },
  small: { fontSize: 11.5, color: C.sub, wordBreak: 'break-word' },
  row: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  toggle: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' },
  badge: {
    display: 'inline-block',
    padding: '1px 6px',
    borderRadius: 999,
    fontSize: 11,
    background: C.layer2,
    color: C.sub,
  },
  issueRow: { padding: '4px 16px', fontSize: 12, borderBottom: `1px solid ${C.border1}` },
}

function kindLabel(kind) {
  const map = { map: '总图', wing: '翼门', room: '室门', corridor: '廊道', page: '页', drawer: '抽屉', inbox: '门厅' }
  return map[kind] || kind
}

function computeBase() {
  try {
    for (const s of document.querySelectorAll('script[src*="/plugins/"]')) {
      const src = s.src || ''
      const idx = src.indexOf('/plugins/')
      if (idx !== -1) return src.slice(0, idx)
    }
    return String(document.location.pathname || '').replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function apiUrl(method) {
  let base = computeBase()
  let query = ''
  const qi = base.indexOf('?')
  if (qi !== -1) {
    query = base.slice(qi)
    base = base.slice(0, qi)
  }
  if (!query && typeof document !== 'undefined' && document.location.search) query = document.location.search
  base = base.replace(/\/+$/, '')
  return `${base}/llm-wiki/api/${method}${query}`
}

async function api(method, payload) {
  const response = await fetch(apiUrl(method), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  })
  let data = null
  try {
    data = await response.json()
  } catch {
    throw new Error(`HTTP ${response.status}`)
  }
  if (!data || data.ok !== true) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`)
  }
  return data.value
}

function PalaceIcon(props) {
  const size = props?.size || 20
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 21h18" />
      <path d="M5 21V9l7-5 7 5v12" />
      <path d="M9 21v-5h6v5" />
      <path d="M9 11h.01M15 11h.01" />
    </svg>
  )
}

function NodeButton({ text, active, onClick, depth = 0 }) {
  return (
    <button
      type="button"
      style={{ ...S.nodeBtn, ...(active ? S.nodeBtnActive : {}), paddingLeft: 6 + depth * 10 }}
      onClick={onClick}
      title={text}
    >
      {text}
    </button>
  )
}

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }))
  const t = ctx.locale.bind(NS)

  function MemoryPalacePage() {
    const [overview, setOverview] = React.useState(null)
    const [palaceId, setPalaceId] = React.useState('user')
    const [tree, setTree] = React.useState(null)
    const [doc, setDoc] = React.useState(null)
    const [draft, setDraft] = React.useState('')
    const [dirty, setDirty] = React.useState(false)
    const [query, setQuery] = React.useState('')
    const [results, setResults] = React.useState(null)
    const [issues, setIssues] = React.useState(null)
    const [error, setError] = React.useState('')
    const [notice, setNotice] = React.useState('')
    const [busy, setBusy] = React.useState(false)
    const [modelChoice, setModelChoice] = React.useState('')
    const [modelGroups, setModelGroups] = React.useState(null)
    const [modelsError, setModelsError] = React.useState('')
    const [budgetDraft, setBudgetDraft] = React.useState('')
    const selectedRef = React.useRef(palaceId)

    selectedRef.current = palaceId

    const fail = (e) => setError(String(e?.message || e))

    async function refreshOverview() {
      try {
        const value = await api('overview')
        setOverview(value)
        if (value?.config) {
          setBudgetDraft((prev) => (prev === '' ? String(value.config.recallBudgetChars || '') : prev))
        }
        return value
      } catch (e) {
        fail(e)
      }
    }

    async function loadModels() {
      setModelsError('')
      try {
        const value = await api('models')
        setModelGroups(value.groups || [])
        if (value.errors?.length) {
          setModelsError(value.errors.map((e) => `${e.provider}: ${e.message}`).join('；'))
        }
      } catch (e) {
        setModelGroups([])
        setModelsError(String(e?.message || e))
      }
    }

    async function loadTree(id) {
      try {
        const value = await api('tree', { palace: id })
        setTree(value.tree)
      } catch (e) {
        fail(e)
      }
    }

    React.useEffect(() => {
      refreshOverview()
      loadTree('user')
      loadModels()
    }, [])

    React.useEffect(() => {
      const c = overview?.config
      if (!c) return
      if (c.compileProvider && c.compileModel) setModelChoice(`${c.compileProvider}\u0000${c.compileModel}`)
      else if (c.compileModel) setModelChoice('__current__')
      else setModelChoice('')
    }, [overview?.config?.compileProvider, overview?.config?.compileModel])

    React.useEffect(() => {
      setTree(null)
      loadTree(palaceId)
    }, [palaceId])

    function changePalace(id) {
      if (id === palaceId) return
      if (dirty && !window.confirm(t('discard'))) return
      setPalaceId(id)
      setDoc(null)
      setDirty(false)
      setIssues(null)
      setResults(null)
      setNotice('')
    }

    async function openDoc(palace, address, { skipDirtyGuard = false } = {}) {
      if (!skipDirtyGuard && dirty && !window.confirm(t('discard'))) return
      setError('')
      try {
        const value = await api('open', { palace, address })
        setDoc({ ...value, localAddress: address })
        setDraft(value.content || '')
        setDirty(false)
        setNotice('')
        if (palace !== selectedRef.current) {
          setPalaceId(palace)
        }
      } catch (e) {
        fail(e)
      }
    }

    async function savePage() {
      if (!doc || !doc.editable) return
      setBusy(true)
      setError('')
      try {
        const value = await api('savePage', {
          palace: palaceId,
          address: doc.localAddress,
          content: draft,
          expectedHash: doc.hash,
        })
        setDoc({ ...doc, content: draft, hash: value.hash })
        setDirty(false)
        setNotice(t('saved'))
        await loadTree(palaceId)
        await refreshOverview()
      } catch (e) {
        fail(e)
      } finally {
        setBusy(false)
      }
    }

    async function doSearch() {
      const q = query.trim()
      if (!q) {
        setResults(null)
        return
      }
      setError('')
      try {
        const value = await api('search', { palace: palaceId, query: q })
        setResults(value.hits || [])
      } catch (e) {
        fail(e)
      }
    }

    async function doCompile() {
      setError('')
      try {
        const value = await api('compile', { palace: palaceId })
        setNotice(value.accepted ? t('compiled') : `${t('pending')}: 0`)
        await refreshOverview()
        setTimeout(() => {
          refreshOverview()
          loadTree(selectedRef.current)
        }, 1500)
        setTimeout(() => {
          refreshOverview()
          loadTree(selectedRef.current)
        }, 6000)
      } catch (e) {
        fail(e)
      }
    }

    async function doLint() {
      setError('')
      try {
        const value = await api('lint', { palace: palaceId })
        setIssues(value.issues || [])
      } catch (e) {
        fail(e)
      }
    }

    async function toggle(key) {
      if (!overview?.config) return
      setError('')
      try {
        await api('updateConfig', { patch: { [key]: !overview.config[key] } })
        await refreshOverview()
      } catch (e) {
        fail(e)
      }
    }

    async function saveConfig() {
      setError('')
      try {
        const c = overview?.config || {}
        let patch
        if (modelChoice === '') {
          patch = { compileProvider: '', compileModel: '' }
        } else if (modelChoice === '__current__') {
          patch = { compileProvider: c.compileProvider || '', compileModel: c.compileModel || '' }
        } else {
          const idx = modelChoice.indexOf('\u0000')
          patch =
            idx > 0
              ? { compileProvider: modelChoice.slice(0, idx), compileModel: modelChoice.slice(idx + 1) }
              : { compileProvider: '', compileModel: modelChoice }
        }
        const budget = Number(budgetDraft)
        if (Number.isFinite(budget) && budget >= 200) patch.recallBudgetChars = Math.floor(budget)
        await api('updateConfig', { patch })
        setNotice(t('modelSaved'))
        await refreshOverview()
      } catch (e) {
        fail(e)
      }
    }

    const palaces = overview?.palaces || []
    const current = palaces.find((p) => p.id === palaceId) || null
    const config = overview?.config || null
    const status = current?.status || null
    const modelGroupsList = modelGroups || []
    const cfgProvider = config?.compileProvider || ''
    const cfgModel = config?.compileModel || ''
    const cfgEncoded = cfgProvider && cfgModel ? `${cfgProvider}\u0000${cfgModel}` : ''
    const cfgKnown = modelGroupsList.some(
      (g) => g.id === cfgProvider && (g.models || []).some((m) => m.id === cfgModel),
    )

    function renderTree() {
      if (!tree) return <div style={{ ...S.small, padding: 6 }}>{t('loading')}</div>
      const hasAny = tree.inbox.length || tree.wings.length || tree.corridors.length
      if (!hasAny) return <div style={{ ...S.small, padding: 6 }}>{t('emptyTree')}</div>
      return (
        <div>
          <div style={S.inboxZone}>
            <NodeButton text={`${t('inbox')}（${tree.inbox.length}）`} active={doc?.localAddress === 'inbox'} onClick={() => openDoc(palaceId, 'inbox')} />
          </div>
          {tree.wings.map((w) => (
            <div key={w.slug} style={{ marginBottom: 8 }}>
              <NodeButton text={`🏛 ${w.title || w.slug}`} active={doc?.localAddress === w.slug} onClick={() => openDoc(palaceId, w.slug)} />
              <div style={S.group}>
                {w.rooms.map((r) => (
                  <div key={r.slug}>
                    <NodeButton
                      text={`🚪 ${r.title || r.slug}`}
                      active={doc?.localAddress === `${w.slug}/${r.slug}`}
                      onClick={() => openDoc(palaceId, `${w.slug}/${r.slug}`)}
                    />
                    <div style={S.group}>
                      {r.pages.map((p) => (
                        <NodeButton
                          key={p.slug}
                          text={`📄 ${p.title || p.slug}`}
                          active={doc?.localAddress === `${w.slug}/${r.slug}/${p.slug}`}
                          onClick={() => openDoc(palaceId, `${w.slug}/${r.slug}/${p.slug}`)}
                        />
                      ))}
                      {r.drawers.map((d) => (
                        <NodeButton
                          key={d.id}
                          text={`🗄 ${d.id}`}
                          active={doc?.localAddress === d.id}
                          onClick={() => openDoc(palaceId, d.id)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {tree.corridors.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={S.zoneTitle}>{t('corridors')}</div>
              {tree.corridors.map((c) => (
                <NodeButton
                  key={c.slug}
                  text={`↔ ${c.title || c.slug}`}
                  active={doc?.localAddress === `corridors/${c.slug}`}
                  onClick={() => openDoc(palaceId, `corridors/${c.slug}`)}
                />
              ))}
            </div>
          )}
        </div>
      )
    }

    return (
      <div style={S.root}>
        <div style={S.topbar}>
          <span style={S.topTitle}>🏛 {t('title')}</span>
          <div style={S.topGroup}>
            <label style={S.small}>{t('palace')}</label>
            <select style={S.select} value={palaceId} onChange={(e) => changePalace(e.target.value)}>
              {palaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.kind === 'user' ? '用户宫' : `工作区宫 · ${p.title.replace(/^工作区宫 · /, '')}`}
                </option>
              ))}
            </select>
          </div>
          <div style={S.topGroup}>
            <input
              style={S.input}
              value={query}
              placeholder={t('searchPlaceholder')}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') doSearch()
              }}
            />
            <button type="button" style={S.btn} onClick={doSearch}>
              {t('search')}
            </button>
          </div>
          <div style={{ flex: 1 }} />
          {status && (
            <span style={S.small}>
              {t('pending')} {status.pending || 0} · {t('lastCompile')} {status.lastCompileAt || t('never')}
            </span>
          )}
          <button type="button" style={S.btnPrimary} onClick={doCompile}>
            {t('compile')}
          </button>
          <button type="button" style={S.btn} onClick={doLint}>
            {t('lint')}
          </button>
          <button
            type="button"
            style={S.btn}
            onClick={() => {
              refreshOverview()
              loadTree(palaceId)
            }}
          >
            {t('refresh')}
          </button>
        </div>

        {notice && <div style={S.notice}>{notice}</div>}
        {error && <div style={S.errorBox}>{t('error')}: {error}</div>}

        <div style={S.body}>
          <div style={S.side}>
            {renderTree()}
            {current && (
              <div style={{ ...S.small, marginTop: 12, borderTop: `1px solid ${C.border1}`, paddingTop: 8 }}>
                <div style={S.zoneTitle}>{t('palaceData')}</div>
                <div>{t('root')}: {current.root}</div>
                <div>室 {current.stats?.rooms || 0} · 页 {current.stats?.pages || 0} · 抽屉 {current.stats?.drawers || 0} · 廊道 {current.stats?.corridors || 0}</div>
              </div>
            )}
            {results && (
              <div style={{ marginTop: 12 }}>
                <div style={S.zoneTitle}>{t('resultsTitle')}</div>
                {results.length === 0 && <div style={S.small}>{t('noResults')}</div>}
                {results.map((hit, i) => (
                  <button
                    key={`${hit.palaceId}-${hit.type}-${hit.address}-${i}`}
                    type="button"
                    style={S.searchResult}
                    onClick={() => openDoc(hit.palaceId, hit.address)}
                  >
                    <div style={{ fontWeight: 600 }}>{hit.title}</div>
                    <div style={S.small}>
                      [{hit.type}] {hit.palaceKind}:{hit.address}
                    </div>
                    {hit.snippet && <div style={S.small}>{hit.snippet}</div>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={S.main}>
            {issues && (
              <div style={{ borderBottom: `1px solid ${C.border1}`, padding: '8px 16px', maxHeight: 180, overflow: 'auto' }}>
                <div style={S.zoneTitle}>{t('issues')}</div>
                {issues.length === 0 && <div style={S.small}>{t('noIssues')}</div>}
                {issues.map((issue, i) => (
                  <div key={i} style={{ fontSize: 12, color: issue.level === 'error' ? C.error : C.sub }}>
                    [{issue.level}] {issue.message}
                  </div>
                ))}
              </div>
            )}
            {!doc ? (
              <div style={S.empty}>{t('empty')}</div>
            ) : (
              <>
                <div style={S.docHead}>
                  <span style={S.badge}>{kindLabel(doc.kind)}</span>
                  <span style={S.docAddr}>
                    {doc.address}
                    {doc.editable ? ` · ${t('editable')}` : ` · ${t('readonly')}`}
                  </span>
                  {doc.editable && (
                    <>
                      <button type="button" style={dirty && !busy ? S.btnPrimary : { ...S.btnPrimary, ...S.btnDisabled }} disabled={!dirty || busy} onClick={savePage}>
                        {t('savePage')}
                      </button>
                    </>
                  )}
                </div>
                {doc.editable ? (
                  <>
                    <div style={S.hint}>{t('pageHint')}</div>
                    <textarea
                      style={S.textarea}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value)
                        setDirty(e.target.value !== (doc.content || ''))
                      }}
                      spellCheck={false}
                    />
                  </>
                ) : (
                  <pre style={S.pre}>{doc.content}</pre>
                )}
              </>
            )}
          </div>
        </div>

        {config && (
          <div style={{ ...S.topbar, borderTop: `1px solid ${C.border1}`, borderBottom: 'none', background: C.layer1 }}>
            <label style={S.toggle}>
              <input type="checkbox" checked={Boolean(config.enabled)} onChange={() => toggle('enabled')} /> {t('toggleMaster')}
            </label>
            <label style={S.toggle}>
              <input type="checkbox" checked={Boolean(config.captureEnabled)} onChange={() => toggle('captureEnabled')} /> {t('toggleCapture')}
            </label>
            <label style={S.toggle}>
              <input type="checkbox" checked={Boolean(config.compileEnabled)} onChange={() => toggle('compileEnabled')} /> {t('toggleCompile')}
            </label>
            <label style={S.toggle}>
              <input type="checkbox" checked={Boolean(config.recallEnabled)} onChange={() => toggle('recallEnabled')} /> {t('toggleRecall')}
            </label>
            <span style={S.small}>{t('compileModel')}:</span>
            <select
              style={{ ...S.select, minWidth: 220 }}
              value={modelChoice}
              onChange={(e) => setModelChoice(e.target.value)}
            >
              <option value="">{t('autoModel')}</option>
              {cfgModel && !cfgProvider && (
                <option value="__current__">{t('manualModel')}: {cfgModel}</option>
              )}
              {cfgProvider && cfgModel && !cfgKnown && (
                <option value={cfgEncoded}>{t('manualModel')}: {cfgProvider} / {cfgModel}</option>
              )}
              {modelGroupsList.map((g) => (
                <optgroup key={g.id} label={g.name || g.id}>
                  {(g.models || []).map((m) => (
                    <option key={`${g.id}:${m.id}`} value={`${g.id}\u0000${m.id}`}>
                      {m.name && m.name !== m.id ? `${m.name}（${m.id}）` : m.id}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" style={S.btn} onClick={loadModels}>
              {t('refreshModels')}
            </button>
            {modelGroups === null && <span style={S.small}>{t('modelsLoading')}</span>}
            {modelGroups && modelGroupsList.length === 0 && !modelsError && (
              <span style={S.small}>{t('noModels')}</span>
            )}
            {modelsError && (
              <span style={{ ...S.small, color: C.warn }}>
                {t('modelsError')}: {modelsError}
              </span>
            )}
            <span style={S.small}>{t('recallBudget')}:</span>
            <input
              style={{ ...S.input, width: 80, minWidth: 64 }}
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
            />
            <button type="button" style={S.btn} onClick={saveConfig}>
              {t('saveConfig')}
            </button>
            {status?.lastError && (
              <span style={{ ...S.small, color: C.error }}>
                {t('lastError')}: {status.lastError}
              </span>
            )}
          </div>
        )}
      </div>
    )
  }

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: 'llm-wiki', order: 8, label: () => t('title') },
      PalaceIcon,
    ),
  )
  ctx.slots.inject('main', () =>
    ctx.slots.register(
      { name: 'main', key: 'llm-wiki' },
      MemoryPalacePage,
    ),
  )
}

export const inject = ['slots', 'locale']
