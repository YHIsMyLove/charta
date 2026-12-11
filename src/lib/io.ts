import type { Graph, GraphEdge, GraphNode } from './types'
import { newId } from './graph'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export function serializeGraph(g: Graph): string {
  return JSON.stringify({ version: 1, nodes: g.nodes, edges: g.edges }, null, 2)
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
