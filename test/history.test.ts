import { describe, expect, test } from 'bun:test'
import { canRedo, canUndo, emptyHistory, record, redo, undo } from '../src/lib/history'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import type { Graph } from '../src/lib/types'

const withOne = (): Graph => addNode(emptyGraph(), createNode(0, 0, 'A', 'a'))

describe('history', () => {
  test('空历史不能撤销/重做', () => {
    expect(canUndo(emptyHistory())).toBe(false)
    expect(undo(emptyHistory(), withOne())).toBeNull()
    expect(redo(emptyHistory(), withOne())).toBeNull()
  })

  test('记录快照后可撤销、可重做', () => {
    const before = withOne()
    const after = addNode(before, createNode(10, 10, 'B', 'b'))
    let h = record(emptyHistory(), before)
    expect(canUndo(h)).toBe(true)

    const u = undo(h, after)!
    expect(u.graph.nodes).toHaveLength(1)
    expect(u.graph.nodes[0].label).toBe('A')
    expect(canRedo(u.history)).toBe(true)

    const r = redo(u.history, u.graph)!
    expect(r.graph.nodes.map((n) => n.label)).toEqual(['A', 'B'])
    expect(canUndo(r.history)).toBe(true)
  })

  test('新操作清空 redo 栈', () => {
    const g0 = withOne()
    const g1 = addNode(g0, createNode(10, 10, 'B', 'b'))
    const u = undo(record(emptyHistory(), g0), g1)!
    const branched = record(u.history, u.graph)
    expect(canRedo(branched)).toBe(false)
  })

  test('撤销内容与外部改动隔离（快照克隆）', () => {
    const g0 = withOne()
    const h = record(emptyHistory(), g0)
    const after = addEdge(g0, 'a', 'a')
    const u = undo(h, after)!
    expect(u.graph.edges).toHaveLength(0)
    expect(g0.nodes[0].label).toBe('A')
  })
})
