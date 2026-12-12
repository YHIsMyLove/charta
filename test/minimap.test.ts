import { describe, expect, test } from 'bun:test'
import { centerOn, fitCamera, viewportWorldRect, worldBounds } from '../src/lib/minimap'
import { toScreen, toWorld } from '../src/lib/viewport'

const MINI = { width: 176, height: 120 }
const PAD = 8

describe('worldBounds', () => {
  test('空图返回 null', () => {
    expect(worldBounds([])).toBeNull()
  })

  test('包含所有点且退化尺寸为 0', () => {
    expect(worldBounds([{ x: -30, y: 10 }])).toEqual({ x: -30, y: 10, width: 0, height: 0 })
    expect(
      worldBounds([
        { x: -30, y: 10 },
        { x: 50, y: -40 },
      ]),
    ).toEqual({ x: -30, y: -40, width: 80, height: 50 })
  })
})

describe('viewportWorldRect', () => {
  test('按相机平移与缩放换算可见世界矩形', () => {
    expect(viewportWorldRect({ x: 100, y: 50, k: 2 }, { width: 400, height: 300 })).toEqual({
      x: -50,
      y: -25,
      width: 200,
      height: 150,
    })
  })
})

describe('fitCamera', () => {
  test('包围盒中心落在小地图中心', () => {
    const bounds = { x: -100, y: -50, width: 200, height: 100 }
    const cam = fitCamera(bounds, MINI, PAD)
    const center = toScreen({ x: 0, y: 0 }, cam)
    expect(center.x).toBeCloseTo(MINI.width / 2, 6)
    expect(center.y).toBeCloseTo(MINI.height / 2, 6)
  })

  test('等比缩放后四个角都落在内边距之内', () => {
    const bounds = { x: 20, y: -60, width: 400, height: 90 }
    const cam = fitCamera(bounds, MINI, PAD)
    for (const p of [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    ]) {
      const s = toScreen(p, cam)
      expect(s.x).toBeGreaterThanOrEqual(PAD - 1e-6)
      expect(s.x).toBeLessThanOrEqual(MINI.width - PAD + 1e-6)
      expect(s.y).toBeGreaterThanOrEqual(PAD - 1e-6)
      expect(s.y).toBeLessThanOrEqual(MINI.height - PAD + 1e-6)
    }
  })

  test('极小包围盒不会放大超过 1:1', () => {
    const cam = fitCamera({ x: 0, y: 0, width: 0, height: 0 }, MINI, PAD)
    expect(cam.k).toBeLessThanOrEqual(1)
    expect(cam.k).toBeGreaterThan(0)
  })

  test('世界点与小地图点可无损往返', () => {
    const cam = fitCamera({ x: -200, y: -120, width: 400, height: 240 }, MINI, PAD)
    const p = { x: 37, y: -18 }
    const back = toWorld(toScreen(p, cam), cam)
    expect(back.x).toBeCloseTo(p.x, 9)
    expect(back.y).toBeCloseTo(p.y, 9)
  })
})

describe('centerOn', () => {
  test('把世界点移到主画布中心且保持缩放', () => {
    const screen = { width: 1200, height: 800 }
    const cam = { x: 12, y: -34, k: 1.7 }
    const next = centerOn({ x: 250, y: -90 }, screen, cam)
    expect(next.k).toBe(cam.k)
    const s = toScreen({ x: 250, y: -90 }, next)
    expect(s.x).toBeCloseTo(screen.width / 2, 9)
    expect(s.y).toBeCloseTo(screen.height / 2, 9)
  })
})
