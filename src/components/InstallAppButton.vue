<template>
  <button v-if="showInstall" type="button" :class="buttonClass" @click="onInstall">
    <Download :size="15" /> 安装到桌面
  </button>
</template>

<script setup lang="ts">
import { showDialog, showSuccessToast } from 'vant'
import { Download } from 'lucide-vue-next'
import { usePwaInstall } from '../lib/pwaInstall'

withDefaults(defineProps<{ buttonClass?: string }>(), {
  buttonClass: 'flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white text-xs font-medium text-zinc-600 transition hover:bg-zinc-50',
})

const { showInstall, install } = usePwaInstall()

async function onInstall(): Promise<void> {
  const result = await install()
  if (result === 'installed') {
    showSuccessToast('已添加到桌面')
    return
  }
  if (result === 'ios') {
    void showDialog({
      title: '安装到主屏幕',
      message: 'iOS 请使用 Safari 打开本站，点击底部“分享”按钮，再选择“添加到主屏幕”。',
      confirmButtonText: '知道了',
    })
    return
  }
  void showDialog({
    title: '安装应用',
    message: '可通过浏览器菜单选择“安装应用 / 添加到主屏幕”。若未出现该选项，请确认使用 HTTPS 访问，并使用 Chrome、Edge 或 Safari。',
    confirmButtonText: '知道了',
  })
}
</script>
