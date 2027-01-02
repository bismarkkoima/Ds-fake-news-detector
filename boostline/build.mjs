// Bundles everything into one offline page: dist/index.html
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'

mkdirSync('dist/tests', { recursive: true })
// the HEIF encoder runs beside the page, so it travels as text
const heif = { name: 'heif', setup(b) { b.onResolve({ filter: /^heif:code$/ }, () => ({ path: 'heif', namespace: 'heif' })); b.onLoad({ filter: /.*/, namespace: 'heif' }, () => ({ contents: readFileSync('vendor/heif/heif.js', 'utf8'), loader: 'text' })) } }
if (process.argv.includes('--test')) {
  await build({ entryPoints: readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => 'tests/' + f), bundle: true, platform: 'node', format: 'esm', outdir: 'dist/tests', outExtension: { '.js': '.mjs' }, plugins: [heif] })
  for (let i = 0; i < 4; i++) copyFileSync('dist/tests/parts.test.mjs', `dist/tests/parts-${i}.test.mjs`) // the long test runs as four shares side by side
  rmSync('dist/tests/parts.test.mjs')
} else {
  const js = (await build({ entryPoints: ['src/boot.ts'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, plugins: [heif] })).outputFiles[0].text
  const css = (await build({ entryPoints: ['src/style.css'], bundle: true, minify: true, write: false, loader: { '.woff2': 'dataurl', '.woff': 'empty' } })).outputFiles[0].text
  const html = readFileSync('src/index.html', 'utf8')
    .replace('/*CSS*/', () => css.replace(/<\/style/g, '<\\/style'))
    .replace('/*JS*/', () => js.replace(/<\/script/g, '<\\/script'))
  writeFileSync('dist/index.html', html)
  console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`)
}
