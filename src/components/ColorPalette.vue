<template>
  <div>
    <button
      type="button"
      class="mb-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 text-xs text-zinc-600 transition hover:bg-zinc-50"
      @mousedown.prevent
      @click="emit('select', '')"
    >
      <Ban :size="14" /> {{ mode === 'highlight' ? '移除高亮颜色' : '恢复为默认' }}
    </button>

    <div class="space-y-1">
      <div v-for="(row, rowIndex) in PALETTE" :key="rowIndex" class="grid grid-cols-10 gap-1">
        <button
          v-for="color in row"
          :key="color"
          type="button"
          class="h-6 rounded border transition hover:scale-110"
          :class="modelValue.toLowerCase() === color ? 'border-zinc-900 ring-1 ring-zinc-900' : 'border-black/5'"
          :style="{ backgroundColor: color }"
          :aria-label="`颜色 ${color}`"
          @mousedown.prevent
          @click="emit('select', color)"
        />
      </div>
    </div>

    <div class="mt-4 border-t border-zinc-100 pt-3">
      <p class="mb-2 text-xs font-medium text-zinc-500">更多颜色</p>
      <div class="flex items-center gap-2">
        <input v-model="custom" type="color" class="h-9 w-12 cursor-pointer rounded-lg border border-zinc-200 bg-white p-1" aria-label="自定义颜色" />
        <input
          v-model="customHex"
          class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-2 font-mono text-xs uppercase outline-none focus:border-zinc-400"
          placeholder="#2563EB"
          aria-label="颜色十六进制值"
          @keydown.enter.prevent="applyCustom"
        />
        <button type="button" class="h-9 shrink-0 rounded-lg bg-zinc-900 px-3 text-xs text-white" @mousedown.prevent @click="applyCustom">确定</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { Ban } from 'lucide-vue-next'

withDefaults(defineProps<{
  mode?: 'text' | 'highlight'
  modelValue?: string
}>(), { mode: 'text', modelValue: '' })

const emit = defineEmits<{ select: [color: string] }>()

const custom = ref('#2563eb')
const customHex = ref('#2563EB')

watch(custom, (value) => { customHex.value = value.toUpperCase() })

function applyCustom(): void {
  const value = customHex.value.trim()
  const normalized = value.startsWith('#') ? value : `#${value}`
  if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) return
  emit('select', normalized.toLowerCase())
}

const PALETTE: string[][] = [
  ['#0f172a', '#1e293b', '#334155', '#475569', '#64748b', '#94a3b8', '#cbd5e1', '#e2e8f0', '#f1f5f9', '#f8fafc'],
  ['#7f1d1d', '#991b1b', '#b91c1c', '#dc2626', '#ef4444', '#f87171', '#fca5a5', '#fecaca', '#fee2e2', '#fef2f2'],
  ['#7c2d12', '#9a3412', '#c2410c', '#ea580c', '#f97316', '#fb923c', '#fdba74', '#fed7aa', '#ffedd5', '#fff7ed'],
  ['#78350f', '#92400e', '#b45309', '#d97706', '#f59e0b', '#fbbf24', '#fcd34d', '#fde68a', '#fef3c7', '#fffbeb'],
  ['#14532d', '#166534', '#15803d', '#16a34a', '#22c55e', '#4ade80', '#86efac', '#bbf7d0', '#dcfce7', '#f0fdf4'],
  ['#134e4a', '#115e59', '#0f766e', '#0d9488', '#14b8a6', '#2dd4bf', '#5eead4', '#99f6e4', '#ccfbf1', '#f0fdfa'],
  ['#0c4a6e', '#075985', '#0369a1', '#0284c7', '#0ea5e9', '#38bdf8', '#7dd3fc', '#bae6fd', '#e0f2fe', '#f0f9ff'],
  ['#1e3a8a', '#1e40af', '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#dbeafe', '#eff6ff'],
  ['#4c1d95', '#5b21b6', '#6d28d9', '#7c3aed', '#8b5cf6', '#a78bfa', '#c4b5fd', '#ddd6fe', '#ede9fe', '#f5f3ff'],
  ['#831843', '#9d174d', '#be185d', '#db2777', '#ec4899', '#f472b6', '#f9a8d4', '#fbcfe8', '#fce7f3', '#fdf2f8'],
]
</script>
