import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import * as esbuild from 'esbuild'

const watch = process.argv.includes('--watch')
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
copyFileSync('index.html', 'dist/index.html')

const context = await esbuild.context({
  entryPoints: ['src/main.tsx'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  splitting: true, // lazy() screens become separate files
  minify: !watch,
  logLevel: 'info',
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
})

if (watch) {
  await context.watch()
  await context.serve({ servedir: 'dist', port: 3000 })
} else {
  await context.rebuild()
  await context.dispose()
}
