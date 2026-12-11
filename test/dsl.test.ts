import { describe, expect, test } from 'bun:test'
import { parseDSL, serializeDSL } from '../src/lib/dsl'
import type { Graph } from '../src/lib/types'

const labels = (g: Graph): string[] => g.nodes.map((n) => n.label)
const pairs = (g: Graph): string[] => g.edges.map((e) => `${e.source}|${e.target}`)

describe('parseDSL', () => {
  test('空文本与纯注释返回空图且无错误', () => {
    for (const text of ['', '\n\n', '# 只有注释\n# 再来一行\n', '\r\n']) {
      const { graph, errors } = parseDSL(text)
      expect(graph.nodes).toHaveLength(0)
      expect(graph.edges).toHaveLength(0)
      expect(errors).toHaveLength(0)
    }
  })

  test('只有节点：id、id[标签]、匿名标签', () => {
    const { graph, errors } = parseDSL('graph TD\nA\nB[节点二]\n[匿名]\n')
    expect(errors).toHaveLength(0)
    expect(graph.nodes.map((n) => n.id)).toEqual(['A', 'B', 'n1'])
    expect(labels(graph)).toEqual(['A', '节点二', '匿名'])
    expect(graph.edges).toHaveLength(0)
  })

  test('首行 graph 指令可选，方向非法时报错', () => {
    expect(parseDSL('A --- B').errors).toHaveLength(0)
    expect(parseDSL('graph RL\nA --- B').errors).toHaveLength(0)
    expect(parseDSL('graph XY\nA').errors).toEqual([
      { line: 1, message: 'graph 方向只能是 LR、TD、BT、RL' },
    ])
    // id 恰好叫 graph 的节点声明不能被当成指令
    const { graph } = parseDSL('graph[图表模块]\ngraph --- A\n')
    expect(graph.nodes.map((n) => n.id)).toEqual(['graph', 'A'])
    expect(graph.nodes[0].label).toBe('图表模块')
  })

  test('重复 id 只保留一个节点，后出现的标签生效', () => {
    const { graph, errors } = parseDSL('A[一]\nA[二]\nA --- B\nA\n')
    expect(errors).toHaveLength(0)
    expect(graph.nodes.map((n) => n.id)).toEqual(['A', 'B'])
    expect(graph.nodes[0].label).toBe('二')
  })

  test('重复边去重、自环忽略', () => {
    const { graph, errors } = parseDSL('A --- B\nB --- A\nA --- A\n')
    expect(errors).toHaveLength(0)
    expect(graph.nodes).toHaveLength(2)
    expect(pairs(graph)).toEqual(['A|B'])
  })

  test('中文、空格与常见标点的标签', () => {
    const { graph, errors } = parseDSL('idea[今天 要做什么？]\nidea --- plan[计划，第一步！]\n')
    expect(errors).toHaveLength(0)
    expect(graph.nodes.map((n) => n.id)).toEqual(['idea', 'plan'])
    expect(labels(graph)).toEqual(['今天 要做什么？', '计划，第一步！'])
    expect(pairs(graph)).toEqual(['idea|plan'])
  })

  test('匿名标签按首次出现顺序生成稳定 id 并复用', () => {
    const { graph } = parseDSL('[甲] --- [乙]\n[甲] --- 丙\n')
    expect(graph.nodes.map((n) => n.id)).toEqual(['n1', 'n2', '丙'])
    expect(pairs(graph)).toEqual(['n1|n2', 'n1|丙'])

    const twice = parseDSL('[甲] --- [乙]\n[甲] --- 丙\n').graph
    expect(twice).toEqual(graph)
    // 自动 id 不与显式 id 冲突
    expect(parseDSL('n1[显式]\n[匿名]\n').graph.nodes.map((n) => n.id)).toEqual(['n1', 'n2'])
  })

  test('非法行返回带行号的错误，且不抛异常', () => {
    const { graph, errors } = parseDSL('graph XY\nA[未闭合\nB ---\n--- C\nA --- B --- C\n')
    expect(errors.map((e) => e.line)).toEqual([1, 2, 3, 4, 5])
    expect(graph.nodes).toHaveLength(0)
  })

  test('CRLF 行尾与 BOM', () => {
    const { graph, errors } = parseDSL('graph LR\r\nA[一]\r\nA --- B\r\n')
    expect(errors).toHaveLength(0)
    expect(graph.nodes.map((n) => n.id)).toEqual(['A', 'B'])
    expect(pairs(graph)).toEqual(['A|B'])
    expect(parseDSL('﻿A --- B').errors).toHaveLength(0)
  })

  test('导入的节点带有限坐标，交给力导向布局', () => {
    const { graph } = parseDSL('A\nB\nC\n')
    for (const n of graph.nodes) {
      expect(Number.isFinite(n.x)).toBe(true)
      expect(Number.isFinite(n.y)).toBe(true)
    }
    expect(new Set(graph.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(3)
  })
})

describe('serializeDSL', () => {
  test('不写坐标与 pinned，标签等于 id 时省略方括号', () => {
    const g: Graph = {
      nodes: [
        { id: 'a', label: '节点 一', x: 120, y: -30, pinned: true },
        { id: 'b', label: 'b', x: -7, y: 42 },
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b' }],
    }
    expect(serializeDSL(g)).toBe('graph LR\n\na[节点 一]\nb\n\na --- b\n')

    const moved = { ...g, nodes: g.nodes.map((n) => ({ ...n, x: 999, y: 999 })) }
    expect(serializeDSL(moved)).toBe(serializeDSL(g))
  })

  test('空图只输出 graph 指令', () => {
    expect(serializeDSL({ nodes: [], edges: [] })).toBe('graph LR\n')
  })

  test('导出后再导入等价', () => {
    const src = 'graph LR\n\nA[节点 一]\nB\n\nA --- B\n'
    const first = parseDSL(src).graph
    const back = parseDSL(serializeDSL(first)).graph
    expect(back.nodes.map((n) => [n.id, n.label])).toEqual(
      first.nodes.map((n) => [n.id, n.label]),
    )
    expect(pairs(back)).toEqual(pairs(first))
    expect(serializeDSL(back)).toBe(serializeDSL(first))
  })

  test('标签含方括号也能往返', () => {
    const g: Graph = {
      nodes: [{ id: 'a', label: '数组[0]', x: 0, y: 0 }],
      edges: [],
    }
    const back = parseDSL(serializeDSL(g)).graph
    expect(back.nodes[0]).toMatchObject({ id: 'a', label: '数组[0]' })
  })
})
