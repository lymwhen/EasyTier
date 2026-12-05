// Fork-only 抽屉基建：通用确认卡状态 + v-sheet-drag 手势层（结构调整 A2 自 pages/home.vue 原样外置）。
// 注意：针对 PrimeVue/Dialog 内部元素的全局规则仍在 home.vue 非 scoped style 块（见 CLAUDE.md 关键坑）。
import { reactive } from 'vue'
import { showAboutDlg, showHelpDlg } from './c_common_help_doc'
import { showImportConfirm, showImportDlg } from './c_global_config_io'
import { showDeleteConfirm, showNetEditor } from './c_net_tab'
import { commandManager } from './c_pc_command_manager'
import { showWolEditor } from './c_pc_devices'
import { closeExecFlow, execFlow } from './c_pc_exec_flow'
import { closeTasksSheet, tasksSheet } from './c_pc_tasks'
import { showLuciEditor } from './c_router_tab'

export const actionConfirm = reactive({
  visible: false,
  iconKind: 'bolt' as 'bolt' | 'dns' | 'power' | 'session' | 'trash',
  title: '',
  subtitle: '',
  code: '',
  okText: '',
  danger: false,
  onOk: null as null | (() => void),
})

export function askConfirm(opts: {
  iconKind: 'bolt' | 'dns' | 'power' | 'session' | 'trash'
  title: string
  subtitle?: string
  code?: string
  okText: string
  danger?: boolean
  onOk: () => void
}) {
  actionConfirm.iconKind = opts.iconKind
  actionConfirm.title = opts.title
  actionConfirm.subtitle = opts.subtitle ?? ''
  actionConfirm.code = opts.code ?? ''
  actionConfirm.okText = opts.okText
  actionConfirm.danger = opts.danger ?? false
  actionConfirm.onOk = opts.onOk
  actionConfirm.visible = true
}

export function closeActionConfirm() {
  actionConfirm.visible = false
  actionConfirm.onOk = null
}

export function acceptActionConfirm() {
  const onOk = actionConfirm.onOk
  closeActionConfirm()
  onOk?.()
}

export function growSheetTextarea(el: any) {
  if (!(el instanceof HTMLTextAreaElement))
    return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}

const SHEET_DISMISS_MS = 220
const SHEET_SNAP_MS = 300

const SHEET_DRAG_INTERACTIVE = 'button, a, input, textarea, select, summary, label, pre, [role="button"], [role="tab"], [role="switch"], [contenteditable="true"], [data-no-drag]'
const SHEET_DRAG_CLAIM_PX = 8
/* 起点落在滚动容器里时多让一点行程，避免“刚想滚列表就掉抽屉” */
const SHEET_DRAG_HOST_PX = 14
const SHEET_DRAG_SLOP_PX = 10

// 命中链上最近的“自己会滚”的容器（含抽屉根本身，例如二次确认卡片 overflow:auto）
export function sheetScrollHost(from: Element | null, root: HTMLElement): HTMLElement | null {
  let n = from as HTMLElement | null
  while (n) {
    if (n.scrollHeight > n.clientHeight + 1) {
      const oy = getComputedStyle(n).overflowY
      if (oy === 'auto' || oy === 'scroll')
        return n
    }
    if (n === root)
      return null
    n = n.parentElement
  }
  return null
}

/*
 * 抽屉下拉关闭：手柄仍是“保证可抓”的区域，其余面板区域（标题、正文、卡片
 * 间距、背景）统一委托给面板根节点。命中按钮/输入框/标签等自带交互的元素时
 * 完全不介入；命中滚动容器时，只有它停在顶部才接管，列表真滚起来立刻交还。
 */
export const vSheetDrag = {
  mounted(el: HTMLElement, binding: { value?: { close?: () => void, canClose?: () => boolean } }) {
    const sheet = el.closest('.md-sheet, .cmd-confirm-card') as HTMLElement | null
    if (!sheet)
      return
    const handler = binding.value
    const seen = new WeakSet<PointerEvent>()
    const isClosable = () => !!handler?.close && (handler.canClose ? handler.canClose() : true)
    let pid = -1
    let startY = 0
    let startX = 0
    let dy = 0
    let pending = false
    let claimed = false
    let fromHandle = false
    let host: HTMLElement | null = null
    let lastY = 0
    let lastT = 0
    let velocity = 0
    let scrim: HTMLElement | null = null
    let scrimBase = 1

    const drop = () => {
      pending = false
      claimed = false
      host = null
      pid = -1
      sheet.classList.remove('sheet-dragging')
    }

    const onDown = (e: PointerEvent, handleZone: boolean) => {
      if (seen.has(e) || (e.pointerType === 'mouse' && e.button !== 0))
        return
      seen.add(e)
      const t = e.target as Element | null
      if (!handleZone && t?.closest(SHEET_DRAG_INTERACTIVE))
        return
      const h = sheetScrollHost(t, sheet)
      if (h && h.scrollTop > 0)
        return
      fromHandle = handleZone
      host = h
      pending = true
      claimed = false
      pid = e.pointerId
      startY = e.clientY
      startX = e.clientX
      dy = 0
      lastY = e.clientY
      lastT = e.timeStamp
      velocity = 0
      scrim = sheet.closest('.md-sheet-scrim, .cmd-confirm-scrim') as HTMLElement | null
      scrimBase = Math.max(sheet.offsetHeight, 1)
      sheet.style.transition = 'none'
      sheet.style.willChange = 'transform'
      if (scrim)
        scrim.style.transition = 'none'
      if (handleZone)
        e.preventDefault()
    }

    const claim = () => {
      claimed = true
      sheet.classList.add('sheet-dragging')
      if (pid >= 0 && sheet.setPointerCapture)
        sheet.setPointerCapture(pid)
    }

    const finish = (closing: boolean) => {
      const h = sheet.offsetHeight
      const moved = dy
      drop()
      if (closing) {
        sheet.style.transition = `transform ${SHEET_DISMISS_MS}ms cubic-bezier(0.4, 0, 1, 1)`
        sheet.style.transform = `translateY(${h + 24}px)`
        if (scrim) {
          scrim.style.transition = `opacity ${SHEET_DISMISS_MS}ms ease`
          scrim.style.opacity = '0'
        }
        setTimeout(() => handler?.close?.(), SHEET_DISMISS_MS)
      }
      else if (moved) {
        sheet.style.transition = `transform ${SHEET_SNAP_MS}ms cubic-bezier(0.05, 0.7, 0.1, 1)`
        sheet.style.transform = ''
        if (scrim) {
          scrim.style.transition = `opacity ${SHEET_SNAP_MS}ms ease`
          scrim.style.opacity = ''
        }
      }
      else {
        sheet.style.transition = ''
        if (scrim) {
          scrim.style.transition = ''
          scrim.style.opacity = ''
        }
      }
      setTimeout(() => {
        sheet.style.willChange = ''
        if (scrim)
          scrim.style.willChange = ''
        scrim = null
      }, SHEET_SNAP_MS)
    }

    const onMove = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pid)
        return
      const rawY = e.clientY - startY
      const rawX = e.clientX - startX
      if (!claimed) {
        if (fromHandle) {
          if (Math.abs(rawY) < 1)
            return
          claim()
        }
        else {
          if (rawY < -SHEET_DRAG_SLOP_PX || Math.abs(rawX) > Math.abs(rawY) + SHEET_DRAG_SLOP_PX) {
            drop()
            return
          }
          if (rawY < (host ? SHEET_DRAG_HOST_PX : SHEET_DRAG_CLAIM_PX))
            return
          // 浏览器接管滚动时不会继续发 move（而是 pointercancel）：能走到这里
          // 说明顶部列表没有真的滚起来，此时接管成抽屉位移
          claim()
        }
      }
      if (host && host.scrollTop > 0) {
        finish(false)
        return
      }
      const moved = Math.max(0, rawY)
      // 可关闭的抽屉完全跟手；不可关闭的（命令执行过程）给出橡皮筋阻力后弹回
      dy = isClosable() ? moved : Math.min(moved * 0.35, 44)
      const dt = Math.max(1, e.timeStamp - lastT)
      velocity = (e.clientY - lastY) / dt * 1000
      lastY = e.clientY
      lastT = e.timeStamp
      sheet.style.transform = `translateY(${dy}px)`
      if (scrim)
        scrim.style.opacity = `${Math.max(0.45, 1 - (dy / scrimBase) * 0.55)}`
    }

    // 与 pointermove 双轨认领：不同 WebView 里 touchmove / pointermove 的先后
    // 顺序不一致，任一条先到都要能在滚动被浏览器接管前抢下手势
    const onTouchMove = (e: TouchEvent) => {
      if (!pending || fromHandle)
        return
      const t = e.touches[0]
      if (!t)
        return
      const rawY = t.clientY - startY
      const rawX = t.clientX - startX
      if (!claimed) {
        if (rawY < (host ? SHEET_DRAG_HOST_PX : SHEET_DRAG_CLAIM_PX))
          return
        if (Math.abs(rawX) > Math.abs(rawY) + SHEET_DRAG_SLOP_PX) {
          drop()
          return
        }
        claim()
      }
      if (e.cancelable)
        e.preventDefault()
    }

    const onUp = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pid)
        return
      const h = sheet.offsetHeight
      finish(claimed && isClosable() && (dy > Math.min(120, h * 0.3) || velocity > 450))
    }

    const onCancel = () => {
      if (pending)
        finish(false)
    }

    sheet.addEventListener('pointerdown', (e: PointerEvent) => onDown(e, false))
    el.addEventListener('pointerdown', (e: PointerEvent) => onDown(e, true))
    sheet.addEventListener('pointermove', onMove)
    sheet.addEventListener('pointerup', onUp)
    sheet.addEventListener('pointercancel', onCancel)
    sheet.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
  },
}

// --- 全局 Esc 关闭栈（A3c 自 home.vue 外置；按 z-index 从上往下） ---
export function onSheetEsc(e: KeyboardEvent) {
  if (e.key !== 'Escape')
    return
  const closers: Array<{ isOpen: () => boolean, close: () => void }> = [
    { isOpen: () => actionConfirm.visible, close: () => closeActionConfirm() },
    { isOpen: () => execFlow.visible, close: () => closeExecFlow() },
    { isOpen: () => tasksSheet.visible, close: () => closeTasksSheet() },
    { isOpen: () => commandManager.visible, close: () => { commandManager.visible = false } },
    { isOpen: () => showImportConfirm.value, close: () => { showImportConfirm.value = false } },
    { isOpen: () => showDeleteConfirm.value, close: () => { showDeleteConfirm.value = false } },
    { isOpen: () => showImportDlg.value, close: () => { showImportDlg.value = false } },
    { isOpen: () => showHelpDlg.value, close: () => { showHelpDlg.value = false } },
    { isOpen: () => showAboutDlg.value, close: () => { showAboutDlg.value = false } },
    { isOpen: () => showLuciEditor.value, close: () => { showLuciEditor.value = false } },
    { isOpen: () => showNetEditor.value, close: () => { showNetEditor.value = false } },
    { isOpen: () => showWolEditor.value, close: () => { showWolEditor.value = false } },
  ]
  for (const c of closers) {
    if (c.isOpen()) {
      c.close()
      return
    }
  }
}
