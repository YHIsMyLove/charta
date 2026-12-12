import { degreeOf } from './graph'
import type { Camera, Graph, Vec } from './types'

/** 节点视觉参数集中在这里调：字号、行高、内边距、最大宽度、圆角 */
export interface NodeStyle {
  fontSize: number
  lineHeight: number
  paddingX: number
  paddingY: number
  maxWidth: number
  minWidth: number
  minHeight: number
  radius: number
  maxLines: number
}

export const NODE_STYLE: NodeStyle = {
  fontSize: 13,
  lineHeight: 18,
  paddingX: 11,
  paddingY: 8,
  maxWidth: 168,
  minWidth: 48,
  minHeight: 34,
  radius: 12,
  maxLines: 3,
}

/** 粗略字宽估计：不依赖 DOM，保证布局与单测可复现（CJK 按全角，半角按比例） */
export function textWidth(text: string, fontSize: number = NODE_STYLE.fontSize): number {
  let w = 0
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0
    if (c >= 0x2e80) w += fontSize
    else if (/[iljtfrI.,:;'!|]/.test(ch)) w += fontSize * 0.34
    else if (/[MW@#%&]/.test(ch)) w += fontSize * 0.9
    else if (ch === ' ') w += fontSize * 0.3
    else w += fontSize * 0.58
  }
  return w
}

interface Token {
  text: string
  /** 该词前面原本有空格（英文单词之间需要保留） */
  space: boolean
}

/** 切成换行单位：CJK 一字一个，其余连续字符成词 */
function tokenize(label: string): Token[] {
  const tokens: Token[] = []
  let word = ''
  let space = false
  const flush = (): void => {
    if (word) tokens.push({ text: word, space })
    word = ''
    space = false
  }
  for (const ch of label) {
    if (/\s/.test(ch)) {
      flush()
      space = true
      continue
    }
    if ((ch.codePointAt(0) ?? 0) >= 0x2e80) {
      flush()
      tokens.push({ text: ch, space })
      space = false
      continue
    }
    word += ch
  }
  flush()
  return tokens
}

/** 贪心按词换行；超长单词按字符切断 */
export function wrapLabel(
  label: string,
  maxWidth: number,
  fontSize: number = NODE_STYLE.fontSize,
): string[] {
  const text = label.trim()
  if (!text) return []
  const lines: string[] = []
  let line = ''
  const pushWord = (tok: Token): void => {
    const sep = line && tok.space ? ' ' : ''
    const candidate = line + sep + tok.text
    if (!line || textWidth(candidate, fontSize) <= maxWidth) {
      line = candidate
      return
    }
    lines.push(line)
    line = tok.text
  }
  for (const tok of tokenize(text)) {
    if (textWidth(tok.text, fontSize) <= maxWidth) {
      pushWord(tok)
      continue
    }
    // 单个词超宽：逐字塞进当前行
    for (const ch of tok.text) {
      if (line && textWidth(line + ch, fontSize) > maxWidth) {
        lines.push(line)
        line = ch
      } else {
        line += ch
      }
    }
  }
  if (line) lines.push(line)
  return lines
}

function clipWithEllipsis(text: string, maxWidth: number, fontSize: number): string {
  const ell = '…'
  const limit = maxWidth - textWidth(ell, fontSize)
  let out = ''
  for (const ch of text) {
    if (textWidth(out + ch, fontSize) > limit) break
    out += ch
  }
  return out.trimEnd() + ell
}

/** 超过 maxLines 时保留前几行，最后一行截断加省略号 */
export function truncateLines(
  lines: string[],
  maxLines: number,
  maxWidth: number,
  fontSize: number = NODE_STYLE.fontSize,
): { lines: string[]; truncated: boolean } {
  if (lines.length <= maxLines) return { lines, truncated: false }
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = clipWithEllipsis(kept[maxLines - 1], maxWidth, fontSize)
  return { lines: kept, truncated: true }
}

export interface NodeBox {
  width: number
  height: number
  /** 渲染用的行（已含省略号） */
  lines: string[]
  truncated: boolean
  rx: number
}

/** 纯函数：由文字计算节点宽高、换行与圆角 */
export function nodeBox(label: string, style: NodeStyle = NODE_STYLE): NodeBox {
  const text = label.trim()
  const innerMax = style.maxWidth - style.paddingX * 2
  if (!text) {
    return {
      width: style.minWidth,
      height: style.minHeight,
      lines: [],
      truncated: false,
      rx: Math.min(style.radius, style.minHeight / 2),
    }
  }
  const wrapped = wrapLabel(text, innerMax, style.fontSize)
  const { lines, truncated } = truncateLines(wrapped, style.maxLines, innerMax, style.fontSize)
  const textW = Math.max(...lines.map((l) => textWidth(l, style.fontSize)))
  const width = Math.min(style.maxWidth, Math.max(style.minWidth, textW + style.paddingX * 2))
  const height = Math.max(style.minHeight, lines.length * style.lineHeight + style.paddingY * 2)
  return { width, height, lines, truncated, rx: Math.min(style.radius, height / 2) }
}

/** 从世界尺寸估算碰撞半径（外接圆） */
export function nodeExtent(label: string, style: NodeStyle = NODE_STYLE): number {
  const b = nodeBox(label, style)
  return Math.hypot(b.width, b.height) / 2
}

/** 中心到目标的射线与节点矩形的交点，用于连线落在形状边界 */
export function rectEdgePoint(
  center: Vec,
  width: number,
  height: number,
  target: Vec,
): Vec {
  const dx = target.x - center.x
  const dy = target.y - center.y
  if (!dx && !dy) return { x: center.x, y: center.y }
  const hw = width / 2
  const hh = height / 2
  const scale = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity)
  return { x: center.x + dx * scale, y: center.y + dy * scale }
}

/** hover 高亮集合：自身 + 1-hop 邻居 + 直接相连的边 */
export function hoverSet(
  g: Graph,
  id: string | null,
): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set<string>()
  const edges = new Set<string>()
  if (!id || !g.nodes.some((n) => n.id === id)) return { nodes, edges }
  nodes.add(id)
  for (const e of g.edges) {
    if (e.source === id) nodes.add(e.target)
    else if (e.target === id) nodes.add(e.source)
    else continue
    edges.add(e.id)
  }
  return { nodes, edges }
}

/** 主节点：当前选中 + 度数 Top N（度数至少 1） */
export function primaryIds(
  g: Graph,
  selection: string[],
  topN = 8,
  minDegree = 1,
): Set<string> {
  const deg = degreeOf(g)
  const ids = new Set(selection.filter((id) => deg.has(id)))
  const ranked = g.nodes
    .filter((n) => (deg.get(n.id) ?? 0) >= minDegree)
    .sort((a, b) => (deg.get(b.id)! - deg.get(a.id)!) || a.id.localeCompare(b.id))
  for (const n of ranked.slice(0, topN)) ids.add(n.id)
  return ids
}

export interface LabelCandidate {
  id: string
  /** 世界坐标中心 */
  x: number
  y: number
  /** 世界尺寸 */
  width: number
  height: number
  primary: boolean
  /** 贪心顺序，通常用度数 */
  priority: number
  /** 世界字号，缺省用 NODE_STYLE.fontSize */
  fontSize?: number
}

export interface LabelOptions {
  /** 文字投影到屏幕后的最小可读字号（px），小于它就隐藏非主节点文字 */
  minFontPx: number
  /** 已显示文字框之间的最小屏幕间距 */
  gap: number
}

export const LABEL_OPTIONS: LabelOptions = {
  minFontPx: 10,
  gap: 6,
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const overlaps = (a: Rect, b: Rect, gap: number): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap

/**
 * 缩放下的文字贪心分配：主节点与 hover 强制显示；其余节点在屏幕投影
 * 足够大可读、且文字框不与已分配文字框重叠时显示。返回屏幕坐标矩形。
 */
export function planLabels(
  candidates: LabelCandidate[],
  cam: Camera,
  forced: Set<string> = new Set(),
  options: LabelOptions = LABEL_OPTIONS,
): { visible: Set<string>; rects: Map<string, Rect> } {
  const visible = new Set<string>()
  const rects = new Map<string, Rect>()
  const rank = (c: LabelCandidate): number => (forced.has(c.id) ? 2 : c.primary ? 1 : 0)
  const sorted = [...candidates].sort(
    (a, b) => rank(b) - rank(a) || b.priority - a.priority || a.id.localeCompare(b.id),
  )
  for (const c of sorted) {
    const w = c.width * cam.k
    const h = c.height * cam.k
    const always = rank(c) > 0
    const fontPx = (c.fontSize ?? NODE_STYLE.fontSize) * cam.k
    if (!always && fontPx < options.minFontPx) continue
    const rect: Rect = {
      x: c.x * cam.k + cam.x - w / 2,
      y: c.y * cam.k + cam.y - h / 2,
      width: w,
      height: h,
    }
    if (!always) {
      let hit = false
      for (const other of rects.values()) {
        if (overlaps(rect, other, options.gap)) {
          hit = true
          break
        }
      }
      if (hit) continue
    }
    visible.add(c.id)
    rects.set(c.id, rect)
  }
  return { visible, rects }
}
