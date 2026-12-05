<script setup lang="ts">
import { listen } from '@tauri-apps/api/event'
import { type } from '@tauri-apps/plugin-os'
import { initRpcConnection } from '~/composables/backend'
import { setI18nLocale, tt } from '~/composables/c_common_i18n'
import { handleRouterTransfer, onNativeTransferEvent, type RouterTransferPayload } from '~/composables/c_common_transfer'
import { bootstrapAndroidStorageKeepLocal } from '~/composables/c_global_android_compat'
import { onSheetEsc } from '~/composables/c_global_sheets'
import { snackTimer } from '~/composables/c_global_snack'
import { activeTab, switchTab } from '~/composables/c_global_tabs'
import { applyStoredTheme as applyTheme } from '~/composables/c_global_theme'
import { loadNetworks, netInstId, onDocClick, refreshNet, startNetPeriod, stopNetPeriod } from '~/composables/c_net_tab'
import { cancelDeviceLongPress, clearWolIntent, loadWolConfig, startWolLoop, statsTimer, stopWolLoop, wolIntents } from '~/composables/c_pc_devices'
import { stopActiveExecution } from '~/composables/c_pc_exec_flow'
import { closeTasksSheet } from '~/composables/c_pc_tasks'
import { loadLuciConfig, luciIdx, luciRouters, onLuciDocClick, startLuciProxy, stopLuciProxyFn } from '~/composables/c_router_tab'
import { listenGlobalEvents } from '~/composables/event'
import { initMobileVpnService } from '~/composables/mobile_vpn'

const { locale } = useI18n()

// --- i18n：字典与 tt/ttx 位于 ~/composables/c_common_i18n ---
watch(locale, v => setI18nLocale(String(v)), { immediate: true })

onMounted(async () => {
  applyTheme()

  if (type() === 'android') {
    try { await initMobileVpnService() }
    catch { /* */ }
    // Fork 适配层：迁移配置到 native 安全存储并注册状态，但保留 localStorage 键
    // （init_rpc_connection 等命令在 v2.7.1 的 Android 分支依赖该存储已初始化）
    try { await bootstrapAndroidStorageKeepLocal() }
    catch (e: any) { console.error('bootstrap android storage failed', e) }
  }
  cleanupFns.push(await listenGlobalEvents())
  cleanupFns.push(await listen<RouterTransferPayload>('router-transfer', ({ payload }) => handleRouterTransfer(payload)))
  window.addEventListener('easytier-native-transfer', onNativeTransferEvent)

  // 配置展示只依赖 localStorage，先于 RPC 初始化加载，避免后端异常导致列表空白
  loadWolConfig(); startWolLoop()
  loadNetworks(); loadLuciConfig()
  try { await initRpcConnection(true) }
  catch (e: any) { console.error('init rpc connection failed', e) }
  if (netInstId.value)
    refreshNet(); startNetPeriod()
  if (activeTab.value === 'luci' && luciRouters.value.length > 0) {
    const lastIp = localStorage.getItem('lastLuciRouterIp')
    const idx = lastIp ? luciRouters.value.findIndex(r => r.ip === lastIp) : -1
    luciIdx.value = idx >= 0 ? idx : 0
    startLuciProxy(luciRouters.value[luciIdx.value])
  }
  document.addEventListener('click', onDocClick)
  document.addEventListener('click', onLuciDocClick)
  document.addEventListener('keydown', onSheetEsc)
})
const cleanupFns: Array<() => void> = []

onUnmounted(() => {
  window.removeEventListener('easytier-native-transfer', onNativeTransferEvent)
  cleanupFns.forEach(fn => fn())
  stopWolLoop()
  stopNetPeriod()
  if (statsTimer)
    clearInterval(statsTimer)
  stopLuciProxyFn()
  for (const id of Object.keys(wolIntents)) clearWolIntent(id)
  stopActiveExecution()
  closeTasksSheet()
  cancelDeviceLongPress()
  if (snackTimer)
    clearTimeout(snackTimer)

  document.removeEventListener('click', onDocClick)
  document.removeEventListener('click', onLuciDocClick)
  document.removeEventListener('keydown', onSheetEsc)
})
</script>

<template>
  <div class="md-app">
    <!-- ==================== WOL Tab ==================== -->
    <CPcTab />

    <!-- ==================== Network Tab ==================== -->
    <CNetworkTab />

    <!-- ==================== Router Tab ==================== -->
    <CRouterTab />

    <!-- ==================== Settings Tab ==================== -->
    <CSettingsTab />

    <!-- ==================== Bottom Tab Bar ==================== -->
    <nav class="md-tabs" aria-label="Tab bar">
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'wol' }" :aria-current="activeTab === 'wol' ? 'page' : 'false'" @click="switchTab('wol')">
        <span class="md-tab-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M7 9h10" /><path d="M7 13h6" /></svg></span>
        <span class="md-tab-label">{{ tt('wol') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'luci' }" :aria-current="activeTab === 'luci' ? 'page' : 'false'" @click="switchTab('luci')">
        <span class="md-tab-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8" /><path d="m15.2 8.8-1.7 4.7-4.7 1.7 1.7-4.7 4.7-1.7Z" /></svg></span>
        <span class="md-tab-label">{{ tt('routers') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'net' }" :aria-current="activeTab === 'net' ? 'page' : 'false'" @click="switchTab('net')">
        <span class="md-tab-icon"><svg viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></svg></span>
        <span class="md-tab-label">{{ tt('network') }}</span>
      </button>
      <button class="md-tab" :class="{ 'md-tab-active': activeTab === 'settings' }" :aria-current="activeTab === 'settings' ? 'page' : 'false'" @click="switchTab('settings')">
        <span class="md-tab-icon"><svg viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg></span>
        <span class="md-tab-label">{{ tt('settings') }}</span>
      </button>
    </nav>

    <!-- ==================== Dialogs ==================== -->
    <CHelpSheet />
    <CAboutSheet />
    <CDeviceEditorSheet />

    <CNetworkEditorSheet />

    <!-- LuCI Router Config Editor -->
    <CRouterEditorSheet />

    <CExecFlowSheet />

    <CCommandManagerSheet />

    <CTasksSheet />

    <CActionConfirmSheet />

    <CAppDialogs />

    <CSnackbar />
  </div>
</template>

<style>
@import '../styles/c-global.css';
</style>
