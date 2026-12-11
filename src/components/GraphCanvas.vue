<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { degreeOf } from '../lib/graph'
import { radiusOf } from '../lib/layout'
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
  isSelected,
  selectOnly,
  state,
  toggleSelect,
} from '../store'

const root = ref<HTMLDivElement | null>(null)
const editInput = ref<HTMLInputElement | null>(null)
const panning = ref(false)

const deg = computed(() => degreeOf(state.graph))
const nodeMap = computed(() => new Map(state.graph.nodes.map((n) => [n.id, n] as const)))
const nodeRadius = (n: GraphNode): number => radiusOf(deg.value.get(n.id) ?? 0)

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
  return { left: `${s.x}px`, top: `${s.y}px` }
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

const curves = computed(() =>
  state.graph.edges
    .map((e) => {
      const a = nodeMap.value.get(e.source)
      const b = nodeMap.value.get(e.target)
      if (!a || !b) return null
      const ra = nodeRadius(a)
      const rb = nodeRadius(b)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1
      const ux = dx / d
      const uy = dy / d
      const sx = a.x + ux * ra
      const sy = a.y + uy * ra
      const ex = b.x - ux * rb
      const ey = b.y - uy * rb
      const bow = Math.min(40, d * 0.12)
      const mx = (sx + ex) / 2 - uy * bow
      const my = (sy + ey) / 2 + ux * bow
      return { id: e.id, d: `M${sx},${sy} Q${mx},${my} ${ex},${ey}` }
    })
    .filter((c): c is { id: string; d: string } => c !== null),
)

const connectPath = computed(() => {
  const c = state.connect
  if (!c) return ''
  const a = nodeMap.value.get(c.from)
  if (!a) return ''
  const ra = nodeRadius(a)
  const dx = c.to.x - a.x
  const dy = c.to.y - a.y
  const d = Math.hypot(dx, dy) || 1
  const sx = a.x + (dx / d) * ra
  const sy = a.y + (dy / d) * ra
  const bow = Math.min(40, d * 0.12)
  const mx = (sx + c.to.x) / 2 - (dy / d) * bow
  const my = (sy + c.to.y) / 2 + (dx / d) * bow
  return `M${sx},${sy} Q${mx},${my} ${c.to.x},${c.to.y}`
})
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
          stroke="#3a3c55"
          stroke-width="1.5"
          pointer-events="none"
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
          @dblclick.stop="onNodeDblclick($event, n)"
        >
          <circle
            v-if="state.connectTarget === n.id"
            :r="nodeRadius(n) + 6"
            fill="none"
            stroke="#8b7cff"
            stroke-width="2"
            opacity="0.7"
          />
          <circle
            :r="nodeRadius(n)"
            :fill="isSelected(n.id) ? '#2b2748' : '#1c1c2b'"
            :stroke="isSelected(n.id) ? '#8b7cff' : '#3a3c52'"
            :stroke-width="isSelected(n.id) ? 2.5 : 1.5"
          />
          <text
            v-if="n.label"
            :y="nodeRadius(n) + 17"
            text-anchor="middle"
            fill="rgba(230,231,240,0.72)"
            style="font-size: 12px"
          >
            {{ n.label }}
          </text>
        </g>
      </g>
    </svg>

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
