// Fork-only 命令体系模块（结构调整 A3b 自 pages/home.vue 原样外置，未改逻辑）。
import { reactive } from 'vue'
import { locale, tt } from '~/composables/c_common_i18n'
import { askConfirm } from '~/composables/c_global_sheets'
import { showSnack } from '~/composables/c_global_snack'
import { type AgentTask, listAgentTasks, stopAgentTask } from '~/composables/c_pc_commands_api'
import { cleanErr, type SortedWolDevice, wolDeviceKey, wolDevices } from '~/composables/c_pc_devices'
import { commandAgentRequest } from '~/composables/c_pc_exec_flow'

export const tasksSheet = reactive({
  visible: false,
  deviceId: '',
  deviceName: '',
  loading: false,
  error: '',
  tasks: [] as AgentTask[],
})
export let tasksTimer: ReturnType<typeof setInterval> | null = null
// ==================== Background tasks ledger ====================

export function formatTaskElapsed(secs: number) {
  const total = Math.max(0, Math.floor(secs))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h)
    return locale.value === 'cn' ? `${h} 小时 ${m} 分` : `${h}h ${m}m`
  if (m)
    return locale.value === 'cn' ? `${m} 分 ${s} 秒` : `${m}m ${s}s`
  return locale.value === 'cn' ? `${total} 秒` : `${total}s`
}

export async function refreshAgentTasks(silent = false) {
  if (!tasksSheet.deviceId)
    return
  let request: ReturnType<typeof commandAgentRequest>
  try {
    request = commandAgentRequest(tasksSheet.deviceId)
  }
  catch {
    tasksSheet.tasks = []
    return
  }
  try {
    if (!silent)
      tasksSheet.loading = true
    tasksSheet.tasks = await listAgentTasks(request)
    tasksSheet.error = ''
  }
  catch (e: any) {
    tasksSheet.error = e?.status === 401
      ? tt('commandAuthFailed')
      : (e?.status == null ? '' : cleanErr(e))
  }
  finally {
    tasksSheet.loading = false
  }
}

export function stopTasksTimer() {
  if (tasksTimer) {
    clearInterval(tasksTimer)
    tasksTimer = null
  }
}

// The agent ledger only knows the command line; the human-readable name lives in
// this device's command list, so match it back by the exact command string.
export function taskName(task: AgentTask): string {
  const dev = wolDevices.value.find(d => wolDeviceKey(d) === tasksSheet.deviceId)
  return dev?.commands?.find(c => c.command === task.command)?.name ?? ''
}

export function openTasksSheet(w: SortedWolDevice) {
  tasksSheet.deviceId = w.deviceId
  tasksSheet.deviceName = w.name
  tasksSheet.tasks = []
  tasksSheet.error = ''
  tasksSheet.visible = true
  void refreshAgentTasks()
  stopTasksTimer()
  tasksTimer = setInterval(() => {
    if (tasksSheet.visible)
      void refreshAgentTasks(true)
  }, 3000)
}

export function closeTasksSheet() {
  tasksSheet.visible = false
  stopTasksTimer()
}

export function confirmStopTask(task: AgentTask) {
  askConfirm({
    iconKind: task.mode === 'LONG_RUNNING' ? 'dns' : (task.mode === 'INTERACTIVE' ? 'session' : 'bolt'),
    title: locale.value === 'cn' ? '停止该后台任务？' : 'Stop this background task?',
    subtitle: locale.value === 'cn'
      ? `${tasksSheet.deviceName} · 进程树将被强制结束（PID ${task.pid}）`
      : `${tasksSheet.deviceName} · the whole process tree will be killed (PID ${task.pid})`,
    code: task.command,
    okText: locale.value === 'cn' ? '停止' : 'Stop',
    danger: true,
    onOk: () => { void stopTaskNow(task) },
  })
}

export async function stopTaskNow(task: AgentTask) {
  try {
    const res = await stopAgentTask(commandAgentRequest(tasksSheet.deviceId), task.taskId)
    if (res.status === 'FAILED')
      showSnack(res.error || (locale.value === 'cn' ? '停止失败' : 'Failed to stop task'), 'error', 4000)
    else
      showSnack(locale.value === 'cn' ? '已停止该任务' : 'Task stopped', 'success')
  }
  catch (e: any) {
    showSnack(e?.status === 401 ? tt('commandAuthFailed') : cleanErr(e), 'error', 4000)
  }
  void refreshAgentTasks(true)
}
