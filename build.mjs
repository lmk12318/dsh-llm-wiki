// Build the self-contained Host entry (lib/index.js) and the browser panel bundle (lib/client.js).
// Usage: node build.mjs
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'))

const dshInstall = process.env.DSH_INSTALL_DIR
const installNodeModules = dshInstall
  ? resolve(dshInstall, '..', '..')
  : '/vol1/@appdata/Harness/server/0.3.0-rc.4/node_modules'
const profileNodeModules = process.env.DSH_PROFILE_DIR
  ? resolve(process.env.DSH_PROFILE_DIR, 'node_modules')
  : undefined

const nodePaths = [resolve(here, 'node_modules'), installNodeModules]
if (profileNodeModules) nodePaths.push(profileNodeModules)

const common = { bundle: true, logLevel: 'warning', nodePaths, minify: false, sourcemap: false }

await build({
  ...common,
  entryPoints: [resolve(here, 'src/index.js')],
  format: 'esm',
  platform: 'node',
  target: ['node22'],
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

console.log('built lib/index.js + lib/client.js')