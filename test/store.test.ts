import { beforeEach, describe, expect, test } from 'bun:test'
import type { Graph } from '../src/lib/types'

// store 依赖浏览器全局；bun test 下用最小桩替代，只保留纯状态逻辑
const env = globalThis as unknown as {
  window: { innerWidth: number; innerHeight: number }
  requestAnimationFrame: (cb: (t: number) => void) => number
  localStorage: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void }
}
env.window = { innerWidth: 1200, innerHeight: 800 }
env.requestAnimationFrame = () => 0
env.localStorage = { getItem: () => null, setItem: () => {} }

const { state, createChainChild, confirmEditing, deleteEdge } = await import('../src/store')
const { toScreen } = await import('../src/lib/viewport')

const VIEW_CENTER = { x: env.window.innerWidth / 2, y: env.window.innerHeight / 2 }

function seed(graph: Graph): void {
  state.graph = graph
  state.selection = []
  state.editing = null
  state.camera = { x: 100, y: 80, k: 1.5 }
}

function screenOf(id: string): { x: number; y: number } {
  const node = state.graph.nodes.find((n) => n.id === id)!
  return toScreen(node, state.camera)
}

describe('Tab 链式生成', () => {
  beforeEach(() => seed({ nodes: [{ id: 'root', label: '根节点', x: 40, y: 30 }], edges: [] }))

  test('新节点落在视口正中央', () => {
    state.selection = ['root']
    createChainChild()

    const id = state.selection[0]
    expect(id).not.toBe('root')
    expect(screenOf(id).x).toBeCloseTo(VIEW_CENTER.x, 6)
    expect(screenOf(id).y).toBeCloseTo(VIEW_CENTER.y, 6)
  })

  test('连续 Tab 时每个新节点都居中', () => {
    state.selection = ['root']
    createChainChild()
    state.editing!.draft = '一'
    confirmEditing()

    createChainChild()
    const second = state.selection[0]
    expect(screenOf(second).x).toBeCloseTo(VIEW_CENTER.x, 6)
    expect(screenOf(second).y).toBeCloseTo(VIEW_CENTER.y, 6)

    state.editing!.draft = '二'
    confirmEditing()
    createChainChild()
    const third = state.selection[0]
    expect(screenOf(third).x).toBeCloseTo(VIEW_CENTER.x, 6)
    expect(screenOf(third).y).toBeCloseTo(VIEW_CENTER.y, 6)
  })
})

describe('删除连线', () => {
  beforeEach(() =>
    seed({
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0 },
        { id: 'b', label: 'B', x: 100, y: 0 },
        { id: 'c', label: 'C', x: 200, y: 0 },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'c' },
      ],
    }),
  )

  test('只删除指定边，节点、坐标与选择不变', () => {
    state.selection = ['a', 'b']
    deleteEdge('e1')

    expect(state.graph.edges.map((e) => e.id)).toEqual(['e2'])
    expect(state.graph.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c'])
    expect(state.graph.nodes.map((n) => [n.x, n.y])).toEqual([
      [0, 0],
      [100, 0],
      [200, 0],
    ])
    expect(state.selection).toEqual(['a', 'b'])
  })

  test('未知 id 不产生任何改动', () => {
    const before = JSON.parse(JSON.stringify(state.graph))
    deleteEdge('missing')
    expect(state.graph).toEqual(before)
  })
})
