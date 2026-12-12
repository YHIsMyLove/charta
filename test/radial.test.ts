import { describe, expect, test } from 'bun:test'
import { bfsTree, COLLISION_GAP, componentRoot, layoutRadial, ringRadius } from '../src/lib/layout'
import { nodeExtent } from '../src/lib/node-shape'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

const TOL = 1e-6
const step = (n: number): number => (2 * Math.PI) / n

interface Spec {
  id: string
  label: string
  parent?: string
}

/** 用「id / 文字 / 父节点」描述树，根固定在 (100, 200) */
function build(specs: Spec[]): Graph {
  let g: Graph = emptyGraph()
  for (const s of specs) {
    g = addNode(g, createNode(s.id === 'r' ? 100 : 0, s.id === 'r' ? 200 : 0, s.label, s.id))
  }
  for (const s of specs) if (s.parent) g = addEdge(g, s.parent, s.id)
  return g
}

const nodeOf = (g: Graph, id: string) => g.nodes.find((n) => n.id === id)!
const dist = (g: Graph, a: string, b: string): number =>
  Math.hypot(nodeOf(g, a).x - nodeOf(g, b).x, nodeOf(g, a).y - nodeOf(g, b).y)
const angleOf = (g: Graph, center: string, id: string): number => {
  const c = nodeOf(g, center)
  const n = nodeOf(g, id)
  const a = Math.atan2(c.y - n.y, n.x - c.x)
  return a < 0 ? a + 2 * Math.PI : a
}

const ext = (label: string): number => nodeExtent(label)

/** 根 + 3 个叶子 + 分支分支（分支下 2 个叶子） */
function depth1Tree(): Graph {
  return build([
    { id: 'r', label: '根' },
    { id: 'a', label: '甲', parent: 'r' },
    { id: 'b', label: '乙', parent: 'r' },
    { id: 'c', label: '丙', parent: 'r' },
    { id: 'd', label: '分支一', parent: 'r' },
    { id: 'd1', label: '孙一', parent: 'd' },
    { id: 'd2', label: '孙二', parent: 'd' },
  ])
}

const r0Of = (childLabels: string[]): number =>
  ringRadius(ext('根'), childLabels.map(ext), step(childLabels.length))

describe('bfsTree', () => {
  test('无向边、按 g.nodes 顺序建树，非树边忽略', () => {
    let g: Graph = emptyGraph()
    for (const [id, label] of [
      ['r', '根'],
      ['a', '甲'],
      ['b', '乙'],
      ['c', '丙'],
    ] as const) {
      g = addNode(g, createNode(0, 0, label, id))
    }
    g = addEdge(g, 'r', 'a')
    g = addEdge(g, 'r', 'b')
    g = addEdge(g, 'a', 'c')
    g = addEdge(g, 'b', 'c')

    const t = bfsTree(g, 'r')
    expect(t.depth.get('r')).toBe(0)
    expect(t.depth.get('a')).toBe(1)
    expect(t.depth.get('b')).toBe(1)
    expect(t.depth.get('c')).toBe(2)
    expect(t.parent.get('c')).toBe('a')
    expect(t.children.get('r')).toEqual(['a', 'b'])
    expect(t.order).toEqual(['r', 'a', 'b', 'c'])
  })
})

describe('layoutRadial', () => {
  test('depth0：根的子节点都在 R0 环上且等角', () => {
    const g = layoutRadial(
      build([
        { id: 'r', label: '根' },
        { id: 'a', label: '甲', parent: 'r' },
        { id: 'b', label: '乙', parent: 'r' },
        { id: 'c', label: '丙', parent: 'r' },
      ]),
      'r',
    )
    const r0 = r0Of(['甲', '乙', '丙'])
    ;['a', 'b', 'c'].forEach((id, i) => {
      expect(dist(g, 'r', id)).toBeCloseTo(r0, 6)
      const off = angleOf(g, 'r', id) - i * step(3)
      expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(TOL)
    })
  })

  test('depth1 分支：距根为 max(2.1×R0, 不重叠下限)，其子节点仍在它自己的局部环上', () => {
    const g = layoutRadial(depth1Tree(), 'r')
    const r0 = r0Of(['甲', '乙', '丙', '分支一'])
    const dLocal = ringRadius(ext('分支一'), [ext('孙一'), ext('孙二')], step(2))
    const expected = Math.max(2.1 * r0, r0 + dLocal + COLLISION_GAP)
    expect(dist(g, 'r', 'd')).toBeCloseTo(expected, 6)
    expect(dist(g, 'r', 'd')).toBeGreaterThanOrEqual(2.1 * r0 - TOL)
    expect(dist(g, 'd', 'd1')).toBeCloseTo(dLocal, 6)
    expect(dist(g, 'd', 'd2')).toBeCloseTo(dLocal, 6)
  })

  test('depth2 分支：距根为 max(3.2×R0, 不重叠下限)', () => {
    const g = layoutRadial(
      build([
        { id: 'r', label: '根' },
        { id: 'a', label: '甲', parent: 'r' },
        { id: 'b', label: '乙', parent: 'r' },
        { id: 'c', label: '丙', parent: 'r' },
        { id: 'd', label: '分支一', parent: 'r' },
        { id: 'd1', label: '孙一', parent: 'd' },
        { id: 'd2', label: '孙二', parent: 'd' },
        { id: 'e', label: '分支二', parent: 'd' },
        { id: 'e1', label: '曾孙', parent: 'e' },
      ]),
      'r',
    )
    const r0 = r0Of(['甲', '乙', '丙', '分支一'])
    const dLocal = ringRadius(ext('分支一'), [ext('孙一'), ext('孙二'), ext('分支二')], step(3))
    const eLocal = ringRadius(ext('分支二'), [ext('曾孙')], step(1))
    const expected = Math.max(3.2 * r0, dLocal + eLocal + COLLISION_GAP)
    expect(dist(g, 'r', 'e')).toBeCloseTo(expected, 6)
    expect(dist(g, 'r', 'e')).toBeGreaterThanOrEqual(3.2 * r0 - TOL)
    expect(dist(g, 'e', 'e1')).toBeCloseTo(eLocal, 6)
  })

  test('叶子不外移：叶子到父节点的距离就是父节点的局部环半径', () => {
    const g = layoutRadial(depth1Tree(), 'r')
    expect(dist(g, 'r', 'a')).toBeCloseTo(r0Of(['甲', '乙', '丙', '分支一']), 6)
    expect(dist(g, 'd', 'd1')).toBeCloseTo(
      ringRadius(ext('分支一'), [ext('孙一'), ext('孙二')], step(2)),
      6,
    )
  })

  test('跨层仍是同一条边，边数不变且该边明显变长', () => {
    const input = depth1Tree()
    const g = layoutRadial(input, 'r')
    expect(g.edges.length).toBe(input.edges.length)
    expect(g.edges.some((e) => e.source === 'r' && e.target === 'd')).toBe(true)
    expect(dist(g, 'r', 'd')).toBeGreaterThan(r0Of(['甲', '乙', '丙', '分支一']))
  })

  test('同一父节点的子节点两两不重叠', () => {
    const g = layoutRadial(
      build([
        { id: 'r', label: '根' },
        { id: 'a', label: '甲', parent: 'r' },
        { id: 'b', label: '乙', parent: 'r' },
        { id: 'c', label: '丙', parent: 'r' },
        { id: 'd', label: '分支一', parent: 'r' },
        { id: 'd1', label: '孙一', parent: 'd' },
        { id: 'd2', label: '孙二', parent: 'd' },
      ]),
      'r',
    )
    const groups: [string, string[]][] = [
      ['r', ['a', 'b', 'c', 'd']],
      ['d', ['d1', 'd2']],
    ]
    for (const [, ids] of groups) {
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const need =
            ext(nodeOf(g, ids[i]).label) + ext(nodeOf(g, ids[j]).label) + COLLISION_GAP
          expect(dist(g, ids[i], ids[j])).toBeGreaterThanOrEqual(need - 1e-9)
        }
      }
    }
  })

  test('根坐标不变、分量内节点被钉住、不修改入参', () => {
    const input = depth1Tree()
    const before = JSON.parse(JSON.stringify(input))
    const g = layoutRadial(input, 'r')
    expect(nodeOf(g, 'r').x).toBe(100)
    expect(nodeOf(g, 'r').y).toBe(200)
    for (const id of ['r', 'a', 'd', 'd1']) expect(nodeOf(g, id).pinned).toBe(true)
    expect(input).toEqual(before)
  })

  test('只动目标分量', () => {
    let input = depth1Tree()
    input = addNode(input, createNode(500, 500, '别的分量', 'other'))
    const g = layoutRadial(input, 'r')
    expect(nodeOf(g, 'other').x).toBe(500)
    expect(nodeOf(g, 'other').y).toBe(500)
    expect(nodeOf(g, 'other').pinned).toBeUndefined()
  })
})

/**
 * 主人截图里的真实图结构：主节点「实景三维&管线项目」与「综合分析」度数同为 4，
 * 而「管线」最早创建。旧实现取分量里最靠前的节点做根，于是把「综合分析」当成父节点，
 * 主节点只剩 3 个子节点、4 个邻居全挤在左侧。
 */
function screenshotGraph(): Graph {
  const specs = [
    ['pipe', '管线'],
    ['biz', '业务分析'],
    ['real', '实景三维'],
    ['synth', '综合分析'],
    ['survey', '通用测量'],
    ['general', '通用分析'],
    ['hub', '实景三维&管线项目'],
    ['weather', '天气模拟'],
    ['sim', '模拟仿真'],
    ['vec', '矢量查询'],
    ['geo', '几何查询'],
    ['stat', '查询统计'],
    ['plan', '辅助规划'],
  ] as const
  const links = [
    ['pipe', 'biz'],
    ['real', 'biz'],
    ['biz', 'synth'],
    ['survey', 'synth'],
    ['general', 'synth'],
    ['synth', 'hub'],
    ['weather', 'sim'],
    ['sim', 'hub'],
    ['vec', 'stat'],
    ['geo', 'stat'],
    ['stat', 'hub'],
    ['plan', 'hub'],
  ] as const
  let g: Graph = emptyGraph()
  for (const [id, label] of specs) g = addNode(g, createNode(0, 0, label, id))
  for (const [a, b] of links) g = addEdge(g, a, b)
  return g
}

describe('截图回归：主节点 4 个直接邻居均布在上下左右', () => {
  const HUB = 'hub'
  const NEIGHBORS = ['synth', 'sim', 'stat', 'plan']

  test('主节点判定：度数最高，平局时取调用方指定的锚点', () => {
    const g = screenshotGraph()
    // 综合分析 与 hub 度数都是 4；锚点在平局集合内时取锚点，而不是最早创建的「管线」
    expect(componentRoot(g, HUB)).toBe(HUB)
  })

  test('4 个直接邻居都是 BFS 深度 1，两两夹角 90° 且落在上下左右', () => {
    const input = screenshotGraph()
    const root = componentRoot(input, HUB)
    const g = layoutRadial(input, root)
    const tree = bfsTree(g, root)

    for (const nb of NEIGHBORS) expect(tree.depth.get(nb)).toBe(1)
    expect(tree.children.get(root)).toEqual(NEIGHBORS)

    const angles = NEIGHBORS.map((id) => angleOf(g, HUB, id)).sort((a, b) => a - b)
    // 相邻两个方向夹角 90°，绕一圈正好 360°，即四点均布
    for (let i = 0; i < angles.length; i++) {
      const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI
      expect(next - angles[i]).toBeCloseTo(Math.PI / 2, 6)
      // 每个方向都落在坐标轴上：正东 / 正北 / 正西 / 正南
      const k = Math.round(angles[i] / (Math.PI / 2))
      const off = Math.abs(angles[i] - (k * Math.PI) / 2) % (2 * Math.PI)
      expect(Math.min(off, 2 * Math.PI - off)).toBeLessThan(TOL)
    }
    // 四个方向互不重合，确实覆盖上、下、左、右各一个
    const dirs = angles.map((a) => Math.round(a / (Math.PI / 2)) % 4).sort()
    expect(dirs).toEqual([0, 1, 2, 3])
  })
})
