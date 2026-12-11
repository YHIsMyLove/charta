export interface Vec {
  x: number
  y: number
}

export interface Camera {
  x: number
  y: number
  k: number
}

export interface GraphNode {
  id: string
  label: string
  x: number
  y: number
  /** 用户拖动过的节点固定在原地，不再被力导向挪动 */
  pinned?: boolean
}

export interface GraphEdge {
  id: string
  source: string
  target: string
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}
