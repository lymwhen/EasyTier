// Fork-only 命令体系模块（结构调整 A3b 自 pages/home.vue 原样外置，未改逻辑）。
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { locale, tt } from '~/composables/c_common_i18n'
import { askConfirm } from '~/composables/c_global_sheets'
import { showSnack } from '~/composables/c_global_snack'
import { type AppCommand, type CommandMode, type RawTomlCommand, setDeviceCommandsInToml } from '~/composables/c_pc_commands_api'
import { loadWolConfig, sortedWol, type SortedWolDevice, wolToml } from '~/composables/c_pc_devices'

export const commandManager = reactive({
  visible: false,
  deviceId: '',
  name: '',
  command: '',
  mode: 'INSTANT' as CommandMode,
  session: false,
  editingIndex: -1,
  error: '',
})

// One sentence per execution mode, shown under the segmented control.
export const MODE_HINTS_CN: Record<CommandMode, string> = {
  INSTANT: '立即执行并等待结束，回传完整日志；超过 15 秒会被强制结束。',
  LONG_RUNNING: '以后台服务方式脱离代理启动，代理退出后仍在运行，可在「后台任务」里停止。',
  INTERACTIVE: '把程序投递到 rdp_user 用户的桌面会话（应用类命令必须配置 rdp_user，执行确认里会显示目标用户）；命令填可执行文件完整路径，路径含空格时只给路径加英文双引号，参数写在引号外面。',
}
export const MODE_HINTS_EN: Record<CommandMode, string> = {
  INSTANT: 'Runs now, waits for the exit and returns the full log; the agent kills the tree after 15 seconds.',
  LONG_RUNNING: 'Started detached from the agent so it keeps running in the background; stop it from Background tasks.',
  INTERACTIVE: 'Delivers the app into the rdp_user desktop session (rdp_user is required for App commands and shown in the run confirmation); the command is the full exe path - quote only the executable when it contains spaces and keep the arguments outside the quotes.',
}
export const modeHintText = computed(() => (locale.value === 'cn' ? MODE_HINTS_CN[commandManager.mode] : MODE_HINTS_EN[commandManager.mode]))

export const cmdInputEl = ref<HTMLTextAreaElement | null>(null)

// The add/edit form is the only place a command must be shown in full, so the
// textarea grows with its content instead of hiding the tail behind an inner scroll.
export function fitCmdInput() {
  const el = cmdInputEl.value
  if (!el)
    return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`
}

watch(() => commandManager.command, () => { void nextTick(fitCmdInput) })
watch(() => commandManager.visible, (v) => {
  if (v)
    void nextTick(fitCmdInput)
})
export const managerDevice = computed(() =>
  sortedWol.value.find(item => item.deviceId === commandManager.deviceId) || null,
)
export const managerCommands = computed<AppCommand[]>(() => managerDevice.value?.commands ?? [])

// The manager list pages exactly like the command panel (5 rows a page).
// Drag-reorder stays page-local and is turned back into a global index on commit.
export const mgrPage = reactive<Record<string, number>>({})

export function mgrPages(): AppCommand[][] {
  const list = managerCommands.value
  const out: AppCommand[][] = []
  for (let i = 0; i < list.length; i += CMD_PAGE_SIZE)
    out.push(list.slice(i, i + CMD_PAGE_SIZE))
  return out.length ? out : [[]]
}

export function mgrPageIndex(): number {
  const n = mgrPages().length
  const raw = mgrPage[commandManager.deviceId] ?? 0
  return Math.min(Math.max(raw, 0), n - 1)
}

export const mgrPageItems = computed(() => {
  const p = mgrPageIndex()
  return (mgrPages()[p] ?? []).map((cmd, i) => ({ cmd, idx: p * CMD_PAGE_SIZE + i }))
})

export function stepMgrPage(dir: number) {
  const n = mgrPages().length
  if (n < 2)
    return
  mgrPage[commandManager.deviceId] = (((mgrPageIndex() + dir) % n) + n) % n
}

export function toRawCommandList(list: AppCommand[]): RawTomlCommand[] {
  return list.map(item => ({ name: item.name, command: item.command, mode: item.mode, session: item.session }))
}

export function commitManagerCommands(list: RawTomlCommand[]) {
  const device = managerDevice.value
  if (!device?.mac) {
    commandManager.error = locale.value === 'cn' ? '设备缺少 mac 字段，无法保存命令' : 'Device has no mac field; cannot persist commands'
    return
  }
  const next = setDeviceCommandsInToml(wolToml.value, device.mac, list)
  wolToml.value = next
  localStorage.setItem('wolDevicesToml', next)
  loadWolConfig()
}

export function managerFormValid() {
  return !!commandManager.name.trim() && !!commandManager.command.trim()
}

export const managerDirty = computed(() =>
  commandManager.name !== '' || commandManager.command !== '' || commandManager.mode !== 'INSTANT' || commandManager.session !== false,
)

export function resetManagerForm() {
  commandManager.editingIndex = -1
  commandManager.name = ''
  commandManager.command = ''
  commandManager.mode = 'INSTANT'
  commandManager.session = false
  commandManager.error = ''
}

export const CMD_PAGE_SIZE = 5
export const cmdPage = reactive<Record<string, number>>({})

export function cmdPagesOf(w: SortedWolDevice): AppCommand[][] {
  const list = w.commands || []
  const out: AppCommand[][] = []
  for (let i = 0; i < list.length; i += CMD_PAGE_SIZE)
    out.push(list.slice(i, i + CMD_PAGE_SIZE))
  return out
}

export function cmdPageIndex(w: SortedWolDevice): number {
  const pages = cmdPagesOf(w)
  if (!pages.length)
    return 0
  let page = cmdPage[w.deviceId] ?? 0
  if (page >= pages.length) {
    page = 0
    cmdPage[w.deviceId] = 0
  }
  return page
}

export function curCommands(w: SortedWolDevice): AppCommand[] {
  const pages = cmdPagesOf(w)
  if (!pages.length)
    return []
  return pages[cmdPageIndex(w)]
}

export function stepCmdPage(w: SortedWolDevice, dir: number) {
  const n = cmdPagesOf(w).length
  if (n < 2)
    return
  cmdPage[w.deviceId] = (((cmdPageIndex(w) + dir) % n) + n) % n
}

// Drag-to-reorder for the manager list (pointer events: mouse + touch).
// While dragging, the row follows the finger semi-transparently, a same-size
// dashed Material-style placeholder stays at its original slot, and an
// accent drop line lights up at the target (clamped so it remains visible
// above the first row). Dwelling on either side of the pager bar for
// MGR_PAGER_DWELL_MS page-turns under the finger (repeating while held), so
// a command can be dropped onto another page.
export const MGR_PAGER_DWELL_MS = 1000
export const mgrDrag = reactive({
  active: false,
  index: -1,
  page: -1,
  overIndex: -1,
  moved: false,
  dy: 0,
  dropTop: null as number | null,
  hotPager: '' as '' | 'prev' | 'next',
  phTop: 0,
  phHeight: 0,
})
export let mgrDragStartY = 0
export let mgrDragLastY = 0
export let mgrDragTimer: ReturnType<typeof setTimeout> | null = null
export let suppressMgrClick = false

export function clearMgrDragTimer() {
  if (mgrDragTimer !== null) {
    clearTimeout(mgrDragTimer)
    mgrDragTimer = null
  }
}

// The row follows the finger only while it is on the page it started from.
export function mgrLifted(i: number) {
  return mgrDrag.active && mgrDrag.index === i && mgrDrag.page === mgrPageIndex()
}

// Original-slot ghost box, same size as the source row, kept in place while
// the row itself travels with the finger.
export function mgrPlaceholder() {
  return mgrDrag.active && mgrDrag.moved && mgrDrag.page === mgrPageIndex()
}

// Which pager direction the pointer dwells on. The arrows themselves are
// small, so the hit area is the whole pager band: the left arrow and
// everything left of the centre count as prev, the right arrow and
// everything right of it as next; the lit button follows the side.
export function mgrPagerHotAt(x: number, y: number): '' | 'prev' | 'next' {
  if (mgrPages().length < 2)
    return ''
  const wrap = document.querySelector<HTMLElement>('.pc-mgr-pager')
  if (!wrap)
    return ''
  const r = wrap.getBoundingClientRect()
  if (y < r.top - 4 || y > r.bottom + 6)
    return ''
  const prev = wrap.querySelector<HTMLElement>('[data-mgr-dir="-1"]')
  const next = wrap.querySelector<HTMLElement>('[data-mgr-dir="1"]')
  if (!prev || !next)
    return ''
  const mid = (prev.getBoundingClientRect().right + next.getBoundingClientRect().left) / 2
  return x < mid ? 'prev' : 'next'
}

// Place the drop line at slot counted among the visible rows excluding the source.
export function setMgrDropTarget(items: HTMLElement[], slot: number, listRect: DOMRect) {
  const samePage = mgrPageIndex() === mgrDrag.page
  const rows = items.filter((_, i) => !(samePage && i === mgrDrag.index))
  const clamped = Math.min(Math.max(slot, 0), rows.length)
  mgrDrag.overIndex = clamped
  if (!rows.length) {
    mgrDrag.dropTop = 0
    return
  }
  if (clamped < rows.length) {
    const r = rows[clamped]!.getBoundingClientRect()
    // Keep the line fully visible above the first row (negative tops would be
    // clipped by the sheet body's scroll viewport).
    mgrDrag.dropTop = Math.max(r.top - listRect.top - 2, 2)
  }
  else {
    const r = rows[rows.length - 1]!.getBoundingClientRect()
    mgrDrag.dropTop = r.bottom - listRect.top + 2
  }
}

export function computeMgrDropFromY(clientY: number) {
  const listEl = document.querySelector('.pc-manager-list')
  if (!listEl)
    return
  const items = Array.from(listEl.querySelectorAll('.pc-manager-item')) as HTMLElement[]
  const samePage = mgrPageIndex() === mgrDrag.page
  let before = 0
  items.forEach((el, i) => {
    if (samePage && i === mgrDrag.index)
      return
    const r = el.getBoundingClientRect()
    if (clientY > r.top + r.height / 2)
      before++
  })
  setMgrDropTarget(items, before, listEl.getBoundingClientRect())
}

// Page-turn under a dwelling finger, then re-anchor the indicator on the
// new page and keep turning while the pointer stays on the same arrow.
export function mgrDragTurn(dir: number) {
  if (!mgrDrag.active)
    return
  stepMgrPage(dir)
  mgrDrag.moved = true
  nextTick(() => {
    if (mgrDrag.active)
      computeMgrDropFromY(mgrDragLastY)
  })
  clearMgrDragTimer()
  if ((dir < 0 && mgrDrag.hotPager === 'prev') || (dir > 0 && mgrDrag.hotPager === 'next'))
    mgrDragTimer = setTimeout(() => mgrDragTurn(dir), MGR_PAGER_DWELL_MS)
}

export function startMgrDrag(index: number, event: PointerEvent) {
  const target = event.currentTarget as HTMLElement | null
  const listEl = target?.closest('.pc-manager-list')
  if (!listEl)
    return
  const items = Array.from(listEl.querySelectorAll('.pc-manager-item')) as HTMLElement[]
  if (!items[index])
    return
  mgrDrag.active = true
  mgrDrag.index = index
  mgrDrag.page = mgrPageIndex()
  mgrDrag.overIndex = index
  mgrDrag.moved = false
  mgrDrag.dy = 0
  mgrDrag.dropTop = null
  mgrDrag.hotPager = ''
  mgrDragStartY = event.clientY
  mgrDragLastY = event.clientY
  const listRect = listEl.getBoundingClientRect()
  const rowRect = items[index]!.getBoundingClientRect()
  mgrDrag.phTop = rowRect.top - listRect.top
  mgrDrag.phHeight = rowRect.height
  window.addEventListener('pointermove', onMgrDragMove)
  window.addEventListener('pointerup', endMgrDrag)
  window.addEventListener('pointercancel', endMgrDrag)
}

export function onMgrDragMove(event: PointerEvent) {
  if (!mgrDrag.active)
    return
  const dy = event.clientY - mgrDragStartY
  if (Math.abs(dy) > 3)
    mgrDrag.moved = true
  mgrDrag.dy = dy
  mgrDragLastY = event.clientY
  const hot = mgrPagerHotAt(event.clientX, event.clientY)
  if (hot !== mgrDrag.hotPager) {
    mgrDrag.hotPager = hot
    clearMgrDragTimer()
    if (hot) {
      // While dwelling on an arrow the in-page drop line is meaningless.
      mgrDrag.overIndex = -1
      mgrDrag.dropTop = null
      mgrDragTimer = setTimeout(() => mgrDragTurn(hot === 'prev' ? -1 : 1), MGR_PAGER_DWELL_MS)
    }
    else if (mgrDrag.moved) {
      // Left the arrow before the dwell elapsed: resume line tracking.
      computeMgrDropFromY(event.clientY)
    }
  }
  if (hot)
    return
  computeMgrDropFromY(event.clientY)
}

export function endMgrDrag() {
  clearMgrDragTimer()
  window.removeEventListener('pointermove', onMgrDragMove)
  window.removeEventListener('pointerup', endMgrDrag)
  window.removeEventListener('pointercancel', endMgrDrag)
  if (!mgrDrag.active)
    return
  const fromLocal = mgrDrag.index
  const toLocal = mgrDrag.overIndex
  const fromPage = mgrDrag.page
  const toPage = mgrPageIndex()
  const samePage = toPage === fromPage
  const moved = mgrDrag.moved && toLocal !== -1 && !(samePage && toLocal === fromLocal)
  mgrDrag.active = false
  mgrDrag.index = -1
  mgrDrag.page = -1
  mgrDrag.overIndex = -1
  mgrDrag.dy = 0
  mgrDrag.dropTop = null
  mgrDrag.hotPager = ''
  mgrDrag.phHeight = 0
  if (!moved)
    return
  suppressMgrClick = true
  setTimeout(() => {
    suppressMgrClick = false
  }, 350)
  const device = managerDevice.value
  if (!device?.mac)
    return
  const list = toRawCommandList([...(device.commands ?? [])])
  const fromGlobal = fromPage * CMD_PAGE_SIZE + fromLocal
  let insertGlobal = toPage * CMD_PAGE_SIZE + toLocal
  // Removing the source shifts every later slot down by one; slots on a
  // previous page are unaffected.
  if (!samePage && toPage > fromPage)
    insertGlobal -= 1
  const [item] = list.splice(fromGlobal, 1)
  if (!item)
    return
  list.splice(Math.min(insertGlobal, list.length), 0, item)
  commitManagerCommands(list)
  showSnack(locale.value === 'cn' ? '已调整命令顺序' : 'Command order updated')
}

export function openCommandManager(w: SortedWolDevice) {
  commandManager.deviceId = w.deviceId
  resetManagerForm()
  commandManager.visible = true
}

export function startEditCommand(command: AppCommand, index: number) {
  if (suppressMgrClick)
    return
  commandManager.editingIndex = index
  commandManager.name = command.name
  commandManager.command = command.command
  commandManager.mode = command.mode
  commandManager.session = command.session === true
  commandManager.error = ''
}

export function submitManagerCommand() {
  if (!managerFormValid())
    return
  const entry: RawTomlCommand = {
    name: commandManager.name.trim(),
    command: commandManager.command.trim(),
    mode: commandManager.mode,
    session: commandManager.session,
  }
  const current = managerCommands.value
  const list = commandManager.editingIndex >= 0
    ? current.map((item, idx) => (idx === commandManager.editingIndex
        ? entry
        : { name: item.name, command: item.command, mode: item.mode, session: item.session }))
    : [...toRawCommandList(current), entry]
  commitManagerCommands(list)
  if (!commandManager.error) {
    showSnack(tt('saved'))
    resetManagerForm()
  }
}

export function deleteManagerCommand(index: number) {
  const target = managerCommands.value[index]
  if (!target)
    return
  // 抽屉式二次确认，复用全局 askConfirm 底部弹层
  askConfirm({
    iconKind: 'trash',
    danger: true,
    title: locale.value === 'cn' ? `删除命令「${target.name}」？` : `Delete "${target.name}"?`,
    subtitle: locale.value === 'cn'
      ? '仅从该设备的命令列表移除，不影响电脑上的任何程序。'
      : 'Removes the entry from the command list of this device; nothing on the PC is affected.',
    code: target.command,
    okText: tt('delete'),
    onOk: () => {
      const list = managerCommands.value
        .filter((_, idx) => idx !== index)
        .map(item => ({ name: item.name, command: item.command, mode: item.mode, session: item.session }))
      if (commandManager.editingIndex === index)
        resetManagerForm()
      else if (commandManager.editingIndex > index)
        commandManager.editingIndex -= 1
      commitManagerCommands(list)
    },
  })
}
