import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile, readdir, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const require = createRequire(import.meta.url)
const assets = await build({
  absWorkingDir: process.cwd(),
  entryPoints: ['main.tsx', 'app.css'],
  outdir: 'dist',
  bundle: true,
  minify: true,
  jsx: 'automatic',
  entryNames: '[name]-[hash]',
  define: { 'process.env.NODE_ENV': '"production"' },
  target: ['es2020'],
  metafile: true,
  write: false,
  external: ['/Inter.woff2', '/campus.svg'],
})
await mkdir('dist', { recursive: true })
const output = {}
for (const file of await readdir('dist')) {
  if (/^(main|app)-\w+\.(js|css)$/.test(file)) await unlink('dist/' + file)
}
for (const file of assets.outputFiles) {
  const name = file.path.split('/').pop()
  if (!/^(main|app)-\w+\.(js|css)$/.test(name)) throw new Error(name)
  output[name.split('.')[1]] = name
  await writeFile('dist/' + name, file.contents)
}
const admin = '../admin/src/app/'
await copyFile(admin + 'icon.svg', 'dist/icon.svg')
await copyFile(admin + 'fonts/inter-latin-wght-normal.woff2', 'dist/Inter.woff2')
await copyFile('campus.svg', 'dist/campus.svg')
const legal = await Promise.all(
  ['react', 'react-dom', 'lucide-react', 'scheduler'].map(async (n) => {
    const dir = dirname(require.resolve(n + '/package.json'))
    return n + '\n' + (await readFile(join(dir, 'LICENSE'), 'utf8'))
  }),
)
await writeFile(
  'dist/credits.txt',
  legal.join('\n\n') + '\n\nInter\n' + (await readFile(admin + 'fonts/OFL.txt', 'utf8')),
)
const index = (await readFile('index.html', 'utf8'))
  .replace('app.css', output.css)
  .replace('main.js', output.js)
await writeFile('dist/index.html', index)
await writeFile(
  'dist/_headers',
  `/*
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: geolocation=(), camera=(), microphone=()
  Content-Security-Policy: default-src 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'
  Cache-Control: public, max-age=0, must-revalidate
`,
)
console.log('Demo ready', output)
