import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const root = join(import.meta.dir, '..')
const dist = join(root, 'dist')
const outfile = join(root, 'release', 'charta.exe')
const generated = join(root, 'scripts', 'assets.generated.ts')

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])),
  )
  return nested.flat()
}

await Bun.$`bun run build`.cwd(root)

const assets: Record<string, string> = {}
for (const file of await walk(dist)) {
  const urlPath = '/' + relative(dist, file).split(sep).join('/')
  // shortcut: dist 目前全是文本资源；将来加入字体/图片时改 base64 写入
  assets[urlPath] = await readFile(file, 'utf8')
}
await writeFile(
  generated,
  `// 由 scripts/package-win.ts 生成，勿手改\nexport const ASSETS: Record<string, string> = ${JSON.stringify(assets)}\n`,
)

await mkdir(join(root, 'release'), { recursive: true })
await Bun.$`bun build --compile --target=bun-windows-x64 --outfile ${outfile} ${join(root, 'scripts', 'desktop.ts')}`.cwd(root)

const size = (await stat(outfile)).size
console.log(`产物：${outfile}`)
console.log(`大小：${(size / 1024 / 1024).toFixed(1)} MB`)
console.log(`包含资源：${Object.keys(assets).join(', ')}`)
