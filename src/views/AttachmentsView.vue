<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">附件库</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">管理 Halo 图片与文件，支持本地、S3 和 OSS 存储策略</p>
      </div>
      <Images :size="21" class="text-zinc-400" />
    </header>
    <div class="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col md:py-5">
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white md:rounded-xl md:border md:border-zinc-200/80 md:shadow-sm">
        <AttachmentLibrary />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { Images } from 'lucide-vue-next'
import AttachmentLibrary from '../components/AttachmentLibrary.vue'
</script>
