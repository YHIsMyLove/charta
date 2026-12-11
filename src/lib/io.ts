import type { Graph, GraphEdge, GraphNode } from './types'
import { degreeOf, newId } from './graph'
import { radiusOf } from './layout'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** r 是只读的展示字段：由度数推导，导入时忽略并重新计算 */
export function serializeGraph(g: Graph): string {
  const deg = degreeOf(g)
  const nodes = g.nodes.map((n) => ({ ...n, r: radiusOf(deg.get(n.id) ?? 0) }))
  return JSON.stringify({ version: 1, nodes, edges: g.edges }, null, 2)
}

/** 按本地时区格式化为 YYYY-MM-DD，避免 UTC+8 凌晨出现前一天 */
export function formatLocalDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 信任边界：外部 JSON 一律校验、清洗，非法边直接丢弃 */
export function normalizeGraph(raw: unknown): Graph | null {
  if (!isObj(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return null
  const nodes: GraphNode[] = []
  const ids = new Set<string>()
  for (const n of raw.nodes) {
    if (!isObj(n)) continue
    const { id, label, x, y } = n
    if (typeof id !== 'string' || ids.has(id)) continue
    if (typeof x !== 'number' || typeof y !== 'number') continue
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    ids.add(id)
    nodes.push({ id, label: typeof label === 'string' ? label : '', x, y, pinned: n.pinned === true })
  }
  if (raw.nodes.length > 0 && nodes.length === 0) return null

  const edges: GraphEdge[] = []
  const seen = new Set<string>()
  for (const e of raw.edges) {
    if (!isObj(e)) continue
    const { id, source, target } = e
    if (typeof source !== 'string' || typeof target !== 'string') continue
    if (!ids.has(source) || !ids.has(target) || source === target) continue
    const key = source < target ? `${source}|${target}` : `${target}|${source}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({ id: typeof id === 'string' ? id : newId(), source, target })
  }
  return { nodes, edges }
}

export function parseGraphJSON(text: string): Graph | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  return normalizeGraph(raw)
}
