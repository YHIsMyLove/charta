<script setup lang="ts">
import { ref } from 'vue'
import { applyMermaid, exportMermaid } from '../store'

const emit = defineEmits<{ close: []; notify: [msg: string] }>()

const text = ref('')
const error = ref('')

function apply(): void {
  const n = applyMermaid(text.value)
  if (!n) {
    error.value = '没有解析到节点，示例：A --> B'
    return
  }
  error.value = ''
  emit('notify', `已合并 ${n} 个节点`)
}

function exportText(): void {
  text.value = exportMermaid()
  error.value = text.value ? '' : '当前图谱为空'
  emit('notify', '已生成文本')
}

async function copy(): Promise<void> {
  if (!text.value) exportText()
  if (!text.value) return
  try {
    await navigator.clipboard.writeText(text.value)
    emit('notify', '已复制到剪贴板')
  } catch {
    error.value = '复制失败，请手动选择复制'
  }
}
</script>

<template>
  <aside
    class="absolute right-3 top-16 z-20 flex w-80 flex-col gap-2 rounded-2xl border border-white/10 bg-[#16161f]/95 p-3 shadow-2xl backdrop-blur"
  >
    <div class="flex items-center justify-between">
      <span class="text-xs font-medium tracking-wide text-white/60">Mermaid 双向</span>
      <button class="rounded px-2 text-white/40 hover:text-white" @click="emit('close')">✕</button>
    </div>

    <textarea
      v-model="text"
      rows="8"
      spellcheck="false"
      class="w-full resize-y rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-xs leading-5 text-white/80 outline-none focus:border-[#7c6cff]/60"
      placeholder="A --> B&#10;B --> C&#10;A[一个标签] --> B"
    />

    <p v-if="error" class="text-xs text-amber-400/90">{{ error }}</p>

    <div class="flex gap-2">
      <button class="panel-btn flex-1" @click="apply">生成图谱</button>
      <button class="panel-btn" @click="exportText">导出</button>
      <button class="panel-btn" @click="copy">复制</button>
    </div>
  </aside>
</template>
