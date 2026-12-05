import type { StoredNet } from './c_net_tab'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
// Fork-only 一键导出/导入（结构调整 A3c 自 pages/home.vue 原样外置）。
import { ref, watch } from 'vue'
import { tt } from './c_common_i18n'
import { showSnack } from './c_global_snack'
import { loadNetworks, showNetEditor } from './c_net_tab'
import { loadWolConfig, showWolEditor, wolToml } from './c_pc_devices'
import { loadLuciConfig, luciToml } from './c_router_tab'

// ==================== Theme State Machine ====================
// ==================== One-Click Config (Export/Import) ====================
export const showImportDlg = ref(false)
export const showImportConfirm = ref(false)
export const importText = ref('')
export const importPendingData = ref<any>(null)
export const importTextareaRef = ref<any>(null)
watch(showWolEditor, (v) => {
  if (v)
    nextTick(() => wolTextareaRef.value?.focus())
})
watch(showNetEditor, (v) => {
  if (v)
    nextTick(() => netTextareaRef.value?.focus())
})
watch(showImportDlg, (v) => {
  if (v)
    nextTick(() => importTextareaRef.value?.focus())
})

export function toBase64Url(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  let result = ''
  const len = bytes.length
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i]; const b1 = i + 1 < len ? bytes[i + 1] : 0; const b2 = i + 2 < len ? bytes[i + 2] : 0
    result += chars[(b0 >> 2) & 0x3F]
    result += chars[((b0 & 0x3) << 4) | ((b1 >> 4) & 0xF)]
    if (i + 1 < len)
      result += chars[((b1 & 0xF) << 2) | ((b2 >> 6) & 0x3)]
    if (i + 2 < len)
      result += chars[b2 & 0x3F]
  }
  return result
}

export function fromBase64Url(str: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  const lookup = new Uint8Array(128)
  for (let i = 0; i < 64; i++) lookup[chars.charCodeAt(i)] = i
  const len = str.length
  const bytes = new Uint8Array(Math.floor(len * 3 / 4))
  let j = 0
  for (let i = 0; i < len; i += 4) {
    const c0 = lookup[str.charCodeAt(i)]; const c1 = i + 1 < len ? lookup[str.charCodeAt(i + 1)] : 0
    const c2 = i + 2 < len ? lookup[str.charCodeAt(i + 2)] : 0; const c3 = i + 3 < len ? lookup[str.charCodeAt(i + 3)] : 0
    bytes[j++] = (c0 << 2) | (c1 >> 4)
    if (i + 2 < len)
      bytes[j++] = ((c1 & 0xF) << 4) | (c2 >> 2)
    if (i + 3 < len)
      bytes[j++] = ((c2 & 0x3) << 6) | c3
  }
  return j < bytes.length ? bytes.slice(0, j) : bytes
}

export async function compressDeflate(text: string): Promise<Uint8Array> {
  const blob = new Blob([text])
  const cs = new CompressionStream('deflate')
  const stream = blob.stream().pipeThrough(cs)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    chunks.push(value)
  }
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) { result.set(c, offset); offset += c.length }
  return result
}

export async function decompressDeflate(bytes: Uint8Array): Promise<string> {
  const blob = new Blob([bytes])
  const ds = new DecompressionStream('deflate')
  const stream = blob.stream().pipeThrough(ds)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    chunks.push(value)
  }
  const total = chunks.reduce((s, c) => s + c.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) { result.set(c, offset); offset += c.length }
  return new TextDecoder().decode(result)
}

export async function decodeExportData(raw: string): Promise<any> {
  const trimmed = raw.trim()
  if (trimmed.startsWith('ETGC:2:')) {
    const bytes = fromBase64Url(trimmed.slice(7))
    const json = await decompressDeflate(bytes)
    return JSON.parse(json)
  }
  throw new Error('Invalid format')
}

export async function doExport() {
  const nets: StoredNet[] = JSON.parse(localStorage.getItem('networkList') || '[]')
  const netTomls: string[] = []
  for (const n of nets) {
    if (n.rawToml) { netTomls.push(n.rawToml); continue }
    if (n.config) {
      try { netTomls.push(await parseNetworkConfig(n.config)) }
      catch { /* skip */ }
    }
  }
  const data = {
    v: 1,
    wol: wolToml.value,
    luci: luciToml.value,
    net: netTomls,
  }
  const json = JSON.stringify(data)
  const compressed = await compressDeflate(json)
  const encoded = `ETGC:2:${toBase64Url(compressed)}`
  try { await writeText(encoded) }
  catch { /* ignore */ }
  showSnack(tt('exportedToClipboard'))
}

export function openImportDlg() {
  importText.value = ''
  showImportDlg.value = true
}

export async function doImportFromClipboard() {
  const text = await readClipboard()
  if (!text) { showSnack(tt('clipboardEmpty')); return }
  importText.value = text
}

export async function confirmImport() {
  let data: any
  try { data = await decodeExportData(importText.value) }
  catch { showSnack(tt('importFailed')); return }
  if (!data || typeof data.v !== 'number' || typeof data.wol !== 'string' || typeof data.luci !== 'string' || !Array.isArray(data.net) || !data.net.every((s: any) => typeof s === 'string')) {
    showSnack(tt('importFailed')); return
  }
  importPendingData.value = data
  showImportConfirm.value = true
}

export async function executeImport() {
  const data = importPendingData.value
  if (!data)
    return
  showImportConfirm.value = false
  showImportDlg.value = false

  if (netRunning.value)
    await doDisconnect()

  localStorage.setItem('wolDevicesToml', data.wol)
  wolToml.value = data.wol
  loadWolConfig()

  localStorage.setItem('luciRoutersToml', data.luci)
  luciToml.value = data.luci
  loadLuciConfig()
  if (activeTab.value === 'luci' && luciRouters.value.length > 0) {
    luciIdx.value = 0
    startLuciProxy(luciRouters.value[0])
  }

  // Delete all old network instances
  const oldList: StoredNet[] = JSON.parse(localStorage.getItem('networkList') || '[]')
  for (const n of oldList) {
    try { await deleteNetworkInstance(n.config.instance_id) }
    catch { /* */ }
  }
  // Generate new network configs from TOML
  const newList: StoredNet[] = []
  for (const toml of data.net) {
    if (!toml.trim())
      continue
    try {
      const config = await generateNetworkConfig(toml)
      newList.push({ config, source: 'user', rawToml: toml })
    }
    catch { /* skip invalid */ }
  }
  localStorage.setItem('networkList', JSON.stringify(newList))
  loadNetworks()

  importPendingData.value = null
  showSnack(tt('importSuccess'))
}

export function setShowImportDlg(v: boolean) {
  showImportDlg.value = v
}

export function setShowImportConfirm(v: boolean) {
  showImportConfirm.value = v
}
