import type { Camera, Vec } from './types'

export const MIN_ZOOM = 0.2
export const MAX_ZOOM = 3

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

export const toScreen = (p: Vec, cam: Camera): Vec => ({
  x: p.x * cam.k + cam.x,
  y: p.y * cam.k + cam.y,
})

export const toWorld = (p: Vec, cam: Camera): Vec => ({
  x: (p.x - cam.x) / cam.k,
  y: (p.y - cam.y) / cam.k,
})

/** 以屏幕上某点为锚缩放：该点对应的世界坐标保持不动 */
export function zoomAt(cam: Camera, screen: Vec, factor: number): Camera {
  const k = clamp(cam.k * factor, MIN_ZOOM, MAX_ZOOM)
  const world = toWorld(screen, cam)
  return { k, x: screen.x - world.x * k, y: screen.y - world.y * k }
}
