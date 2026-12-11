import { describe, expect, test } from 'bun:test'
import { MAX_ZOOM, MIN_ZOOM, clamp, toScreen, toWorld, zoomAt } from '../src/lib/viewport'
import type { Camera } from '../src/lib/types'

const cam: Camera = { x: 120, y: 80, k: 1.5 }

describe('viewport', () => {
  test('屏幕/世界坐标互逆', () => {
    const p = { x: 33.3, y: -12.7 }
    const back = toWorld(toScreen(p, cam), cam)
    expect(back.x).toBeCloseTo(p.x, 10)
    expect(back.y).toBeCloseTo(p.y, 10)
  })

  test('以光标为中心缩放时锚点世界坐标不变', () => {
    const cursor = { x: 400, y: 300 }
    const before = toWorld(cursor, cam)
    const zoomed = zoomAt(cam, cursor, 1.8)
    const after = toWorld(cursor, zoomed)
    expect(after.x).toBeCloseTo(before.x, 8)
    expect(after.y).toBeCloseTo(before.y, 8)
    expect(zoomed.k).toBeCloseTo(cam.k * 1.8, 8)
  })

  test('缩放倍率被钳制', () => {
    let c = cam
    for (let i = 0; i < 50; i++) c = zoomAt(c, { x: 0, y: 0 }, 2)
    expect(c.k).toBe(MAX_ZOOM)
    for (let i = 0; i < 100; i++) c = zoomAt(c, { x: 0, y: 0 }, 0.5)
    expect(c.k).toBe(MIN_ZOOM)
  })

  test('clamp', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-1, 0, 3)).toBe(0)
    expect(clamp(2, 0, 3)).toBe(2)
  })
})
