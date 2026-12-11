import type { Graph, GraphEdge, GraphNode, Vec } from './types'

export const newId = (): string => Math.random().toString(36).slice(2, 10)

export const emptyGraph = (): Graph => ({ nodes: [], edges: [] })

/**
 * 深拷贝。用 JSON 而非 structuredClone：入参可能是 Vue 响应式 Proxy，
 * structuredClone 会抛 DataCloneError，而图数据本身就是 JSON 安全的。
 */
export const cloneGraph = (g: Graph): Graph => JSON.parse(JSON.stringify(g)) as Graph

export function createNode(x: number, y: number, label = '', id = newId()): GraphNode {
  return { id, label, x, y }
}

export function addNode(g: Graph, node: GraphNode): Graph {
  return { nodes: [...g.nodes, node], edges: g.edges }
}

export function renameNode(g: Graph, id: string, label: string): Graph {
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, label } : n)) }
}

export function setNodePinned(g: Graph, id: string, pinned: boolean): Graph {
  return {
    ...g,
    nodes: g.nodes.map((n) => (n.id === id ? { ...n, pinned: pinned ? true : undefined } : n)),
  }
}

/** 连线是无向的：A-B 与 B-A 视为同一条 */
export function hasEdge(g: Graph, a: string, b: string): boolean {
  return g.edges.some(
    (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
  )
}

export function addEdge(g: Graph, source: string, target: string, id = newId()): Graph {
  if (source === target || hasEdge(g, source, target)) return g
  const edge: GraphEdge = { id, source, target }
  return { ...g, edges: [...g.edges, edge] }
}

export function removeNodes(g: Graph, ids: string[]): Graph {
  const gone = new Set(ids)
  return {
    nodes: g.nodes.filter((n) => !gone.has(n.id)),
    edges: g.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
  }
}

export function removeEdges(g: Graph, ids: string[]): Graph {
  const gone = new Set(ids)
  return { ...g, edges: g.edges.filter((e) => !gone.has(e.id)) }
}

export function degreeOf(g: Graph): Map<string, number> {
  const deg = new Map(g.nodes.map((n) => [n.id, 0]))
  for (const e of g.edges) {
    if (deg.has(e.source)) deg.set(e.source, deg.get(e.source)! + 1)
    if (deg.has(e.target)) deg.set(e.target, deg.get(e.target)! + 1)
  }
  return deg
}

export function centroid(g: Graph): Vec {
  if (!g.nodes.length) return { x: 0, y: 0 }
  let x = 0
  let y = 0
  for (const n of g.nodes) {
    x += n.x
    y += n.y
  }
  return { x: x / g.nodes.length, y: y / g.nodes.length }
}

/** 复制一批节点（新 id、整体平移），只保留它们之间的内部连线 */
export function cloneSubgraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  offset: Vec,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const remap = new Map<string, string>()
  const copiedNodes = nodes.map((n) => {
    const id = newId()
    remap.set(n.id, id)
    return { ...n, id, x: n.x + offset.x, y: n.y + offset.y }
  })
  const copiedEdges = edges
    .filter((e) => remap.has(e.source) && remap.has(e.target))
    .map((e) => ({ id: newId(), source: remap.get(e.source)!, target: remap.get(e.target)! }))
  return { nodes: copiedNodes, edges: copiedEdges }
}
