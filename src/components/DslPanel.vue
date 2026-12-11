<script setup lang="ts">
import { ref, watch } from 'vue'
import { serializeDSL } from '../lib/dsl'
import type { DslError } from '../lib/dsl'
import { downloadDSL, importDSL, state } from '../store'

const emit = defineEmits<{ close: []; notify: [msg: string] }>()

const draft = ref(serializeDSL(state.graph))
const errors = ref<DslError[]>([])
const editing = ref(false)

// 图中的结构变化会同步回面板；正在编辑时不覆盖用户输入
watch(
  () => state.graph,
  () => {
    if (editing.value) return
    draft.value = serializeDSL(state.graph)
    errors.value = []
  },
)

function apply(): void {
  errors.value = importDSL(draft.value)
  if (!errors.value.length) emit('notify', '已应用 DSL')
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(draft.value)
    errors.value = []
    emit('notify', '已复制 DSL')
  } catch {
    emit('notify', '复制失败，请手动选择复制')
  }
}

function exportFile(): void {
  downloadDSL()
  emit('notify', '已导出 .charta 文件')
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

    <textarea
      v-model="draft"
      class="h-[52vh] resize-none rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs leading-5 text-white/80 outline-none"
      spellcheck="false"
      autocomplete="off"
      @focus="editing = true"
      @blur="editing = false"
    />

    <ul v-if="errors.length" class="max-h-24 overflow-auto text-xs text-amber-400/90">
      <li v-for="(err, i) in errors" :key="i">第 {{ err.line }} 行：{{ err.message }}</li>
    </ul>

    <div class="flex gap-2">
      <button class="panel-btn flex-1" @click="apply">应用</button>
      <button class="panel-btn flex-1" @click="copy">复制 DSL</button>
      <button class="panel-btn flex-1" @click="exportFile">导出文件</button>
    </div>
  </aside>
</template>
