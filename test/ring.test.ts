import { describe, expect, test } from 'bun:test'
import { arrangeChildren, COLLISION_GAP, LINK_REST } from '../src/lib/layout'
import { nodeExtent } from '../src/lib/node-shape'
import { addEdge, addNode, createNode, emptyGraph, removeNodes } from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

const TOL = 1e-6

/** 一个父节点 + 若干子节点的星形图，父节点在 (100, 200) */
function star(labels: string[]): Graph {
  let g: Graph = addNode(emptyGraph(), createNode(100, 200, '父母节点', 'p'))
  labels.forEach((label, i) => {
    g = addNode(g, createNode(0, 0, label, `c${i}`))
    g = addEdge(g, 'p', `c${i}`)
  })
  return g
}

const nodeOf = (g: Graph, id: string) => g.nodes.find((n) => n.id === id)!

/** 屏幕视觉角度：正东为 0，逆时针为正（y 轴向下） */
function angleOf(g: Graph, id: string): number {
  const p = nodeOf(g, 'p')
  const c = nodeOf(g, id)
  const a = Math.atan2(p.y - c.y, c.x - p.x)
  return a < 0 ? a + 2 * Math.PI : a
}

function dist(g: Graph, a: string, b: string): number {
  const na = nodeOf(g, a)
  const nb = nodeOf(g, b)
  return Math.hypot(na.x - nb.x, na.y - nb.y)
}

describe('arrangeChildren', () => {
  test('N=0 时原样返回', () => {
    const g = star([])
    expect(arrangeChildren(g, 'p')).toEqual(g)
  })

  test('父节点不存在时原样返回', () => {
    const g = star(['A'])
    expect(arrangeChildren(g, 'nope')).toEqual(g)
  })

  test('N=1：子节点在父节点正右，距离为端点半径 + 连线静止长度', () => {
    const g = arrangeChildren(star(['子一']), 'p')
    const p = nodeOf(g, 'p')
    const c = nodeOf(g, 'c0')
    const r = nodeExtent('父母节点') + nodeExtent('子一') + LINK_REST
    expect(c.x - p.x).toBeCloseTo(r, 9)
    expect(Math.abs(c.y - p.y)).toBeLessThan(TOL)
  })

  test('N=2：两子节点与父节点等高，分居左右且等距', () => {
    const g = arrangeChildren(star(['甲', '乙']), 'p')
    const p = nodeOf(g, 'p')
    const a = nodeOf(g, 'c0')
    const b = nodeOf(g, 'c1')
    expect(Math.abs(a.y - p.y)).toBeLessThan(TOL)
    expect(Math.abs(b.y - p.y)).toBeLessThan(TOL)
    expect(a.x - p.x).toBeGreaterThan(0)
    expect(b.x - p.x).toBeLessThan(0)
    expect(dist(g, 'p', 'c0')).toBeCloseTo(dist(g, 'p', 'c1'), 6)
  })

  for (const n of [3, 4, 5]) {
    test(`N=${n}：等距且相邻夹角为 2π/${n}`, () => {
      const labels = Array.from({ length: n }, (_, i) => `节点${i}`)
      const g = arrangeChildren(star(labels), 'p')
      const step = (2 * Math.PI) / n
      const r = dist(g, 'p', 'c0')
      for (let i = 0; i < n; i++) {
        expect(dist(g, 'p', `c${i}`)).toBeCloseTo(r, 6)
        const off = angleOf(g, `c${i}`) - i * step
        const wrapped = Math.atan2(Math.sin(off), Math.cos(off))
        expect(Math.abs(wrapped)).toBeLessThan(TOL)
      }
    })
  }

  test('scale 参数按倍数放大半径（留给按层深加宽）', () => {
    const base = arrangeChildren(star(['A', 'B']), 'p')
    const wide = arrangeChildren(star(['A', 'B']), 'p', 2)
    expect(dist(wide, 'p', 'c0')).toBeCloseTo(dist(base, 'p', 'c0') * 2, 6)
  })

  test('父节点与无关节点坐标不变，且不修改入参', () => {
    let g = star(['A', 'B'])
    g = addNode(g, createNode(7, 9, '无关', 'other'))
    const before = JSON.parse(JSON.stringify(g))
    const out = arrangeChildren(g, 'p')
    expect(nodeOf(out, 'p')).toEqual(nodeOf(g, 'p'))
    expect(nodeOf(out, 'other').x).toBe(7)
    expect(nodeOf(out, 'other').y).toBe(9)
    expect(g).toEqual(before)
  })

  test('已有 2 个子节点时新增第 3 个，三者重新等分', () => {
    const two = arrangeChildren(star(['A', 'B']), 'p')
    let g: Graph = addNode(two, createNode(0, 0, 'C', 'c2'))
    g = addEdge(g, 'p', 'c2')
    g = arrangeChildren(g, 'p')
    const step = (2 * Math.PI) / 3
    for (let i = 0; i < 3; i++) {
      const off = angleOf(g, `c${i}`) - i * step
      expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(TOL)
    }
  })

  test('删除一个子节点后剩下两个回到 0°/180°', () => {
    const three = arrangeChildren(star(['A', 'B', 'C']), 'p')
    const g = arrangeChildren(removeNodes(three, ['c1']), 'p')
    const p = nodeOf(g, 'p')
    expect(Math.abs(nodeOf(g, 'c0').y - p.y)).toBeLessThan(TOL)
    expect(Math.abs(nodeOf(g, 'c2').y - p.y)).toBeLessThan(TOL)
    expect(angleOf(g, 'c0')).toBeLessThan(TOL)
    expect(Math.abs(angleOf(g, 'c2') - Math.PI)).toBeLessThan(TOL)
  })

  test('子节点两两不重叠（含 COLLISION_GAP）', () => {
    for (const n of [3, 4, 5, 6]) {
      const labels = Array.from({ length: n }, (_, i) => `一个挺长的节点名字${i}`)
      const g = arrangeChildren(star(labels), 'p')
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const need =
            nodeExtent(labels[i]) + nodeExtent(labels[j]) + COLLISION_GAP
          expect(dist(g, `c${i}`, `c${j}`)).toBeGreaterThanOrEqual(need - 1e-9)
        }
      }
    }
  })
})
