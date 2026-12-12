import type { Rect } from './node-shape'
import type { Camera, Vec } from './types'
import { toWorld } from './viewport'

export interface Size {
  width: number
  height: number
}

/** 小地图上 1 个世界单位最多占 1px，避免两三个节点被放大到铺满整个小地图 */
const MAX_SCALE = 1

/** 一组点的世界包围盒；空集返回 null */
export function worldBounds(points: readonly Vec[]): Rect | null {
  if (!points.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** 主画布当前可见区域换算到世界坐标 */
export function viewportWorldRect(cam: Camera, screen: Size): Rect {
  const topLeft = toWorld({ x: 0, y: 0 }, cam)
  const bottomRight = toWorld({ x: screen.width, y: screen.height }, cam)
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  }
}

/** 把世界矩形等比装进小地图并居中；返回值可直接当相机用小地图坐标 */
export function fitCamera(bounds: Rect, screen: Size, padding: number): Camera {
  const k = Math.min(
    MAX_SCALE,
    (screen.width - padding * 2) / Math.max(bounds.width, 1),
    (screen.height - padding * 2) / Math.max(bounds.height, 1),
  )
  return {
    k,
    x: screen.width / 2 - (bounds.x + bounds.width / 2) * k,
    y: screen.height / 2 - (bounds.y + bounds.height / 2) * k,
  }
}

/** 平移主相机，使世界点落在屏幕中心（缩放不变） */
export function centerOn(world: Vec, screen: Size, cam: Camera): Camera {
  return { ...cam, x: screen.width / 2 - world.x * cam.k, y: screen.height / 2 - world.y * cam.k }
}
