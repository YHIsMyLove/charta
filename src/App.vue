<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import GraphCanvas from './components/GraphCanvas.vue'
import MermaidPanel from './components/MermaidPanel.vue'
import {
  copySelection,
  createChainChild,
  deleteSelection,
  downloadJSON,
  importJSON,
  loadStored,
  paste,
  redo,
  renameSelected,
  resetGraph,
  selectAll,
  state,
  undo,
} from './store'

const fileInput = ref<HTMLInputElement | null>(null)
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined

function flash(msg: string): void {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 1800)
}

function newGraph(): void {
  if (state.graph.nodes.length && !confirm('清空当前图谱？此操作不可撤销。')) return
  resetGraph()
}

function save(): void {
  downloadJSON()
  flash('已导出 JSON')
}

function open(): void {
  fileInput.value?.click()
}

async function onFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  flash(importJSON(await file.text()) ? '已导入图谱' : '文件格式不正确')
  input.value = ''
}

function onKeydown(e: KeyboardEvent): void {
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()

  if (mod && key === 'z' && !e.shiftKey) {
    e.preventDefault()
    undo()
  } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
    e.preventDefault()
    redo()
  } else if (mod && key === 'c') {
    copySelection()
  } else if (mod && key === 'v') {
    e.preventDefault()
    paste()
  } else if (mod && key === 'a') {
    e.preventDefault()
    selectAll()
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    deleteSelection()
  } else if (e.key === 'F2') {
    e.preventDefault()
    renameSelected()
  } else if (e.key === 'Tab') {
    e.preventDefault()
    createChainChild()
  }
}

onMounted(() => {
  state.camera = { x: window.innerWidth / 2, y: window.innerHeight / 2, k: 1 }
  loadStored()
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(toastTimer)
})
</script>

<template>
  <div class="relative h-screen w-screen overflow-hidden">
    <GraphCanvas />

    <header
      class="absolute left-3 top-3 z-20 flex items-center gap-1 rounded-full border border-white/10 bg-[#16161f]/90 px-1.5 py-1 shadow-lg backdrop-blur"
    >
      <button class="toolbar-btn" @click="newGraph">新建</button>
      <button class="toolbar-btn" @click="save">保存</button>
      <button class="toolbar-btn" @click="open">打开</button>
      <span class="mx-1 h-4 w-px bg-white/10" />
      <button
        class="toolbar-btn"
        :class="state.panel ? 'text-[#9d8cff]' : ''"
        @click="state.panel = !state.panel"
      >
        Mermaid
      </button>
    </header>

    <input
      ref="fileInput"
      type="file"
      accept=".json,application/json"
      class="hidden"
      @change="onFile"
    />

    <MermaidPanel v-if="state.panel" @close="state.panel = false" @notify="flash" />

    <Transition name="fade">
      <div
        v-if="toast"
        class="absolute bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-full border border-white/10 bg-[#1c1c28] px-4 py-1.5 text-xs text-white/80"
      >
        {{ toast }}
      </div>
    </Transition>
  </div>
</template>
