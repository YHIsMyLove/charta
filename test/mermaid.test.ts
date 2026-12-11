import { describe, expect, test } from 'bun:test'
import { mergeParsed, parseMermaid, toMermaid } from '../src/lib/mermaid'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

describe('mermaid', () => {
  test('解析 A --> B 链式语法', () => {
    const p = parseMermaid('A --> B\nB --> C')
    expect(p.nodes.map((n) => n.label)).toEqual(['A', 'B', 'C'])
    expect(p.edges).toHaveLength(2)
  })

  test('解析带引号标签', () => {
    const p = parseMermaid('A["想法 一"] --> B')
    expect(p.nodes).toEqual([
      { key: 'A', label: '想法 一' },
      { key: 'B', label: 'B' },
    ])
  })

  test('忽略注释与 flowchart 头部', () => {
    const p = parseMermaid('%% 注释\nflowchart LR\nA --> B')
    expect(p.nodes).toHaveLength(2)
    expect(p.edges).toHaveLength(1)
  })

  test('往返：序列化后再解析，标签与连线不丢', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(0, 0, 'Alpha', 'a'))
    g = addNode(g, createNode(100, 0, 'Beta', 'b'))
    g = addNode(g, createNode(50, 50, '中文 节点', 'c'))
    g = addEdge(g, 'a', 'b', 'e1')
    g = addEdge(g, 'b', 'c', 'e2')

    const text = toMermaid(g)
    const p = parseMermaid(text)

    expect(p.nodes.map((n) => n.label).sort()).toEqual(['Alpha', 'Beta', '中文 节点'].sort())
    expect(p.edges).toHaveLength(2)
  })

  test('合并：同标签节点复用、重复连线去重', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(0, 0, 'A', 'a'))

    const once = mergeParsed(g, parseMermaid('A --> B'), { x: 0, y: 0 })
    expect(once.nodes).toHaveLength(2)
    expect(once.edges).toHaveLength(1)

    const twice = mergeParsed(once, parseMermaid('A --> B'), { x: 0, y: 0 })
    expect(twice.nodes).toHaveLength(2)
    expect(twice.edges).toHaveLength(1)
  })

  test('空文本解析为空结果', () => {
    expect(parseMermaid('')).toEqual({ nodes: [], edges: [] })
    expect(toMermaid(emptyGraph())).toBe('')
  })
})
