import { rectEdgePoint } from './node-shape'
import type { Vec } from './types'

export const CURVE_BOW_MAX = 40
export const CURVE_BOW_RATIO = 0.12

/** 两个节点矩形之间连线的二次贝塞尔曲线（世界坐标） */
export interface EdgeCurve {
  from: Vec
  control: Vec
  to: Vec
  /** 曲线 t=0.5 处的点，剪刀图标锚点 */
  mid: Vec
  /** SVG path d */
  d: string
}

/** 二次贝塞尔在参数 t 处的点 */
export function quadraticPoint(from: Vec, control: Vec, to: Vec, t: number): Vec {
  const u = 1 - t
  return {
    x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
  }
}

/** 纯函数：连线从两个节点矩形边界出发，控制点沿中点法向偏移形成轻微弧线 */
export function edgeCurve(
  a: Vec,
  aw: number,
  ah: number,
  b: Vec,
  bw: number,
  bh: number,
): EdgeCurve {
  const from = rectEdgePoint(a, aw, ah, b)
  const to = rectEdgePoint(b, bw, bh, a)
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const bow = Math.min(CURVE_BOW_MAX, len * CURVE_BOW_RATIO)
  const control = {
    x: (from.x + to.x) / 2 - (dy / len) * bow,
    y: (from.y + to.y) / 2 + (dx / len) * bow,
  }
  return {
    from,
    control,
    to,
    mid: quadraticPoint(from, control, to, 0.5),
    d: `M${from.x},${from.y} Q${control.x},${control.y} ${to.x},${to.y}`,
  }
}
