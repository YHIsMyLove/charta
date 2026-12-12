// 把 .charta 渲染成 SVG/PNG：复用应用同一套 DSL 解析与力导向布局，保证图与应用内一致
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { parseDSL } from '../src/lib/dsl'
import { stepLayout, radiusOf } from '../src/lib/layout'
import { degreeOf } from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

const input = resolve(process.argv[2] ?? 'examples/charta-project-map.charta')
const svgPath = resolve(process.argv[3] ?? 'docs/charta-project-map.svg')
const pngPath = svgPath.replace(/\.svg$/, '.png')

const { graph, errors } = parseDSL(await readFile(input, 'utf8'))
if (errors.length) {
  console.error(errors.map((e) => `第 ${e.line} 行：${e.message}`).join('\n'))
  process.exit(1)
}

// 与画布一致：alpha 从 1 按 0.97 衰减到 0.02 停止
let g: Graph = graph
let vel = new Map()
for (let alpha = 1; alpha >= 0.02; alpha *= 0.97) {
  const r = stepLayout(g, vel, alpha)
  g = { ...g, nodes: r.nodes }
  vel = r.vel
}

// 文档图静态展示：整体拉开坐标，否则长标签在固定字体下会互相压住
const SPREAD = 2.2
const cx = g.nodes.reduce((s, n) => s + n.x, 0) / g.nodes.length
const cy = g.nodes.reduce((s, n) => s + n.y, 0) / g.nodes.length
g = {
  ...g,
  nodes: g.nodes.map((n) => ({ ...n, x: (n.x - cx) * SPREAD + cx, y: (n.y - cy) * SPREAD + cy })),
}

const deg = degreeOf(g)
const radius = (id: string) => radiusOf(deg.get(id) ?? 0)
const byId = new Map(g.nodes.map((n) => [n.id, n]))

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const pad = 150
const xs = g.nodes.map((n) => n.x)
const ys = g.nodes.map((n) => n.y)
const minX = Math.min(...xs) - pad
const minY = Math.min(...ys) - pad
const width = Math.ceil(Math.max(...xs) - minX + pad)
const height = Math.ceil(Math.max(...ys) - minY + pad)

const edges = g.edges
  .map((e) => {
    const a = byId.get(e.source)
    const b = byId.get(e.target)
    if (!a || !b) return ''
    const ra = radius(a.id)
    const rb = radius(b.id)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.hypot(dx, dy) || 1
    const ux = dx / d
    const uy = dy / d
    const sx = a.x + ux * ra
    const sy = a.y + uy * ra
    const ex = b.x - ux * rb
    const ey = b.y - uy * rb
    const bow = Math.min(40, d * 0.12)
    const mx = (sx + ex) / 2 - uy * bow
    const my = (sy + ey) / 2 + ux * bow
    return `<path d="M${sx},${sy} Q${mx},${my} ${ex},${ey}" fill="none" stroke="#3a3c55" stroke-width="1.5"/>`
  })
  .join('\n')

const nodes = g.nodes
  .map((n) => {
    const r = radius(n.id)
    return `<g><circle cx="${n.x}" cy="${n.y}" r="${r}" fill="#1c1c2b" stroke="#3a3c52" stroke-width="1.5"/><text x="${n.x}" y="${n.y + r + 17}" text-anchor="middle" fill="rgba(230,231,240,0.72)" font-size="12">${esc(n.label)}</text></g>`
  })
  .join('\n')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}">
<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#0c0c12"/>
<g font-family="'Microsoft YaHei', system-ui, sans-serif">${edges}
${nodes}</g>
</svg>
`

await mkdir(dirname(svgPath), { recursive: true })
await writeFile(svgPath, svg)

const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
]
const browser = browsers.find((p) => existsSync(p))
if (!browser) {
  console.log(`未找到 Edge/Chrome，仅生成 SVG：${svgPath}`)
  process.exit(0)
}

const proc = Bun.spawn(
  [
    browser,
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    `--screenshot=${pngPath}`,
    `file:///${svgPath.replace(/\\/g, '/')}`,
  ],
  { stdout: 'ignore', stderr: 'ignore' },
)
await proc.exited

console.log(`SVG：${svgPath}`)
console.log(`PNG：${pngPath}`)
console.log(`节点 ${g.nodes.length} · 连线 ${g.edges.length} · ${width}×${height}`)
