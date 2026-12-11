import { describe, expect, test } from 'bun:test'
import {
  addEdge,
  addNode,
  cloneSubgraph,
  createNode,
  degreeOf,
  emptyGraph,
  hasEdge,
  removeNodes,
  renameNode,
} from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

const twoNodes = (): Graph => {
  let g = emptyGraph()
  g = addNode(g, createNode(0, 0, 'A', 'a'))
  g = addNode(g, createNode(10, 0, 'B', 'b'))
  return g
}

describe('graph', () => {
  test('建节点', () => {
    const g = addNode(emptyGraph(), createNode(10, 20, '想法', 'n1'))
    expect(g.nodes).toHaveLength(1)
    expect(g.nodes[0]).toMatchObject({ id: 'n1', label: '想法', x: 10, y: 20 })
    expect(g.edges).toHaveLength(0)
  })

  test('连线去重：无向且无自环', () => {
    let g = twoNodes()
    g = addEdge(g, 'a', 'b', 'e1')
    g = addEdge(g, 'b', 'a', 'e2')
    g = addEdge(g, 'a', 'a', 'e3')
    expect(g.edges).toHaveLength(1)
    expect(g.edges[0].source).toBe('a')
    expect(hasEdge(g, 'b', 'a')).toBe(true)
    expect(hasEdge(g, 'a', 'c')).toBe(false)
  })

  test('删除节点连带删除其连线', () => {
    let g = twoNodes()
    g = addEdge(g, 'a', 'b', 'e1')
    const after = removeNodes(g, ['a'])
    expect(after.nodes.map((n) => n.id)).toEqual(['b'])
    expect(after.edges).toHaveLength(0)
  })

  test('度数统计包含孤立节点', () => {
    let g = twoNodes()
    g = addNode(g, createNode(0, 0, 'C', 'c'))
    g = addEdge(g, 'a', 'b', 'e1')
    const deg = degreeOf(g)
    expect(deg.get('a')).toBe(1)
    expect(deg.get('b')).toBe(1)
    expect(deg.get('c')).toBe(0)
  })

  test('改名不影响其他节点', () => {
    const g = renameNode(twoNodes(), 'a', '新名字')
    expect(g.nodes.find((n) => n.id === 'a')!.label).toBe('新名字')
    expect(g.nodes.find((n) => n.id === 'b')!.label).toBe('B')
  })

  test('复制子图：id 重映射、保留内部连线、丢弃外部连线', () => {
    let g = twoNodes()
    g = addNode(g, createNode(100, 0, 'C', 'c'))
    g = addEdge(g, 'a', 'b', 'e1')
    g = addEdge(g, 'b', 'c', 'e2')
    const copy = cloneSubgraph(g.nodes.slice(0, 2), g.edges, { x: 40, y: 40 })
    expect(copy.nodes).toHaveLength(2)
    expect(copy.nodes.every((n) => !['a', 'b'].includes(n.id))).toBe(true)
    expect(copy.nodes[0]).toMatchObject({ label: 'A', x: 40, y: 40 })
    expect(copy.edges).toHaveLength(1)
    const ids = new Set(copy.nodes.map((n) => n.id))
    expect(ids.has(copy.edges[0].source)).toBe(true)
    expect(ids.has(copy.edges[0].target)).toBe(true)
  })
})
