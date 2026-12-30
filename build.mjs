// Build the Host entry (lib/index.js) and the browser panel bundle (lib/client.js).
// Usage: node build.mjs
import { build } from 'esbuild'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'))

/** Resolve the node_modules directory that holds the running DSH's @deepseek-ai/* packages. */
function resolveInstallNodeModules() {
  const candidates = []
  const push = (dir) => {
    if (!dir) return
    const abs = resolve(dir)
    if (!candidates.includes(abs)) candidates.push(abs)
  }
  // 1. Explicit DSH_INSTALL_DIR (may point at the CLI package, node_modules, or the server root).
  const dshInstall = process.env.DSH_INSTALL_DIR
  if (dshInstall) {
    let dir = resolve(dshInstall)
    // Walk up a few levels looking for a node_modules that contains @deepseek-ai/dsh-llm.
    for (let i = 0; i < 5; i++) {
      if (basename(dir) === 'node_modules') push(dir)
      push(resolve(dir, 'node_modules'))
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  // 2. Profile node_modules (link-installed plugins resolve host packages from here).
  if (process.env.DSH_PROFILE_DIR) {
    push(resolve(process.env.DSH_PROFILE_DIR, 'node_modules'))
  }
  // 3. Local node_modules (developer symlinks) and require-resolution from this package.
  push(resolve(here, 'node_modules'))
  try {
    const req = createRequire(import.meta.url)
    const hit = req.resolve('@deepseek-ai/dsh-llm/package.json', { paths: [here, process.cwd()] })
    push(resolve(hit, '..', '..', '..'))
  } catch {
    // optional fallback
  }
  const found = candidates.find((dir) => existsSync(resolve(dir, '@deepseek-ai', 'dsh-llm', 'package.json')))
  if (!found) {
    throw new Error(
      '找不到宿主 @deepseek-ai/* 依赖：请设置 DSH_INSTALL_DIR（指向 DSH 安装目录或 node_modules），或先在插件目录安装 peerDependencies。',
    )
  }
  return found
}

const installNodeModules = resolveInstallNodeModules()
const profileNodeModules = process.env.DSH_PROFILE_DIR
  ? resolve(process.env.DSH_PROFILE_DIR, 'node_modules')
  : undefined

const nodePaths = [resolve(here, 'node_modules'), installNodeModules]
if (profileNodeModules) nodePaths.push(profileNodeModules)

const common = { bundle: true, logLevel: 'warning', nodePaths, minify: false, sourcemap: false }

// Host: keep @deepseek-ai/* external so the plugin shares the host's single module instances
// (schemastery, dsh-llm BlockAssembler, dsh-tools) instead of inlining a second copy.
await build({
  ...common,
  entryPoints: [resolve(here, 'src/index.js')],
  format: 'esm',
  platform: 'node',
  target: ['node22'],
  external: ['@deepseek-ai/*'],
  outfile: resolve(here, 'lib/index.js'),
})

const clientResult = await build({
  ...common,
  entryPoints: [resolve(here, 'src/client.jsx')],
  format: 'cjs',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  external: ['react'],
  write: false,
  outfile: resolve(here, 'lib/client.bundle.cjs'),
})
const clientCode = clientResult.outputFiles[0].text
const wrapped =
  'window.__ModuleLoader__.load({\n' +
  `  id: ${JSON.stringify(pkg.name)},\n` +
  '  factory: (require) => {\n' +
  '    var module = { exports: {} };\n' +
  '    var exports = module.exports;\n' +
  clientCode +
  '\n    var __flat = {};\n' +
  '    for (var __k in module.exports) __flat[__k] = module.exports[__k];\n' +
  "    Object.defineProperty(__flat, Symbol.toStringTag, { value: 'Module' });\n" +
  '    return __flat;\n' +
  '  },\n' +
  '});\n'
writeFileSync(resolve(here, 'lib/client.js'), wrapped, 'utf8')

console.log(`built lib/index.js + lib/client.js (host deps from ${installNodeModules})`)
