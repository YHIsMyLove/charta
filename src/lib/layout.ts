import type { Graph, GraphNode } from './types'
import { nodeExtent } from './node-shape'

/** 布局参数：节点尺寸由文字框外接圆决定，斥力/间距需随之放大 */
const REPULSION = 9000
const COLLISION_GAP = 28
const LINK_REST = 130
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
