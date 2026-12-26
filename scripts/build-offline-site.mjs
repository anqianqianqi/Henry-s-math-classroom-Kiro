/**
 * Builds the offline website into dist-offline/ (index.html and assets/).
 *
 *   npm run build:offline
 *
 * Copy the result to ClassLand\Apps\Website. It is one plain script, not a
 * module, because browsers refuse modules in a page opened by double-click.
 */

import { build } from 'esbuild'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'dist-offline')

await rm(out, { recursive: true, force: true })
await mkdir(out)
await build({
  entryPoints: { site: join(root, 'offline/main.tsx') },
  outdir: join(out, 'assets'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { '@/lib/supabase/client': join(root, 'offline/noDatabase.ts'), '@': root },
  loader: { '.woff2': 'file' },
  plugins: [{
    name: 'public-files',
    setup: b => b.onResolve({ filter: /^\/land\/fonts\// }, a => ({ path: join(root, 'public', a.path) })),
  }],
})
await writeFile(join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>ClassLand</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="assets/site.css">
</head>
<body>
<div id="root"></div>
<script src="assets/site.js"></script>
</body>
</html>
`)
console.log('Built dist-offline')
