import { describe, expect, test } from 'bun:test'
import {
  LABEL_OPTIONS,
  NODE_STYLE,
  hoverSet,
  nodeBox,
  nodeExtent,
  planLabels,
  primaryIds,
  rectEdgePoint,
  textWidth,
  truncateLines,
  wrapLabel,
} from '../src/lib/node-shape'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import type { Camera, Graph } from '../src/lib/types'

const cam = (k: number): Camera => ({ x: 0, y: 0, k })

describe('textWidth / wrapLabel', () => {
  test('CJK 按全角、半角按比例', () => {
    expect(textWidth('中', 13)).toBe(13)
    expect(textWidth('ii', 13)).toBeCloseTo(13 * 0.34 * 2, 6)
    expect(textWidth('', 13)).toBe(0)
  })

  test('按词换行且每行不超过最大宽度', () => {
    const max = 50
    const lines = wrapLabel('hello world foo', max, 13)
    expect(lines).toEqual(['hello', 'world', 'foo'])
    for (const l of lines) expect(textWidth(l, 13)).toBeLessThanOrEqual(max)
  })

  test('中文逐字换行', () => {
    const lines = wrapLabel('一二三四五六七八九十', 13 * 4, 13)
    expect(lines).toEqual(['一二三四', '五六七八', '九十'])
  })

  test('超长单词按字符切断', () => {
    const lines = wrapLabel('abcdefghij', 13 * 3, 13)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(textWidth(l, 13)).toBeLessThanOrEqual(13 * 3)
    expect(lines.join('')).toBe('abcdefghij')
  })

  test('空文本返回空数组', () => {
    expect(wrapLabel('   ', 100, 13)).toEqual([])
  })
})

describe('truncateLines', () => {
  test('行数不超限时原样返回', () => {
    const r = truncateLines(['a', 'b'], 3, 100, 13)
    expect(r).toEqual({ lines: ['a', 'b'], truncated: false })
  })

  test('超限时最后一行加省略号且不超宽', () => {
    const r = truncateLines(['第一行', '第二行', '第三行', '第四行'], 3, 13 * 4, 13)
    expect(r.lines).toHaveLength(3)
    expect(r.truncated).toBe(true)
    expect(r.lines[2].endsWith('…')).toBe(true)
    for (const l of r.lines) expect(textWidth(l, 13)).toBeLessThanOrEqual(13 * 4)
  })
})

describe('nodeBox', () => {
  test('空标签用最小尺寸占位', () => {
    const b = nodeBox('')
    expect(b.width).toBe(NODE_STYLE.minWidth)
    expect(b.height).toBe(NODE_STYLE.minHeight)
    expect(b.lines).toEqual([])
    expect(b.rx).toBeLessThanOrEqual(b.height / 2)
  })

  test('短标签宽高随文字增长', () => {
    const short = nodeBox('A')
    const long = nodeBox('节点标签')
    expect(long.width).toBeGreaterThan(short.width)
    expect(long.width).toBeGreaterThanOrEqual(NODE_STYLE.minWidth)
  })

  test('长标签最多 3 行、宽度封顶、末行省略号', () => {
    const b = nodeBox('这是一个非常长的节点标签'.repeat(6))
    expect(b.lines).toHaveLength(NODE_STYLE.maxLines)
    expect(b.truncated).toBe(true)
    expect(b.lines[b.lines.length - 1].endsWith('…')).toBe(true)
    expect(b.width).toBeLessThanOrEqual(NODE_STYLE.maxWidth)
    expect(b.height).toBe(
      b.lines.length * NODE_STYLE.lineHeight + NODE_STYLE.paddingY * 2,
    )
  })

  test('圆角不超过高度一半', () => {
    const b = nodeBox('一')
    expect(b.rx).toBeLessThanOrEqual(b.height / 2)
  })

  test('nodeExtent 随标签变长而增大', () => {
    expect(nodeExtent('很长很长的节点标签文字')).toBeGreaterThan(nodeExtent('短'))
  })
})

describe('rectEdgePoint', () => {
  const center = { x: 0, y: 0 }
  const w = 100
  const h = 40

  test('水平方向落在左右边界', () => {
    expect(rectEdgePoint(center, w, h, { x: 200, y: 0 })).toEqual({ x: 50, y: 0 })
    expect(rectEdgePoint(center, w, h, { x: -200, y: 0 })).toEqual({ x: -50, y: 0 })
  })

  test('垂直方向落在上下边界', () => {
    expect(rectEdgePoint(center, w, h, { x: 0, y: 200 })).toEqual({ x: 0, y: 20 })
  })

  test('斜向交点恰好在矩形边界上', () => {
    const p = rectEdgePoint(center, w, h, { x: 60, y: 60 })
    expect(Math.max(Math.abs(p.x) / (w / 2), Math.abs(p.y) / (h / 2))).toBeCloseTo(1, 10)
  })

  test('目标与中心重合时返回中心', () => {
    expect(rectEdgePoint(center, w, h, center)).toEqual(center)
  })
})

describe('hoverSet', () => {
  const g: Graph = (() => {
    let x = emptyGraph()
    for (const id of ['a', 'b', 'c', 'd']) x = addNode(x, createNode(0, 0, id, id))
    x = addEdge(x, 'a', 'b', 'e1')
    x = addEdge(x, 'a', 'c', 'e2')
    x = addEdge(x, 'b', 'd', 'e3')
    return x
  })()

  test('只包含自身与 1-hop 邻居', () => {
    const r = hoverSet(g, 'a')
    expect([...r.nodes].sort()).toEqual(['a', 'b', 'c'])
    expect(r.nodes.has('d')).toBe(false)
  })

  test('只包含与 hover 直接相连的边', () => {
    const r = hoverSet(g, 'a')
    expect([...r.edges].sort()).toEqual(['e1', 'e2'])
    expect(r.edges.has('e3')).toBe(false)
  })

  test('空或无效 id 返回空集合', () => {
    expect(hoverSet(g, null).nodes.size).toBe(0)
    expect(hoverSet(g, 'nope').nodes.size).toBe(0)
  })
})

describe('primaryIds', () => {
  test('选中节点与度数 Top N 合并', () => {
    let g: Graph = emptyGraph()
    for (const id of ['a', 'b', 'c', 'd', 'e']) g = addNode(g, createNode(0, 0, id, id))
    g = addEdge(g, 'a', 'b', 'e1')
    g = addEdge(g, 'a', 'c', 'e2')
    g = addEdge(g, 'b', 'c', 'e3')
    g = addEdge(g, 'c', 'd', 'e4')

    const ids = primaryIds(g, ['e'], 2)
    expect(ids.has('e')).toBe(true) // 选中
    expect(ids.has('c')).toBe(true) // 度数最高
    expect(ids.has('a')).toBe(true) // 度数第二
    expect(ids.has('d')).toBe(false)
  })
})

describe('planLabels', () => {
  const cand = (
    id: string,
    x: number,
    y: number,
    primary = false,
    priority = 0,
  ) => ({ id, x, y, width: 100, height: 40, primary, priority })

  test('主节点文字始终显示，即使缩得很小', () => {
    const r = planLabels([cand('a', 0, 0, true)], cam(0.1))
    expect(r.visible.has('a')).toBe(true)
  })

  test('缩小后非主节点因屏幕字号太小被隐藏', () => {
    const small = planLabels([cand('a', 0, 0)], cam(0.4))
    expect(small.visible.size).toBe(0)
    const big = planLabels([cand('a', 0, 0)], cam(1))
    expect(big.visible.has('a')).toBe(true)
  })

  test('hover 强制显示即使缩放很小', () => {
    const r = planLabels([cand('a', 0, 0)], cam(0.1), new Set(['a']))
    expect(r.visible.has('a')).toBe(true)
  })

  test('重叠时按优先级只保留一个', () => {
    const r = planLabels(
      [cand('low', 0, 0, false, 1), cand('high', 0, 0, false, 9)],
      cam(1),
    )
    expect(r.visible.has('high')).toBe(true)
    expect(r.visible.has('low')).toBe(false)
  })

  test('不重叠时都显示', () => {
    const r = planLabels([cand('a', 0, 0), cand('b', 200, 0)], cam(1))
    expect(r.visible.size).toBe(2)
  })

  test('主节点优先占用位置，非主节点被重叠检测挡掉', () => {
    const r = planLabels([cand('p', 0, 0, true), cand('n', 0, 0, false, 9)], cam(1))
    expect(r.visible.has('p')).toBe(true)
    expect(r.visible.has('n')).toBe(false)
  })

  test('返回屏幕坐标矩形', () => {
    const r = planLabels([cand('a', 10, 20)], { x: 100, y: 50, k: 2 })
    const rect = r.rects.get('a')!
    expect(rect.width).toBe(200)
    expect(rect.x).toBeCloseTo(100 + 20 - 100, 6)
    expect(rect.y).toBeCloseTo(50 + 40 - 40, 6)
  })

  test('可读阈值参数化', () => {
    const r = planLabels([cand('a', 0, 0)], cam(1), new Set(), {
      ...LABEL_OPTIONS,
      minFontPx: 20,
    })
    expect(r.visible.size).toBe(0)
  })
})
