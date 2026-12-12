<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { degreeOf } from '../lib/graph'
import { edgeCurve } from '../lib/edge'
import {
  NODE_STYLE,
  hoverSet,
  nodeBox,
  planLabels,
  primaryIds,
  rectEdgePoint,
} from '../lib/node-shape'
import type { NodeBox } from '../lib/node-shape'
import { toScreen, toWorld, zoomAt } from '../lib/viewport'
import type { GraphNode, Vec } from '../lib/types'
import {
  beginNewNode,
  beginRename,
  cancelEditing,
  clearSelection,
  confirmEditing,
  connectNodes,
  createChainChild,
  deleteEdge,
  isSelected,
  selectOnly,
  state,
  toggleSelect,
} from '../store'

const root = ref<HTMLDivElement | null>(null)
const editInput = ref<HTMLInputElement | null>(null)
const panning = ref(false)
const hoverId = ref<string | null>(null)
const hoverEdgeId = ref<string | null>(null)

const deg = computed(() => degreeOf(state.graph))
const nodeMap = computed(() => new Map(state.graph.nodes.map((n) => [n.id, n] as const)))
const boxes = computed(
  () => new Map(state.graph.nodes.map((n) => [n.id, nodeBox(n.label)] as const)),
)
const hover = computed(() => hoverSet(state.graph, hoverId.value))
const primary = computed(() => primaryIds(state.graph, state.selection))

const labelPlan = computed(() =>
  planLabels(
    state.graph.nodes.map((n) => {
      const b = boxes.value.get(n.id)!
      return {
        id: n.id,
        x: n.x,
        y: n.y,
        width: b.width,
        height: b.height,
        primary: primary.value.has(n.id),
        priority: deg.value.get(n.id) ?? 0,
      }
    }),
    state.camera,
    hover.value.nodes,
  ),
)

type Drag =
  | { kind: 'pan'; start: Vec; cam: Vec; button: number; moved: boolean }
  | { kind: 'connect'; from: string }

let drag: Drag | null = null

function rel(e: { clientX: number; clientY: number }): Vec {
  const rect = root.value!.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}

function nodeAtScreen(x: number, y: number): string | null {
  // elementsFromPoint 不返回 SVG <g>，必须用 closest 向上找
  const el = document.elementFromPoint(x, y)
  const group = el?.closest?.('[data-node-id]') as HTMLElement | SVGElement | null
  return group?.dataset?.nodeId ?? null
}

function edgeAtScreen(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)
  const hit = el?.closest?.('[data-edge-id]') as HTMLElement | SVGElement | null
  return hit?.dataset?.edgeId ?? null
}

// ---------- 画布交互 ----------

function onMouseDown(e: MouseEvent): void {
  // 中键拖拽平移时阻止浏览器的自动滚动
  if (e.button === 1) e.preventDefault()
}

function onPointerDown(e: PointerEvent): void {
  if (state.editing) confirmEditing()
  const screen = rel(e)

  // 右键从节点拉出连线
  if (e.button === 2) {
    const id = nodeAtScreen(e.clientX, e.clientY)
    if (!id) return
    drag = { kind: 'connect', from: id }
    state.connect = { from: id, to: toWorld(screen, state.camera) }
    root.value!.setPointerCapture(e.pointerId)
    e.preventDefault()
    return
  }

  // 左键 / 中键：平移画布（在节点上按下也一样）
  if (e.button !== 0 && e.button !== 1) return
  drag = {
    kind: 'pan',
    start: screen,
    cam: { x: state.camera.x, y: state.camera.y },
    button: e.button,
    moved: false,
  }
  panning.value = true
  hoverEdgeId.value = null
  root.value!.setPointerCapture(e.pointerId)
  e.preventDefault()
}

function onBackgroundDblclick(e: MouseEvent): void {
  if ((e.target as Element | null)?.closest('[data-node-id]')) return
  if (state.editing) confirmEditing()
  beginNewNode(toWorld(rel(e), state.camera))
}

function onWheel(e: WheelEvent): void {
  state.camera = zoomAt(state.camera, rel(e), Math.exp(-e.deltaY * 0.0015))
}

function onPointerMove(e: PointerEvent): void {
  const screen = rel(e)
  const world = toWorld(screen, state.camera)
  state.pointer = world
  if (!drag) {
    hoverId.value = nodeAtScreen(e.clientX, e.clientY)
    // 节点在上层，悬停节点时不显示剪刀；其余情况取指针下的连线
    hoverEdgeId.value = hoverId.value ? null : edgeAtScreen(e.clientX, e.clientY)
  }
  if (!drag) return

  if (drag.kind === 'pan') {
    const dx = screen.x - drag.start.x
    const dy = screen.y - drag.start.y
    if (Math.hypot(dx, dy) > 2) drag.moved = true
    state.camera = { ...state.camera, x: drag.cam.x + dx, y: drag.cam.y + dy }
  } else {
    state.connect = { from: drag.from, to: world }
    const target = nodeAtScreen(e.clientX, e.clientY)
    state.connectTarget = target && target !== drag.from ? target : null
  }
}

function onPointerUp(e: PointerEvent): void {
  const d = drag
  drag = null
  panning.value = false
  root.value?.releasePointerCapture?.(e.pointerId)
  if (!d) return

  if (d.kind === 'connect') {
    const target = nodeAtScreen(e.clientX, e.clientY)
    if (target && target !== d.from) connectNodes(d.from, target)
    state.connect = null
    state.connectTarget = null
    return
  }

  // 没有拖动的左键单击：选中/加选/点空白取消选择
  if (!d.moved && d.button === 0) {
    const id = nodeAtScreen(e.clientX, e.clientY)
    if (id) {
      if (e.shiftKey) toggleSelect(id)
      else selectOnly(id)
    } else {
      clearSelection()
    }
  }
}

function onPointerCancel(): void {
  drag = null
  panning.value = false
  state.connect = null
  state.connectTarget = null
}

function onPointerLeave(): void {
  if (!drag) {
    hoverId.value = null
    hoverEdgeId.value = null
  }
}

function onNodeDblclick(e: MouseEvent, node: GraphNode): void {
  e.stopPropagation()
  beginRename(node.id)
}

// ---------- 命名输入框 ----------

const editingNode = computed(() =>
  state.editing ? (nodeMap.value.get(state.editing.nodeId) ?? null) : null,
)

const draft = computed({
  get: () => state.editing?.draft ?? '',
  set: (v: string) => {
    if (state.editing) state.editing.draft = v
  },
})

const editStyle = computed(() => {
  const n = editingNode.value
  if (!n) return {}
  const s = toScreen(n, state.camera)
  const b = boxes.value.get(n.id)!
  return {
    left: `${s.x}px`,
    top: `${s.y}px`,
    width: `${Math.max(120, b.width * state.camera.k + 24)}px`,
  }
})

watch(
  () => state.editing?.nodeId,
  async (id) => {
    if (!id) return
    await nextTick()
    editInput.value?.focus()
    editInput.value?.select()
  },
)

function onEditKey(e: KeyboardEvent): void {
  if (e.key === 'Enter') {
    e.preventDefault()
    confirmEditing()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    cancelEditing()
  } else if (e.key === 'Tab') {
    e.preventDefault()
    confirmEditing()
    createChainChild()
  }
}

function onEditBlur(): void {
  if (state.editing) confirmEditing()
}

// ---------- 绘制 ----------

const curves = computed(() => {
  const hovering = hoverId.value !== null
  return state.graph.edges
    .map((e) => {
      const a = nodeMap.value.get(e.source)
      const b = nodeMap.value.get(e.target)
      if (!a || !b) return null
      const ba = boxes.value.get(a.id)!
      const bb = boxes.value.get(b.id)!
      const curve = edgeCurve(a, ba.width, ba.height, b, bb.width, bb.height)
      const active = hoverEdgeId.value === e.id || (hovering && hover.value.edges.has(e.id))
      return {
        id: e.id,
        d: curve.d,
        mid: curve.mid,
        active,
        dim: hovering && !active,
      }
    })
    .filter(
      (c): c is { id: string; d: string; mid: Vec; active: boolean; dim: boolean } => c !== null,
    )
})

/** 悬停连线中点的剪刀图标位置（屏幕坐标） */
const scissor = computed(() => {
  const id = hoverEdgeId.value
  if (!id) return null
  const curve = curves.value.find((c) => c.id === id)
  if (!curve) return null
  const p = toScreen(curve.mid, state.camera)
  return { id, x: p.x, y: p.y }
})

function cutEdge(id: string): void {
  deleteEdge(id)
  hoverEdgeId.value = null
}

const connectPath = computed(() => {
  const c = state.connect
  if (!c) return ''
  const a = nodeMap.value.get(c.from)
  if (!a) return ''
  const box = boxes.value.get(a.id)!
  const s = rectEdgePoint(a, box.width, box.height, c.to)
  const dx = c.to.x - s.x
  const dy = c.to.y - s.y
  const d = Math.hypot(dx, dy) || 1
  const bow = Math.min(40, d * 0.12)
  const mx = (s.x + c.to.x) / 2 - (dy / d) * bow
  const my = (s.y + c.to.y) / 2 + (dx / d) * bow
  return `M${s.x},${s.y} Q${mx},${my} ${c.to.x},${c.to.y}`
})

const boxOf = (id: string): NodeBox => boxes.value.get(id)!
const isHot = (id: string): boolean => hoverId.value === id
const isNeighbor = (id: string): boolean => hover.value.nodes.has(id) && !isHot(id)
const nodeFill = (id: string): string =>
  isSelected(id) ? '#2b2748' : hover.value.nodes.has(id) ? '#232036' : '#1c1c2b'
const nodeStroke = (id: string): string =>
  isSelected(id) || isHot(id) ? '#8b7cff' : isNeighbor(id) ? '#6f63b8' : '#3a3c52'
const nodeStrokeWidth = (id: string): number => (isSelected(id) || isHot(id) ? 2.5 : 1.5)
const textFill = (id: string): string =>
  hover.value.nodes.has(id) ? 'rgba(240,240,250,0.95)' : 'rgba(230,231,240,0.78)'
</script>

<template>
  <div
    ref="root"
    class="absolute inset-0 select-none"
    :class="panning ? 'cursor-grabbing' : ''"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @pointerleave="onPointerLeave"
    @dblclick="onBackgroundDblclick"
    @wheel.prevent="onWheel"
    @mousedown="onMouseDown"
    @contextmenu.prevent
  >
    <svg class="h-full w-full" :class="panning ? 'cursor-grabbing' : 'cursor-default'">
      <g :transform="`translate(${state.camera.x} ${state.camera.y}) scale(${state.camera.k})`">
        <path
          v-for="c in curves"
          :key="c.id"
          :d="c.d"
          fill="none"
          :stroke="c.active ? '#8b7cff' : '#3a3c55'"
          :stroke-width="c.active ? 2 : 1.5"
          :opacity="c.dim ? 0.12 : 1"
          pointer-events="none"
        />
        <path
          v-for="c in curves"
          :key="`hit-${c.id}`"
          :d="c.d"
          :data-edge-id="c.id"
          fill="none"
          stroke="transparent"
          stroke-width="14"
          pointer-events="stroke"
        />
        <path
          v-if="state.connect"
          :d="connectPath"
          fill="none"
          stroke="#7c6cff"
          stroke-width="1.5"
          stroke-dasharray="4 4"
          pointer-events="none"
        />

        <g
          v-for="n in state.graph.nodes"
          :key="n.id"
          :data-node-id="n.id"
          :transform="`translate(${n.x} ${n.y})`"
          class="cursor-grab"
          :opacity="hoverId === null || hover.nodes.has(n.id) ? 1 : 0.18"
          @dblclick.stop="onNodeDblclick($event, n)"
        >
          <title>{{ n.label }}</title>
          <rect
            v-if="state.connectTarget === n.id"
            :x="-(boxOf(n.id).width / 2 + 5)"
            :y="-(boxOf(n.id).height / 2 + 5)"
            :width="boxOf(n.id).width + 10"
            :height="boxOf(n.id).height + 10"
            :rx="boxOf(n.id).rx + 5"
            fill="none"
            stroke="#8b7cff"
            stroke-width="2"
            opacity="0.7"
          />
          <rect
            :x="-boxOf(n.id).width / 2"
            :y="-boxOf(n.id).height / 2"
            :width="boxOf(n.id).width"
            :height="boxOf(n.id).height"
            :rx="boxOf(n.id).rx"
            :fill="nodeFill(n.id)"
            :stroke="nodeStroke(n.id)"
            :stroke-width="nodeStrokeWidth(n.id)"
          />
          <text
            v-if="n.label && labelPlan.visible.has(n.id)"
            text-anchor="middle"
            dominant-baseline="central"
            :fill="textFill(n.id)"
            :style="{ fontSize: `${NODE_STYLE.fontSize}px` }"
            pointer-events="none"
          >
            <tspan
              v-for="(line, i) in boxOf(n.id).lines"
              :key="i"
              x="0"
              :y="(i - (boxOf(n.id).lines.length - 1) / 2) * NODE_STYLE.lineHeight"
            >
              {{ line }}
            </tspan>
          </text>
        </g>
      </g>
    </svg>

    <button
      v-if="scissor"
      type="button"
      :data-edge-id="scissor.id"
      class="absolute z-10 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#8b7cff]/60 bg-[#1c1c28] text-[#cfc9ff] shadow-lg transition-colors hover:border-[#8b7cff] hover:bg-[#2b2748]"
      :style="{ left: `${scissor.x}px`, top: `${scissor.y}px` }"
      aria-label="删除连线"
      title="删除连线"
      @pointerdown.stop
      @click.stop="cutEdge(scissor.id)"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <line x1="20" y1="4" x2="8.12" y2="15.88" />
        <line x1="14.47" y1="14.48" x2="20" y2="20" />
        <line x1="8.12" y1="8.12" x2="12" y2="12" />
      </svg>
    </button>

    <input
      v-if="state.editing && editingNode"
      ref="editInput"
      v-model="draft"
      class="absolute z-10 w-44 -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#7c6cff]/70 bg-[#16161f] px-2 py-1 text-center text-sm text-white shadow-lg outline-none"
      :style="editStyle"
      spellcheck="false"
      autocomplete="off"
      @keydown="onEditKey"
      @blur="onEditBlur"
      @pointerdown.stop
    />

    <div
      v-if="!state.graph.nodes.length"
      class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center"
    >
      <p class="text-lg font-medium tracking-wide text-white/60">Charta</p>
      <p class="text-sm text-white/30">双击空白处新建节点 · 选中节点按 Tab 延伸 · 右键拖拽连线</p>
    </div>

    <div class="pointer-events-none absolute bottom-4 left-4 text-[11px] leading-5 text-white/25">
      右键拖拽节点连线 · 左键拖动平移 · 滚轮缩放 · F2 改名
    </div>
  </div>
</template>
