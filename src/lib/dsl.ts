import type { Graph, GraphEdge, GraphNode } from './types'

export interface DslError {
  /** 1 起始的行号 */
  line: number
  message: string
}

type Endpoint =
  | { kind: 'id'; id: string }
  | { kind: 'decl'; id: string; label: string }
  | { kind: 'anon'; label: string }

/** id 内不允许空格、方括号与 #（# 留给注释） */
const ID_RE = /^[^\s[\]#]+$/
const DIRECTIVE_RE = /^graph\s+(LR|TD|BT|RL)$/i

/** 解析一行中的一个端点：`id`、`id[标签]` 或 `[标签]`；非法返回 null */
function parseEndpoint(text: string): Endpoint | null {
  const s = text.trim()
  if (!s) return null
  const bracket = s.indexOf('[')
  if (bracket < 0) return ID_RE.test(s) ? { kind: 'id', id: s } : null

  const rest = s.slice(bracket).trim()
  // 贪婪匹配到最后一个 ]，标签里允许出现 ]，保证导出后再导入不丢字符
  if (!/^\[[\s\S]*\]$/.test(rest)) return null
  const label = rest.slice(1, -1).trim()
  if (!label) return null

  const id = s.slice(0, bracket).trim()
  if (!id) return { kind: 'anon', label }
  return ID_RE.test(id) ? { kind: 'decl', id, label } : null
}

/**
 * 解析 DSL。非法输入不抛异常：返回已解析出的部分图 + 带行号的错误列表。
 * DSL 不含坐标，返回的节点带确定性的圆环初始坐标，交给力导向布局继续计算。
 */
export function parseDSL(text: string): { graph: Graph; errors: DslError[] } {
  const errors: DslError[] = []
  const nodes: GraphNode[] = []
  const byId = new Map<string, GraphNode>()
  /** 匿名标签 → 自动 id，同一标签复用同一节点 */
  const anonIds = new Map<string, string>()
  const edges: GraphEdge[] = []
  const seenEdges = new Set<string>()
  let anonCount = 0

  const declare = (ep: Endpoint): string => {
    if (ep.kind === 'anon') {
      const known = anonIds.get(ep.label)
      if (known) return known
      let id = `n${++anonCount}`
      while (byId.has(id)) id = `n${++anonCount}`
      anonIds.set(ep.label, id)
      const node: GraphNode = { id, label: ep.label, x: 0, y: 0 }
      byId.set(id, node)
      nodes.push(node)
      return id
    }
    const existing = byId.get(ep.id)
    if (!existing) {
      const node: GraphNode = {
        id: ep.id,
        label: ep.kind === 'decl' ? ep.label : ep.id,
        x: 0,
        y: 0,
      }
      byId.set(ep.id, node)
      nodes.push(node)
    } else if (ep.kind === 'decl') {
      existing.label = ep.label
    }
    return ep.id
  }

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim()
    const line = i + 1
    if (!raw || raw.startsWith('#')) continue

    // 合法的 graph 指令直接忽略；`graph 其他词` 视为错误，但 `graph --- A` 是 id 为 graph 的连线
    if (DIRECTIVE_RE.test(raw)) continue
    if (/^graph\s/i.test(raw) && !raw.includes('---')) {
      errors.push({ line, message: 'graph 方向只能是 LR、TD、BT、RL' })
      continue
    }

    const parts = raw.split(/\s*---\s*/)
    if (parts.length === 1) {
      const ep = parseEndpoint(raw)
      if (!ep) errors.push({ line, message: `无法解析的行：${raw}` })
      else declare(ep)
    } else if (parts.length === 2) {
      const a = parseEndpoint(parts[0])
      const b = parseEndpoint(parts[1])
      if (!a || !b) {
        errors.push({ line, message: '连线格式应为 id --- id，两端可写 id[标签]' })
        continue
      }
      const source = declare(a)
      const target = declare(b)
      if (source === target) continue
      const key = source < target ? `${source}|${target}` : `${target}|${source}`
      if (seenEdges.has(key)) continue
      seenEdges.add(key)
      edges.push({ id: `e${edges.length + 1}`, source, target })
    } else {
      errors.push({ line, message: '一行只能写一条连线' })
    }
  }

  // 确定性初始坐标：均匀铺在圆环上，避免全部重合
  const step = (Math.PI * 2) / Math.max(1, nodes.length)
  const spread = Math.max(140, nodes.length * 22)
  nodes.forEach((n, i) => {
    n.x = Math.cos(i * step) * spread
    n.y = Math.sin(i * step) * spread
  })

  return { graph: { nodes, edges }, errors }
}

/** 序列化为 DSL：不写坐标，不写 pinned；标签与 id 相同时省略方括号 */
export function serializeDSL(graph: Graph): string {
  const nodeLines = graph.nodes.map((n) => (n.label && n.label !== n.id ? `${n.id}[${n.label}]` : n.id))
  const edgeLines = graph.edges.map((e) => `${e.source} --- ${e.target}`)
  return ['graph LR', nodeLines.join('\n'), edgeLines.join('\n')].filter(Boolean).join('\n\n') + '\n'
}
