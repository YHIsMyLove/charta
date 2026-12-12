import { describe, expect, test } from 'bun:test'
import { CURVE_BOW_MAX, CURVE_BOW_RATIO, edgeCurve, quadraticPoint } from '../src/lib/edge'

const BOX = { w: 100, h: 40 }

describe('edgeCurve', () => {
  test('两端点落在各自节点矩形边界上', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 400, y: 0 }
    const c = edgeCurve(a, BOX.w, BOX.h, b, BOX.w, BOX.h)

    expect(c.from.x).toBeCloseTo(50, 8)
    expect(c.from.y).toBeCloseTo(0, 8)
    expect(c.to.x).toBeCloseTo(350, 8)
    expect(c.to.y).toBeCloseTo(0, 8)
  })

  test('中点在曲线上，且相对弦中点偏移半个 bow', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 300, y: 200 }
    const c = edgeCurve(a, BOX.w, BOX.h, b, BOX.w, BOX.h)

    const t = quadraticPoint(c.from, c.control, c.to, 0.5)
    expect(c.mid.x).toBeCloseTo(t.x, 10)
    expect(c.mid.y).toBeCloseTo(t.y, 10)

    const chordMid = { x: (c.from.x + c.to.x) / 2, y: (c.from.y + c.to.y) / 2 }
    const len = Math.hypot(c.to.x - c.from.x, c.to.y - c.from.y)
    const bow = Math.min(CURVE_BOW_MAX, len * CURVE_BOW_RATIO)
    expect(Math.hypot(c.mid.x - chordMid.x, c.mid.y - chordMid.y)).toBeCloseTo(bow / 2, 8)
  })

  test('节点重合时不产生 NaN', () => {
    const p = { x: 12, y: 34 }
    const c = edgeCurve(p, BOX.w, BOX.h, p, BOX.w, BOX.h)
    for (const v of [c.from, c.control, c.to, c.mid]) {
      expect(Number.isFinite(v.x)).toBe(true)
      expect(Number.isFinite(v.y)).toBe(true)
    }
    expect(c.mid.x).toBeCloseTo(p.x, 8)
    expect(c.mid.y).toBeCloseTo(p.y, 8)
  })

  test('path d 从 from 开始、到 to 结束', () => {
    const c = edgeCurve({ x: 0, y: 0 }, BOX.w, BOX.h, { x: 200, y: 100 }, BOX.w, BOX.h)
    expect(c.d.startsWith(`M${c.from.x},${c.from.y}`)).toBe(true)
    expect(c.d.endsWith(`${c.to.x},${c.to.y}`)).toBe(true)
  })
})
