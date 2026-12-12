<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { centerOn, fitCamera, viewportWorldRect, worldBounds } from '../lib/minimap'
import { toScreen, toWorld } from '../lib/viewport'
import { state } from '../store'

const WIDTH = 176
const HEIGHT = 120
const PADDING = 8
const SIZE = { width: WIDTH, height: HEIGHT }

const root = ref<HTMLDivElement | null>(null)
const screen = ref({ width: window.innerWidth, height: window.innerHeight })

function onResize(): void {
  screen.value = { width: window.innerWidth, height: window.innerHeight }
}
onMounted(() => window.addEventListener('resize', onResize))
onBeforeUnmount(() => window.removeEventListener('resize', onResize))

const viewWorld = computed(() => viewportWorldRect(state.camera, screen.value))

/** 小地图坐标相机：全图装进小地图，视口框随之平移（缩小到只看全图时也稳定） */
const cam = computed(() => {
  const graph = worldBounds(state.graph.nodes)
  return fitCamera(graph ?? viewWorld.value, SIZE, PADDING)
})

const dots = computed(() => state.graph.nodes.map((n) => toScreen(n, cam.value)))

const lines = computed(() => {
  const byId = new Map(state.graph.nodes.map((n) => [n.id, n] as const))
  return state.graph.edges.flatMap((e) => {
    const a = byId.get(e.source)
    const b = byId.get(e.target)
    return a && b ? [{ id: e.id, a: toScreen(a, cam.value), b: toScreen(b, cam.value) }] : []
  })
})

const viewBox = computed(() => {
  const v = viewWorld.value
  const at = toScreen({ x: v.x, y: v.y }, cam.value)
  return { x: at.x, y: at.y, width: v.width * cam.value.k, height: v.height * cam.value.k }
})

/** 点击小地图：把该处世界坐标移到主画布中心，缩放不变 */
function jump(e: PointerEvent): void {
  const rect = root.value?.querySelector('svg')?.getBoundingClientRect()
  if (!rect) return
  const world = toWorld({ x: e.clientX - rect.left, y: e.clientY - rect.top }, cam.value)
  state.camera = centerOn(world, screen.value, state.camera)
}
</script>

<template>
  <div
    ref="root"
    class="absolute right-4 bottom-4 z-20 cursor-crosshair overflow-hidden rounded-lg border border-white/10 bg-[#16161f]/85 shadow-lg backdrop-blur select-none"
    title="点击定位视口"
    data-minimap
    @pointerdown.stop.prevent="jump"
    @wheel.stop.prevent
    @dblclick.stop
    @contextmenu.prevent
  >
    <svg :width="WIDTH" :height="HEIGHT" class="block">
      <line
        v-for="l in lines"
        :key="l.id"
        :x1="l.a.x"
        :y1="l.a.y"
        :x2="l.b.x"
        :y2="l.b.y"
        stroke="#3a3c55"
        stroke-width="1"
      />
      <rect
        :x="viewBox.x"
        :y="viewBox.y"
        :width="viewBox.width"
        :height="viewBox.height"
        fill="rgba(139,124,255,0.10)"
        stroke="#8b7cff"
        stroke-width="1"
        data-minimap-viewport
      />
      <circle
        v-for="(d, i) in dots"
        :key="i"
        :cx="d.x"
        :cy="d.y"
        r="1.6"
        fill="rgba(230,231,240,0.55)"
      />
    </svg>
  </div>
</template>
