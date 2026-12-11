import { describe, expect, test } from 'bun:test'
import { formatLocalDate } from '../src/lib/io'

describe('io', () => {
  test('导出文件名按本地时区取日期', () => {
    expect(formatLocalDate(new Date(2026, 0, 2, 0, 30))).toBe('2026-01-02')
    expect(formatLocalDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
})
