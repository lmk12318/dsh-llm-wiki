import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const bundlePath = path.resolve(here, '../lib/client.js')

test('client bundle loads via ModuleLoader and registers sidebar + main slots', () => {
  const code = fs.readFileSync(bundlePath, 'utf8')
  let loaded = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(spec) {
          loaded = spec
        },
      },
    },
    console,
    setTimeout,
    clearTimeout,
  }
  vm.runInNewContext(code, sandbox, { filename: 'lib/client.js' })
  assert.ok(loaded)
  assert.equal(loaded.id, '@lmk/dsh-llm-wiki')
  const fakeReact = {
    createElement(type, props, ...children) {
      return { type, props, children }
    },
    Fragment: 'Fragment',
    useState(init) {
      return [typeof init === 'function' ? init() : init, () => {}]
    },
    useEffect() {},
    useRef(init) {
      return { current: init }
    },
  }
  const exported = loaded.factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected require: ${name}`)
  })
  assert.equal(typeof exported.apply, 'function')
  assert.equal(JSON.stringify(Array.from(exported.inject)), JSON.stringify(['slots', 'locale']))
  const registrations = []
  const ctx = {
    effect(fn) {
      return fn()
    },
    locale: {
      register() {
        return () => {}
      },
      bind() {
        return (key) => key
      },
    },
    slots: {
      inject(name, factory) {
        return factory()
      },
      register(spec, component) {
        registrations.push({ spec, component })
        return () => {}
      },
    },
  }
  exported.apply(ctx)
  const sidebar = registrations.find((r) => r.spec.name === 'sidebar.panellist')
  const main = registrations.find((r) => r.spec.name === 'main')
  assert.ok(sidebar)
  assert.equal(sidebar.spec.id, 'llm-wiki')
  assert.equal(sidebar.spec.order, 8)
  assert.equal(typeof sidebar.component, 'function')
  assert.ok(main)
  assert.equal(main.spec.key, 'llm-wiki')
  assert.equal(typeof main.component, 'function')

  // Initial render with stubbed hooks must not throw.
  const rendered = main.component({})
  assert.ok(rendered && typeof rendered === 'object')
  const icon = sidebar.component({ size: 20, active: true })
  assert.ok(icon && typeof icon === 'object')

  // B8 client fixes: stale-response guard, background refresh, compile poll
  // resilience, config validation, number inputs, and the capture cost hint.
  for (const marker of [
    'openSeqRef',
    'treeSeqRef',
    'visibilitychange',
    'consecutiveErrors',
    '!st.queued',
    'invalidBudget',
    'captureHint',
    'type: "number"',
  ]) {
    assert.ok(code.includes(marker), `client bundle should include ${marker}`)
  }
})
