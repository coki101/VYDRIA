import { access, cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(fileURLToPath(new URL('../', import.meta.url)))
const dist = join(projectRoot, 'dist')
const output = join(projectRoot, 'release', 'namecheap')

const requiredFiles = ['index.html', 'admin.html', 'drive-field.html', 'vydria-mark.svg']
for (const file of requiredFiles) {
  try {
    await access(join(dist, file))
  } catch {
    throw new Error(`Build output is missing dist/${file}. Run npm run build first.`)
  }
}

await rm(output, { recursive: true, force: true })
await mkdir(join(output, 'server'), { recursive: true })
await cp(dist, join(output, 'dist'), { recursive: true })
await cp(join(projectRoot, 'server', 'index.mjs'), join(output, 'server', 'index.mjs'))
await cp(join(projectRoot, 'server', 'drive.mjs'), join(output, 'server', 'drive.mjs'))
await writeFile(join(output, 'app.js'), "import './server/index.mjs'\n")
await writeFile(
  join(output, 'package.json'),
  `${JSON.stringify(
    {
      name: 'vydria-namecheap',
      private: true,
      type: 'module',
      engines: { node: '>=22.13' },
      scripts: { start: 'node app.js' },
    },
    null,
    2
  )}\n`
)

const { build } = await import('esbuild')
await cp(join(projectRoot, 'server', 'sales.mjs'), join(output, 'server', 'sales.mjs'))
await build({
  entryPoints: [join(projectRoot, 'server', 'transaction.mjs')],
  platform: 'node',
  format: 'cjs',
  bundle: true,
  minify: true,
  outfile: join(output, 'server', 'transaction.cjs'),
})
await writeFile(
  join(output, 'server', 'transaction.mjs'),
  "import sale from './transaction.cjs'\nexport const {payment,treasury,bs58}=sale\n"
)
console.log(`Namecheap package ready: ${output}`)
console.log('Upload the package contents to the cPanel Node.js application root.')
