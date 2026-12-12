import { reactive, watch } from 'vue'
import * as G from './lib/graph'
import * as H from './lib/history'
import { componentRoot, layoutRadial, neighborIds, stepLayout } from './lib/layout'
import { toWorld } from './lib/viewport'
import { parseDSL, serializeDSL } from './lib/dsl'
import type { DslError } from './lib/dsl'
import { formatLocalDate } from './lib/io'
import type { Camera, Graph, GraphEdge, GraphNode, Vec } from './lib/types'

const STORAGE_KEY = 'charta.dsl.v1'

export const state = reactive({
  graph: G.emptyGraph() as Graph,
  selection: [] as string[],
  camera: { x: 0, y: 0, k: 1 } as Camera,
  editing: null as null | { nodeId: string; draft: string; isNew: boolean },
  connect: null as null | { from: string; to: Vec },
  connectTarget: null as string | null,
  /** 鼠标当前所在的世界坐标，粘贴时用作锚点 */
  pointer: { x: 0, y: 0 } as Vec,
  panel: false,
  history: H.emptyHistory(),
})

let clipboard: { nodes: GraphNode[]; edges: GraphEdge[] } | null = null
let pendingBefore: Graph | null = null
let vel = new Map<string, Vec>()
let alpha = 0
let raf = 0

function frame(): void {
  raf = 0
  if (alpha < 0.02) return
  const res = stepLayout(state.graph, vel, alpha)
  state.graph.nodes = res.nodes
  vel = res.vel
  alpha *= 0.97
  raf = requestAnimationFrame(frame)
}

/** 结构变化后重新加热力导向模拟 */
export function reheat(strength = 1): void {
  alpha = Math.max(alpha, strength)
  if (!raf) raf = requestAnimationFrame(frame)
}

export function pushSnapshot(before: Graph): void {
  state.history = H.record(state.history, before)
}

/** 所有结构性操作统一走这里：克隆当前图 → 纯函数变换 → 记入历史 */
export function commit(mutator: (g: Graph) => Graph): void {
  const before = G.cloneGraph(state.graph)
  const next = mutator(before)
  state.graph = next
  pushSnapshot(before)
  reheat()
}

// ---------- 选中 ----------

export const isSelected = (id: string): boolean => state.selection.includes(id)

export function selectOnly(id: string): void {
  state.selection = [id]
}

export function toggleSelect(id: string): void {
  state.selection = isSelected(id)
    ? state.selection.filter((x) => x !== id)
    : [...state.selection, id]
}

export function selectAll(): void {
  state.selection = state.graph.nodes.map((n) => n.id)
}

export function clearSelection(): void {
  state.selection = []
}

export function pruneSelection(): void {
  const ids = new Set(state.graph.nodes.map((n) => n.id))
  state.selection = state.selection.filter((id) => ids.has(id))
}

// ---------- 节点编辑 ----------

export function beginNewNode(pos: Vec, connectFrom?: string): string {
  pendingBefore = G.cloneGraph(state.graph)
  // 命名期间钉住新节点，避免力导向把它从视口中央拉走
  const node: GraphNode = { ...G.createNode(pos.x, pos.y, ''), pinned: true }
  state.graph = G.addNode(state.graph, node)
  if (connectFrom) {
    state.graph = G.addEdge(state.graph, connectFrom, node.id)
    // 新节点直接落到环上并按深度外移，命名期间保持不动
    state.graph = layoutRadial(state.graph, componentRoot(state.graph, connectFrom))
  }
  state.selection = [node.id]
  state.editing = { nodeId: node.id, draft: '', isNew: true }
  reheat()
  return node.id
}

export function beginRename(id: string): void {
  const node = state.graph.nodes.find((n) => n.id === id)
  if (!node) return
  pendingBefore = G.cloneGraph(state.graph)
  state.selection = [id]
  state.editing = { nodeId: id, draft: node.label, isNew: false }
}

export function confirmEditing(): void {
  const ed = state.editing
  if (!ed) return
  const label = ed.draft.trim()
  if (ed.isNew && !label) {
    cancelEditing()
    return
  }
  if (!ed.isNew) {
    const node = state.graph.nodes.find((n) => n.id === ed.nodeId)
    if (!node || node.label === label || !label) {
      state.editing = null
      pendingBefore = null
      return
    }
  }
  state.graph = G.renameNode(state.graph, ed.nodeId, label)
  if (ed.isNew) {
    // 命名完成，放开新节点，并按真实文字尺寸重排所在分量
    state.graph = G.setNodePinned(state.graph, ed.nodeId, false)
    const parentId = neighborIds(state.graph, ed.nodeId)[0]
    if (parentId) {
      state.graph = layoutRadial(state.graph, componentRoot(state.graph, parentId))
    }
  }
  if (pendingBefore) pushSnapshot(pendingBefore)
  pendingBefore = null
  state.editing = null
  reheat()
}

export function cancelEditing(): void {
  const ed = state.editing
  if (!ed) return
  if (ed.isNew) {
    state.graph = G.removeNodes(state.graph, [ed.nodeId])
    state.selection = state.selection.filter((id) => id !== ed.nodeId)
    reheat()
  }
  pendingBefore = null
  state.editing = null
}

/** 从当前选中节点延伸出一个相连的新节点（Tab）：新节点落在屏幕可视区中央 */
export function createChainChild(): boolean {
  const parentId = state.selection[state.selection.length - 1]
  const parent = state.graph.nodes.find((n) => n.id === parentId)
  const screen = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  const id = beginNewNode(toWorld(screen, state.camera), parent?.id)
  // 环形布局会把新节点摆到父节点周围，平移视口把它拉回屏幕中央
  const node = state.graph.nodes.find((n) => n.id === id)!
  state.camera = {
    ...state.camera,
    x: screen.x - node.x * state.camera.k,
    y: screen.y - node.y * state.camera.k,
  }
  return true
}

/** F2：重命名当前选中的最后一个节点 */
export function renameSelected(): void {
  const id = state.selection[state.selection.length - 1]
  if (id) beginRename(id)
}

// ---------- 连线 / 删除 ----------

export function connectNodes(from: string, to: string): void {
  if (from === to || G.hasEdge(state.graph, from, to)) return
  commit((g) => G.addEdge(g, from, to))
}

/** 只删除一条连线，节点与选中状态不变 */
export function deleteEdge(id: string): void {
  if (!state.graph.edges.some((e) => e.id === id)) return
  commit((g) => G.removeEdges(g, [id]))
}

export function deleteSelection(): void {
  if (!state.selection.length) return
  const ids = [...state.selection]
  const gone = new Set(ids)
  // 删除前记下幸存邻居，删完让它们的剩余子节点重新均分
  const parents = new Set<string>()
  for (const id of ids) {
    for (const nb of neighborIds(state.graph, id)) if (!gone.has(nb)) parents.add(nb)
  }
  commit((g) => {
    let next = G.removeNodes(g, ids)
    for (const parentId of parents) {
      next = layoutRadial(next, componentRoot(next, parentId))
    }
    return next
  })
  state.selection = []
}

// ---------- 复制粘贴 ----------

export function copySelection(): void {
  const ids = new Set(state.selection)
  if (!ids.size) return
  clipboard = {
    nodes: state.graph.nodes.filter((n) => ids.has(n.id)).map((n) => ({ ...n })),
    edges: state.graph.edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ ...e })),
  }
}

export function paste(): void {
  if (!clipboard || !clipboard.nodes.length) return
  const nodes = clipboard.nodes
  const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length
  const cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length
  const offset = { x: state.pointer.x - cx + 30, y: state.pointer.y - cy + 30 }
  const copy = G.cloneSubgraph(nodes, clipboard.edges, offset)
  commit((g) => ({ nodes: [...g.nodes, ...copy.nodes], edges: [...g.edges, ...copy.edges] }))
  state.selection = copy.nodes.map((n) => n.id)
}

// ---------- 撤销 / 重做 ----------

export function undo(): void {
  const r = H.undo(state.history, state.graph)
  if (!r) return
  state.history = r.history
  state.graph = r.graph
  state.editing = null
  pruneSelection()
  reheat(0.5)
}

export function redo(): void {
  const r = H.redo(state.history, state.graph)
  if (!r) return
  state.history = r.history
  state.graph = r.graph
  state.editing = null
  pruneSelection()
  reheat(0.5)
}

// ---------- 持久化 ----------

export function loadStored(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return false
    const { graph, errors } = parseDSL(raw)
    if (errors.length) return false
    state.graph = graph
    reheat(0.5)
    return true
  } catch {
    return false
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => state.graph,
  () => {
    // 未命名的临时节点不落盘，避免刷新后残留空节点
    if (state.editing?.isNew) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, serializeDSL(state.graph))
      } catch {
        // 存储满 / 隐私模式：静默忽略，避免打断编辑
      }
    }, 400)
  },
  { deep: true },
)

export function downloadDSL(): void {
  const blob = new Blob([serializeDSL(state.graph)], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `charta-${formatLocalDate(new Date())}.charta`
  a.click()
  URL.revokeObjectURL(url)
}

/** 用新图替换当前状态（导入 / DSL 面板应用），历史清空 */
export function replaceGraph(graph: Graph): void {
  state.graph = graph
  state.selection = []
  state.editing = null
  state.history = H.emptyHistory()
  vel = new Map()
  reheat()
}

/** 解析 DSL 并应用；有错误时不改动当前图，返回错误供 UI 提示行号 */
export function importDSL(text: string): DslError[] {
  const { graph, errors } = parseDSL(text)
  if (errors.length) return errors
  replaceGraph(graph)
  return []
}

export function resetGraph(): void {
  state.graph = G.emptyGraph()
  state.selection = []
  state.editing = null
  state.history = H.emptyHistory()
  vel = new Map()
  alpha = 0
}
