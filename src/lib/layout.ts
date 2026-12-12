import type { Graph, GraphNode } from './types'
import { degreeOf } from './graph'
import { nodeExtent } from './node-shape'

/** 布局参数：节点尺寸由文字框外接圆决定，斥力/间距需随之放大 */
const REPULSION = 9000
export const COLLISION_GAP = 28
export const LINK_REST = 130
const LINK_STRENGTH = 0.05
const CENTER_STRENGTH = 0.0015
const DAMPING = 0.82
const MAX_SPEED = 24

export interface LayoutResult {
  nodes: GraphNode[]
  vel: Map<string, Vec2>
}

interface Vec2 {
  x: number
  y: number
}

/**
 * 一次力导向迭代：节点间斥力 + 圆碰撞、连线弹簧、向质心的弱引力。
 * 纯函数：返回新的节点数组与速度表，不修改入参。pinned 节点保持不动。
 */
export function stepLayout(g: Graph, vel: Map<string, Vec2>, alpha: number): LayoutResult {
  const nodes = g.nodes.map((n) => ({ ...n }))
  const extent = new Map(nodes.map((n) => [n.id, nodeExtent(n.label)] as const))

  const v = new Map<string, Vec2>()
  for (const n of nodes) {
    const old = vel.get(n.id)
    v.set(n.id, old ? { ...old } : { x: 0, y: 0 })
  }
  const byId = new Map(nodes.map((n) => [n.id, n]))

  // 两两斥力 + 碰撞分离
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]
      const b = nodes[j]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let d2 = dx * dx + dy * dy
      if (d2 < 0.0001) {
        // 完全重合时用确定性微扰把它们推开
        dx = ((i % 7) - 3 + 0.1) * 0.5
        dy = ((j % 5) - 2 + 0.1) * 0.5
        d2 = dx * dx + dy * dy
      }
      const d = Math.sqrt(d2)
      const ux = dx / d
      const uy = dy / d
      const minDist = extent.get(a.id)! + extent.get(b.id)! + COLLISION_GAP
      let f = (REPULSION / d2) * alpha
      if (d < minDist) f += (minDist - d) * 0.5
      const va = v.get(a.id)!
      const vb = v.get(b.id)!
      va.x -= ux * f
      va.y -= uy * f
      vb.x += ux * f
      vb.y += uy * f
    }
  }

  // 连线弹簧
  for (const e of g.edges) {
    const a = byId.get(e.source)
    const b = byId.get(e.target)
    if (!a || !b) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.hypot(dx, dy) || 0.01
    const rest = extent.get(a.id)! + extent.get(b.id)! + LINK_REST
    const f = (d - rest) * LINK_STRENGTH * alpha
    const ux = dx / d
    const uy = dy / d
    const va = v.get(a.id)!
    const vb = v.get(b.id)!
    va.x += ux * f
    va.y += uy * f
    vb.x -= ux * f
    vb.y -= uy * f
  }

  // 向质心的弱引力，让图保持紧凑
  const free = nodes.filter((n) => !n.pinned)
  if (free.length) {
    let cx = 0
    let cy = 0
    for (const n of free) {
      cx += n.x
      cy += n.y
    }
    cx /= free.length
    cy /= free.length
    for (const n of free) {
      const nv = v.get(n.id)!
      nv.x += (cx - n.x) * CENTER_STRENGTH * alpha
      nv.y += (cy - n.y) * CENTER_STRENGTH * alpha
    }
  }

  // 积分
  for (const n of nodes) {
    if (n.pinned) {
      v.set(n.id, { x: 0, y: 0 })
      continue
    }
    const nv = v.get(n.id)!
    const speed = Math.hypot(nv.x, nv.y)
    if (speed > MAX_SPEED) {
      nv.x = (nv.x / speed) * MAX_SPEED
      nv.y = (nv.y / speed) * MAX_SPEED
    }
    nv.x *= DAMPING
    nv.y *= DAMPING
    n.x += nv.x
    n.y += nv.y
  }

  return { nodes, vel: v }
}

/** 与 id 直接相连的节点 id（无向、去重，按 g.nodes 顺序） */
export function neighborIds(g: Graph, id: string): string[] {
  const linked = new Set<string>()
  for (const e of g.edges) {
    if (e.source === id) linked.add(e.target)
    else if (e.target === id) linked.add(e.source)
  }
  return g.nodes.filter((n) => linked.has(n.id)).map((n) => n.id)
}

/**
 * 环半径：取「连线静止长度」与「子节点互不重叠」的较大值。
 * scale 预留给按层深放大半径，默认 1 即当前行为。
 */
export function ringRadius(
  parentExtent: number,
  childExtents: number[],
  step: number,
  scale = 1,
): number {
  if (!childExtents.length) return 0
  let r = Math.max(...childExtents.map((e) => parentExtent + e + LINK_REST))
  if (childExtents.length > 1) {
    let pair = 0
    for (let i = 0; i < childExtents.length; i++) {
      for (let j = i + 1; j < childExtents.length; j++) {
        pair = Math.max(pair, childExtents[i] + childExtents[j] + COLLISION_GAP)
      }
    }
    r = Math.max(r, pair / (2 * Math.sin(step / 2)))
  }
  return r * scale
}

/**
 * 把 parentId 的直接子节点按 360°/N 均分到同一圆环：起始角正东 0°，
 * 屏幕视觉逆时针。纯函数：只改子节点坐标，不修改入参。
 */
export function arrangeChildren(g: Graph, parentId: string, scale = 1): Graph {
  const parent = g.nodes.find((n) => n.id === parentId)
  if (!parent) return g
  const kids = neighborIds(g, parentId).map((id) => g.nodes.find((n) => n.id === id)!)
  const count = kids.length
  if (!count) return g
  const step = (2 * Math.PI) / count
  const r = ringRadius(
    nodeExtent(parent.label),
    kids.map((c) => nodeExtent(c.label)),
    step,
    scale,
  )

  const placed = new Map(
    kids.map((c, i) => [
      c.id,
      { x: parent.x + Math.cos(i * step) * r, y: parent.y - Math.sin(i * step) * r },
    ] as const),
  )
  return {
    ...g,
    nodes: g.nodes.map((node) => {
      const at = placed.get(node.id)
      return at ? { ...node, ...at } : node
    }),
  }
}

export interface BfsTree {
  /** 到根的边数 */
  depth: Map<string, number>
  /** BFS 树上的父节点，根为 null */
  parent: Map<string, string | null>
  /** BFS 树上的子节点，按 g.nodes 顺序 */
  children: Map<string, string[]>
  /** BFS 访问顺序，根在前 */
  order: string[]
}

/** 从 rootId 沿无向边 BFS，非树边忽略；邻居按 g.nodes 顺序访问 */
export function bfsTree(g: Graph, rootId: string): BfsTree {
  const tree: BfsTree = {
    depth: new Map(),
    parent: new Map(),
    children: new Map(),
    order: [],
  }
  if (!g.nodes.some((n) => n.id === rootId)) return tree
  tree.depth.set(rootId, 0)
  tree.parent.set(rootId, null)
  tree.children.set(rootId, [])
  tree.order.push(rootId)
  for (let i = 0; i < tree.order.length; i++) {
    const id = tree.order[i]
    for (const nb of neighborIds(g, id)) {
      if (tree.depth.has(nb)) continue
      tree.depth.set(nb, tree.depth.get(id)! + 1)
      tree.parent.set(nb, id)
      tree.children.get(id)!.push(nb)
      tree.children.set(nb, [])
      tree.order.push(nb)
    }
  }
  return tree
}

/**
 * 连通分量的主节点：度数最高者（用户心智里的中心）。
 * 平局时优先调用方给的锚点 id，再按 g.nodes 顺序取最靠前者，保证结果确定。
 * shortcut: 用度数近似「中心」，星型/树结构够用；稠密图出现多个高度数节点时需改为可指定根
 */
export function componentRoot(g: Graph, id: string): string {
  const seen = new Set([id])
  const queue = [id]
  for (let i = 0; i < queue.length; i++) {
    for (const nb of neighborIds(g, queue[i])) {
      if (seen.has(nb)) continue
      seen.add(nb)
      queue.push(nb)
    }
  }
  const deg = degreeOf(g)
  let root = id
  let best = -1
  for (const n of g.nodes) {
    if (!seen.has(n.id)) continue
    const d = deg.get(n.id) ?? 0
    if (d > best) {
      best = d
      root = n.id
    }
  }
  // 锚点本身就在最高度数集合里时，尊重用户正在操作的那个节点
  return (deg.get(id) ?? 0) === best ? id : root
}

/**
 * 按 BFS 深度放射布局：根不动；每个节点把 BFS 子节点摆到自己的局部环上，
 * 其中分支节点（有子节点）再沿「根 → 落点」方向推到 r = R0*(1+1.1*depth)。
 * 外移的节点会被弹簧按 LINK_REST 拉回，因此整分量钉住。
 * 纯函数：返回新图，只动 rootId 所在分量。
 */
export function layoutRadial(g: Graph, rootId: string): Graph {
  const root = g.nodes.find((n) => n.id === rootId)
  if (!root) return g
  const tree = bfsTree(g, rootId)
  const ext = new Map(g.nodes.map((n) => [n.id, nodeExtent(n.label)] as const))
  const localR = (id: string): number => {
    const kids = tree.children.get(id) ?? []
    if (!kids.length) return 0
    return ringRadius(
      ext.get(id)!,
      kids.map((k) => ext.get(k)!),
      (2 * Math.PI) / kids.length,
    )
  }
  const r0 = localR(rootId)
  const at = new Map<string, { x: number; y: number }>([[rootId, { x: root.x, y: root.y }]])

  for (const id of tree.order) {
    const kids = tree.children.get(id) ?? []
    if (!kids.length) continue
    const p = at.get(id)!
    const r = localR(id)
    const step = (2 * Math.PI) / kids.length
    kids.forEach((kid, i) => {
      let x = p.x + Math.cos(i * step) * r
      let y = p.y - Math.sin(i * step) * r
      if ((tree.children.get(kid) ?? []).length) {
        const d = tree.depth.get(kid)!
        const target = Math.max(
          r0 * (1 + 1.1 * d),
          localR(id) + localR(kid) + COLLISION_GAP,
        )
        const dx = x - root.x
        const dy = y - root.y
        const len = Math.hypot(dx, dy) || 1
        x = root.x + (dx / len) * target
        y = root.y + (dy / len) * target
      }
      at.set(kid, { x, y })
    })
  }

  return {
    ...g,
    nodes: g.nodes.map((node) => {
      const pos = at.get(node.id)
      return pos ? { ...node, ...pos, pinned: true } : node
    }),
  }
}
