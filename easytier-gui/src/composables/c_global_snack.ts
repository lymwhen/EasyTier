// Fork-only 模块（结构调整 A3a 自 pages/home.vue 原样外置；除标注外未改逻辑）。
import { ref } from 'vue'

export type SnackType = 'info' | 'progress' | 'success' | 'error'
export const snackMsg = ref('')
export const snackShow = ref(false)
export const snackType = ref<SnackType>('info')
export let snackTimer: ReturnType<typeof setTimeout> | null = null
export function showSnack(msg: string, type: SnackType = 'info', duration = 2500) {
  snackMsg.value = msg
  snackType.value = type
  snackShow.value = true
  if (snackTimer)
    clearTimeout(snackTimer)
  snackTimer = setTimeout(() => { snackShow.value = false }, duration)
}
