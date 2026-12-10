import { computed, ref } from 'vue'

/** 正在进行中的上传任务数：切换页面或关闭标签页时据此提示，避免上传被中断。 */
export const activeUploadCount = ref(0)

export const isUploading = computed(() => activeUploadCount.value > 0)

/** 上传开始时调用，与 endUpload 成对出现（放在 finally 里）。 */
export function beginUpload(): void {
  activeUploadCount.value += 1
}

/** 上传结束（成功或失败）时调用。 */
export function endUpload(): void {
  activeUploadCount.value = Math.max(0, activeUploadCount.value - 1)
}
