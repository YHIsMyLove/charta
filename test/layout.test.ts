import { describe, expect, test } from 'bun:test'
import { stepLayout } from '../src/lib/layout'
import { nodeExtent } from '../src/lib/node-shape'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import type { Graph, Vec } from '../src/lib/types'

describe('layout', () => {
  test('pinned 节点保持不动', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, { ...createNode(10, 10, 'A', 'a'), pinned: true })
    g = addNode(g, createNode(20, 10, 'B', 'b'))
    g = addEdge(g, 'a', 'b', 'e1')

    const res = stepLayout(g, new Map<string, Vec>(), 1)
    const a = res.nodes.find((n) => n.id === 'a')!
    expect(a.x).toBe(10)
    expect(a.y).toBe(10)
    const b = res.nodes.find((n) => n.id === 'b')!
    expect(b.x).not.toBe(20)
  })

  test('不修改入参且不产生 NaN', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(0, 0, 'A', 'a'))
    g = addNode(g, createNode(0, 0, 'B', 'b'))
    g = addEdge(g, 'a', 'b', 'e1')

    const res = stepLayout(g, new Map<string, Vec>(), 1)
    for (const n of res.nodes) {
      expect(Number.isFinite(n.x)).toBe(true)
      expect(Number.isFinite(n.y)).toBe(true)
    }
    expect(g.nodes[0].x).toBe(0)
    expect(g.nodes[1].x).toBe(0)
    for (const n of res.nodes) {
      expect(Math.hypot(n.x, n.y)).toBeGreaterThan(0.5)
    }
  })

  test('多次迭代后连线长度收敛在合理范围', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(0, 0, 'A', 'a'))
    g = addNode(g, createNode(0, 0, 'B', 'b'))
    g = addEdge(g, 'a', 'b', 'e1')

    let vel = new Map<string, Vec>()
    let alpha = 1
    let nodes = g.nodes
    for (let i = 0; i < 200; i++) {
      const res = stepLayout({ nodes, edges: g.edges }, vel, alpha)
      nodes = res.nodes
      vel = res.vel
      alpha *= 0.97
    }
    const d = Math.hypot(nodes[0].x - nodes[1].x, nodes[0].y - nodes[1].y)
    expect(d).toBeGreaterThan(nodeExtent('A') + nodeExtent('B'))
    expect(d).toBeLessThan(400)
  })
})
