<script setup lang="ts">
import { computed, ref } from 'vue'
import { serializeGraph } from '../lib/io'
import { downloadJSON, state } from '../store'

const emit = defineEmits<{ close: []; notify: [msg: string] }>()

// 依赖 state.graph 的深层属性，节点移动 / 连线 / 改名都会立即重算
const json = computed(() => serializeGraph(state.graph))
const error = ref('')

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(json.value)
    error.value = ''
    emit('notify', '已复制 JSON')
  } catch {
    error.value = '复制失败，请手动选择复制'
  }
}

function exportFile(): void {
  downloadJSON()
  emit('notify', '已导出 JSON 文件')
}
</script>

<template>
  <aside
    class="absolute right-3 top-16 z-20 flex w-[26rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-2xl border border-white/10 bg-[#16161f]/95 p-3 shadow-2xl backdrop-blur"
  >
    <div class="flex items-center justify-between">
      <span class="text-xs font-medium tracking-wide text-white/60">
        Chat · {{ state.graph.nodes.length }} 节点 / {{ state.graph.edges.length }} 连线
      </span>
      <button class="rounded px-2 text-white/40 hover:text-white" @click="emit('close')">✕</button>
    </div>

    <pre
      class="max-h-[60vh] overflow-auto rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs leading-5 text-white/80"
    >{{ json }}</pre>

    <p v-if="error" class="text-xs text-amber-400/90">{{ error }}</p>

    <div class="flex gap-2">
      <button class="panel-btn flex-1" @click="copy">复制 JSON</button>
      <button class="panel-btn flex-1" @click="exportFile">导出文件</button>
    </div>
  </aside>
</template>
