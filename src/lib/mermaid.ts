import type { Graph, GraphNode, Vec } from './types'
import { addEdge, newId } from './graph'

/** 可作为裸 token 的标签（字母、数字、下划线、连字符等不含空白的写法） */
const BARE = /^[\p{L}\p{N}_-]+$/u
const TOKEN = /^([^\s[\]"]+)\s*(?:\[\s*"([^"]*)"\s*\])?$/

export interface ParsedNode {
  key: string
  label: string
}

export interface ParsedEdge {
  source: string
  target: string
}

export interface Parsed {
  nodes: ParsedNode[]
  edges: ParsedEdge[]
}

/**
 * 图谱 → Mermaid 风格文本：
 *   可读标签直接作为 token，其余用 n1["带空格的标签"] 形式。
 * shortcut: 标签里的双引号导出成单引号，无法无损还原；需要时再引入转义。
 */
export function toMermaid(g: Graph): string {
  const used = new Set<string>()
  const tokens = new Map<string, string>()
  const lines: string[] = []

  for (const [i, n] of g.nodes.entries()) {
    let token = n.label.trim()
    if (!BARE.test(token) || used.has(token)) {
      let j = i + 1
      token = `n${j}`
      while (used.has(token)) token = `n${++j}`
    }
    used.add(token)
    tokens.set(n.id, token)
    if (token !== n.label) lines.push(`${token}["${n.label.replace(/"/g, "'")}"]`)
  }
  for (const e of g.edges) {
    const s = tokens.get(e.source)
    const t = tokens.get(e.target)
    if (s && t) lines.push(`${s} --> ${t}`)
  }
  return lines.join('\n')
}

/** 解析 `A --> B`、`A[标签] --> B`，支持一行多段链式写法 */
export function parseMermaid(text: string): Parsed {
  const nodeMap = new Map<string, string>()
  const edges: ParsedEdge[] = []
  const seen = new Set<string>()

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('%%')) continue
    if (/^(graph|flowchart)\b/i.test(line)) continue
    if (/^(classDef|style|linkStyle|click|subgraph|end)\b/i.test(line)) continue

    const parts = line.split('-->').map((p) => p.trim())

    // 单独一行的节点定义（序列化时带引号标签会这样输出）
    if (parts.length < 2) {
      const m = TOKEN.exec(parts[0])
      if (m && !nodeMap.has(m[1])) nodeMap.set(m[1], m[2] !== undefined ? m[2] : m[1])
      continue
    }

    const lineNodes: ParsedNode[] = []
    let valid = true
    for (const part of parts) {
      const m = TOKEN.exec(part)
      if (!m) {
        valid = false
        break
      }
      const key = m[1]
      const label = m[2] !== undefined ? m[2] : key
      if (!nodeMap.has(key)) lineNodes.push({ key, label })
    }
    if (!valid) continue

    for (const n of lineNodes) nodeMap.set(n.key, n.label)

    for (let i = 0; i + 1 < parts.length; i++) {
      const a = TOKEN.exec(parts[i])![1]
      const b = TOKEN.exec(parts[i + 1])![1]
      if (a === b) continue
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({ source: a, target: b })
    }
  }

  return { nodes: [...nodeMap].map(([key, label]) => ({ key, label })), edges }
}

/**
 * 把解析结果合并进现有图谱：标签相同的节点复用，其余按环形排布新建；
 * 重复连线由 addEdge 去重。
 */
export function mergeParsed(g: Graph, parsed: Parsed, center: Vec): Graph {
  const nodes = [...g.nodes]
  const byLabel = new Map<string, string>()
  for (const n of nodes) if (!byLabel.has(n.label)) byLabel.set(n.label, n.id)

  const keyToId = new Map<string, string>()
  parsed.nodes.forEach((pn, i) => {
    const existing = byLabel.get(pn.label)
    if (existing) {
      keyToId.set(pn.key, existing)
      return
    }
    const angle = (i / Math.max(1, parsed.nodes.length)) * Math.PI * 2
    const r = 140 + Math.min(120, parsed.nodes.length * 6)
    const node: GraphNode = {
      id: newId(),
      label: pn.label,
      x: center.x + Math.cos(angle) * r,
      y: center.y + Math.sin(angle) * r,
    }
    byLabel.set(pn.label, node.id)
    keyToId.set(pn.key, node.id)
    nodes.push(node)
  })

  let result: Graph = { nodes, edges: [...g.edges] }
  for (const pe of parsed.edges) {
    const s = keyToId.get(pe.source)
    const t = keyToId.get(pe.target)
    if (s && t) result = addEdge(result, s, t)
  }
  return result
}
