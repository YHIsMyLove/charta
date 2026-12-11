import { describe, expect, test } from 'bun:test'
import { formatLocalDate, normalizeGraph, parseGraphJSON, serializeGraph } from '../src/lib/io'
import { addEdge, addNode, createNode, emptyGraph } from '../src/lib/graph'
import { radiusOf } from '../src/lib/layout'
import type { Graph } from '../src/lib/types'

describe('io', () => {
  test('非法 JSON / 结构返回 null', () => {
    expect(parseGraphJSON('not json')).toBeNull()
    expect(parseGraphJSON('42')).toBeNull()
    expect(parseGraphJSON('{"nodes": "x", "edges": []}')).toBeNull()
  })

  test('丢弃悬挂边、自环与重复边', () => {
    const g = normalizeGraph({
      nodes: [{ id: 'a', label: 'A', x: 0, y: 0 }, { id: 'b', label: 'B', x: 1, y: 1 }],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'a' },
        { id: 'e3', source: 'a', target: 'zzz' },
        { id: 'e4', source: 'a', target: 'a' },
      ],
    })!
    expect(g.nodes).toHaveLength(2)
    expect(g.edges).toHaveLength(1)
  })

  test('字段缺失的节点被丢弃，坐标非法视为无效', () => {
    const g = normalizeGraph({
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0 },
        { id: 'b', label: 'B', x: Number.NaN, y: 0 },
        { label: 'no-id', x: 0, y: 0 },
      ],
      edges: [],
    })!
    expect(g.nodes.map((n) => n.id)).toEqual(['a'])
  })

  test('序列化包含由度数推导的半径 r，导入时忽略', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(0, 0, 'A', 'a'))
    g = addNode(g, createNode(0, 0, 'B', 'b'))
    g = addEdge(g, 'a', 'b', 'e1')

    const raw = JSON.parse(serializeGraph(g))
    expect(raw.nodes.find((n: { id: string }) => n.id === 'a').r).toBe(radiusOf(1))
    const back = parseGraphJSON(serializeGraph(g))!
    expect('r' in back.nodes[0]).toBe(false)
  })

  test('导出文件名按本地时区取日期', () => {
    expect(formatLocalDate(new Date(2026, 0, 2, 0, 30))).toBe('2026-01-02')
  })

  test('序列化 → 解析往返', () => {
    let g: Graph = emptyGraph()
    g = addNode(g, createNode(5, 6, '节点', 'a'))
    g = addNode(g, createNode(50, 60, 'B', 'b'))
    g = addEdge(g, 'a', 'b', 'e1')

    const back = parseGraphJSON(serializeGraph(g))!
    expect(back.nodes.map((n) => n.label)).toEqual(['节点', 'B'])
    expect(back.edges).toHaveLength(1)
    expect(back.edges[0].source).toBe('a')
  })
})
