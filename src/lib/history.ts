import type { Graph } from './types'
import { cloneGraph } from './graph'

export interface History {
  past: Graph[]
  future: Graph[]
}

const LIMIT = 200

export const emptyHistory = (): History => ({ past: [], future: [] })

/** 记录一次操作前的快照；任何新操作都会清空 redo 栈 */
export function record(h: History, before: Graph): History {
  return { past: [...h.past, cloneGraph(before)].slice(-LIMIT), future: [] }
}

export function undo(h: History, current: Graph): { history: History; graph: Graph } | null {
  if (!h.past.length) return null
  const graph = h.past[h.past.length - 1]
  return {
    history: { past: h.past.slice(0, -1), future: [cloneGraph(current), ...h.future] },
    graph: cloneGraph(graph),
  }
}

export function redo(h: History, current: Graph): { history: History; graph: Graph } | null {
  if (!h.future.length) return null
  const graph = h.future[0]
  return {
    history: { past: [...h.past, cloneGraph(current)], future: h.future.slice(1) },
    graph: cloneGraph(graph),
  }
}

export const canUndo = (h: History): boolean => h.past.length > 0

export const canRedo = (h: History): boolean => h.future.length > 0
