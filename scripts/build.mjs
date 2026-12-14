#!/usr/bin/env node
/**
 * Build both faces of the Hermod canvas plugin.
 *
 * The Node half and the type declarations come from tsc. The browser half must
 * be a DSH client-module artifact: one script that calls
 * `window.__ModuleLoader__.load({ id, factory, meta })` and resolves the shared
 * module-table identities (React) through the injected `require`. esbuild
 * produces the CommonJS body; this script wraps it in that registration and
 * embeds the compiled stylesheet as deferred metadata.
 */

import { spawnSync } from 'node:child_process'
import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = dirname(fileURLToPath(new URL('.', import.meta.url)))
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const css = await readFile(join(root, 'src/client/styles.css'), 'utf8')

const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
const tsc = spawnSync(process.execPath, [tscBin, '-p', 'tsconfig.build.json'], {
  cwd: root,
  stdio: 'inherit',
})
if (tsc.error !== undefined) {
  console.error(`hermod-canvas: failed to run tsc: ${tsc.error.message}`)
  process.exit(1)
}
if (tsc.status !== 0) process.exit(tsc.status ?? 1)

await rm(join(root, 'lib/client.js'), { force: true })
await mkdir(join(root, 'lib'), { recursive: true })
// Finder/duplicate copies like "client 2.js" pass the `files: ["lib"]`
// whitelist and would otherwise ship stale bundles; remove them every build.
for (const entry of await readdir(join(root, 'lib'))) {
  if (/^client .+\.js$/.test(entry)) {
    await rm(join(root, 'lib', entry), { force: true })
  }
}

const bundle = await build({
  entryPoints: [join(root, 'src/client/index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: false,
  loader: { '.jpg': 'dataurl', '.jpeg': 'dataurl', '.png': 'dataurl' },
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  logLevel: 'silent',
})

const body = bundle.outputFiles[0]?.text
if (body === undefined) {
  console.error('hermod-canvas: esbuild produced no client bundle')
  process.exit(1)
}
if (!body.includes('require("react/jsx-runtime")')) {
  console.error('hermod-canvas: React was inlined; externalization is broken')
  process.exit(1)
}

const client = [
  'window.__ModuleLoader__.load({',
  `  id: ${JSON.stringify(pkg.name)},`,
  '  factory: function (require) {',
  '    var module = { exports: {} };',
  '    var exports = module.exports;',
  body,
  '    if (typeof document !== "undefined") {',
  '      var existing = document.querySelector("style[data-hermod-canvas]");',
  '      if (!existing) {',
  '        var style = document.createElement("style");',
  '        style.setAttribute("data-hermod-canvas", "");',
  `        style.textContent = ${JSON.stringify(css)};`,
  '        document.head.appendChild(style);',
  '      }',
  '    }',
  '    return module.exports;',
  '  },',
  '  meta: function () {',
  '    return {',
  '      stylesheets: {',
  `        'hermod-canvas.css': { text: function () { return ${JSON.stringify(css)} } },`,
  '      },',
  '    };',
  '  },',
  '});',
  '',
].join('\n')

await writeFile(join(root, 'lib/client.js'), client)
console.log(`hermod-canvas: wrote lib/client.js (${Buffer.byteLength(client)} bytes)`)
