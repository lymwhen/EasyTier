<script setup lang="ts">
import { listen } from '@tauri-apps/api/event'
import { type } from '@tauri-apps/plugin-os'
import { initRpcConnection } from '~/composables/backend'
import { setI18nLocale, tt } from '~/composables/c_common_i18n'
import { handleRouterTransfer, onNativeTransferEvent, type RouterTransferPayload } from '~/composables/c_common_transfer'
import { snackTimer } from '~/composables/c_global_snack'
import { activeTab, switchTab } from '~/composables/c_global_tabs'
import { loadNetworks, netInstId, onDocClick, refreshNet, startNetPeriod, stopNetPeriod } from '~/composables/c_net_tab'
import { cancelDeviceLongPress, clearWolIntent, loadWolConfig, startWolLoop, statsTimer, stopWolLoop, wolIntents } from '~/composables/c_pc_devices'
import { loadLuciConfig, luciIdx, luciRouters, onLuciDocClick, startLuciProxy, stopLuciProxyFn } from '~/composables/c_router_tab'
import { bootstrapAndroidStorageKeepLocal } from '~/composables/c_global_android_compat'
import { onSheetEsc } from '~/composables/c_global_sheets'
import { applyStoredTheme as applyTheme } from '~/composables/c_global_theme'
import { listenGlobalEvents } from '~/composables/event'
import { initMobileVpnService } from '~/composables/mobile_vpn'
import { stopActiveExecution } from '~/composables/c_pc_exec_flow'
import { closeTasksSheet } from '~/composables/c_pc_tasks'

const { locale } = useI18n()

// --- snackbar ---

// --- i18n：字典与 tt/ttx 位于 ~/composables/c_common_i18n ---
watch(locale, v => setI18nLocale(String(v)), { immediate: true })

// ==================== WOL Tab ====================

// ==================== Computer commands ====================

// ==================== Network Tab ====================
// ==================== Router Tab (LuCI proxy) ====================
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
:root {
  font-size: 15px;
  font-family:
    -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Segoe UI', Roboto, 'PingFang SC',
    'Microsoft YaHei', sans-serif;
  color-scheme: light;
  --bg: #f1f1f0;
  --ink: #0d1117;
  --muted: #6f716f;
  --line: rgba(36, 38, 36, 0.12);
  --panel: rgba(252, 252, 250, 0.2);
  --panel-strong: rgba(255, 255, 255, 0.82);
  --accent: #0a84ff;
  --accent-soft: rgba(10, 132, 255, 0.14);
  --green: #30d158;
  --chart-cpu: #1976d2;
  --chart-mem: #e57373;
  --chart-gpu: #7c4dff;
  --chart-disk-r: #43a047;
  --chart-disk-w: #ff9800;
  --chart-net-up: #43a047;
  --chart-net-down: #1e88e5;
  --pc-series-1: #2a78d6;
  --pc-series-2: #eb6834;
  --pc-grid: rgba(68, 71, 78, 0.14);
  --pc-good: #0ca30c;
  --pc-good-container: #c4eed0;
  --pc-warn: #fab219;
  --pc-off: #8e9099;
  --pc-bg: #f9f9ff;
  --pc-surface-lowest: #fff;
  --pc-surface-low: #f3f3fa;
  --pc-surface: #ededf4;
  --pc-surface-high: #e7e8ee;
  --pc-surface-highest: #e2e2e9;
  --pc-card-bg: #fff;
  --pc-card-open-bg: #fff;
  --pc-child-bg: #f5f6f9;
  --pc-child-icon-bg: #fff;
  --pc-on-surface: #191c20;
  --pc-on-surface-var: #44474e;
  --pc-outline: #74777f;
  --pc-outline-var: #c4c6d0;
  --pc-primary: #415f91;
  --pc-primary-container: #d6e3ff;
  --pc-on-primary-container: #001b3e;
  --pc-secondary-container: #dae2f9;
  --pc-on-secondary-container: #131c2b;
  --pc-error: #ba1a1a;
  --pw-on-bg: var(--n3-good-container);
  --pw-on-fg: var(--n3-on-good-container);
  --pw-off-bg: var(--n3-error-container);
  --pw-off-fg: var(--n3-on-error-container);
  --md-primary: #0a84ff;
  --md-text: #0d1117;
  --md-secondary: #6f716f;
  --md-muted: #6f716f;
  --md-border: rgba(36, 38, 36, 0.12);
  --md-shadow: 0 12px 34px rgba(45, 57, 76, 0.08);
  --md-radius: 22px;
  --n3-surface: #fff;
  --n3-surface-container-low: #f3f4f9;
  --n3-surface-container-high: #e6e8ee;
  --n3-on-surface-var: #44474e;
  --n3-outline-variant: #d9dbe2;
  --n3-primary: #2f6fed;
  --n3-primary-container: #d9e7ff;
  --n3-on-primary-container: #001b3f;
  --n3-secondary-container: #e0e2ec;
  --n3-on-secondary-container: #1a1c22;
  --n3-tertiary-container: #e8def8;
  --n3-on-tertiary-container: #1d192b;
  --n3-good: #1e7d3f;
  --n3-good-container: #e2f4e7;
  --n3-on-good-container: #0f3d1e;
  --n3-warn: #8a5a00;
  --n3-warn-container: #fdeecd;
  --n3-on-warn-container: #2b1d00;
  --n3-error: #d93025;
  --n3-error-container: #fde7e5;
  --n3-on-error-container: #410002;
  --n3-card-border: transparent;
  --n3-card-shadow: 0 1px 2px rgba(16, 18, 24, 0.08), 0 1px 3px 1px rgba(16, 18, 24, 0.06);
  --n3-hero-pink-a: #fdeef1;
  --n3-hero-pink-b: #fdf4f6;
  --n3-hero-green-a: #e6f5ec;
  --n3-hero-green-b: #f1f9f4;
  --n3-hero-blue-a: #e8f1ff;
  --n3-hero-blue-b: #f3f7ff;
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
}
html[data-theme='dark'] {
  color-scheme: dark;
  --bg: #000;
  --ink: #f7f7f7;
  --muted: #a0a0a0;
  --line: rgba(255, 255, 255, 0.13);
  --panel: rgba(0, 0, 0, 0.2);
  --panel-strong: rgba(12, 12, 12, 0.9);
  --accent: #8ab4f8;
  --accent-soft: rgba(138, 180, 248, 0.18);
  --green: #44d46f;
  --pc-series-1: #3987e5;
  --pc-series-2: #d95926;
  --pc-grid: rgba(196, 198, 208, 0.12);
  --pc-good: #8fdc8a;
  --pc-good-container: #1a4021;
  --pc-warn: #fab219;
  --pc-off: #8e9099;
  --pc-bg: #000;
  --pc-surface-lowest: #000;
  --pc-surface-low: #0b0b0d;
  --pc-surface: #111214;
  --pc-surface-high: #18191c;
  --pc-surface-highest: #202125;
  --pc-card-bg: #1c1f24;
  --pc-card-open-bg: #1c1f24;
  --pc-child-bg: #000;
  --pc-child-icon-bg: #111214;
  --pc-on-surface: #e2e2e9;
  --pc-on-surface-var: #c4c6d0;
  --pc-outline: #8e9099;
  --pc-outline-var: #2e3137;
  --pc-primary: #aac7ff;
  --pc-primary-container: #1d3a66;
  --pc-on-primary-container: #d6e3ff;
  --pc-secondary-container: #262d3a;
  --pc-on-secondary-container: #dae2f9;
  --pc-error: #ffb4ab;
  --pw-on-bg: var(--n3-good-container);
  --pw-on-fg: var(--n3-on-good-container);
  --pw-off-bg: var(--n3-error-container);
  --pw-off-fg: var(--n3-on-error-container);
  --md-primary: #8ab4f8;
  --md-text: #f7f7f7;
  --md-secondary: #a0a0a0;
  --md-muted: #a0a0a0;
  --md-border: rgba(255, 255, 255, 0.13);
  --md-shadow: 0 12px 34px rgba(0, 0, 0, 0.5);
  --n3-surface: #1c1f24;
  --n3-surface-container-low: #181a1f;
  --n3-surface-container-high: #2a2d33;
  --n3-on-surface-var: #c4c6d0;
  --n3-outline-variant: #3a3d44;
  --n3-primary: #a9c7ff;
  --n3-primary-container: #1d3a66;
  --n3-on-primary-container: #d6e3ff;
  --n3-secondary-container: #2c3038;
  --n3-on-secondary-container: #e0e2ec;
  --n3-tertiary-container: #4a4458;
  --n3-on-tertiary-container: #e6dff8;
  --n3-good: #8fd6a4;
  --n3-good-container: #1e3d28;
  --n3-on-good-container: #b8ecc6;
  --n3-warn: #eec26a;
  --n3-warn-container: #3d2e10;
  --n3-on-warn-container: #fdeecd;
  --n3-error: #ffb4ab;
  --n3-error-container: #5c0a0a;
  --n3-on-error-container: #ffdad6;
  --n3-card-border: #26282e;
  --n3-card-shadow: none;
  --n3-hero-pink-a: #2c1d23;
  --n3-hero-pink-b: #20181d;
  --n3-hero-green-a: #18271d;
  --n3-hero-green-b: #161e18;
  --n3-hero-blue-a: #121c28;
  --n3-hero-blue-b: #0d1319;
  background: #000;
}

.md-app {
  position: relative;
  overflow: hidden;
  height: 100vh;
  height: 100dvh;
  color: var(--ink);
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
  background: var(--bg);
}
.md-page {
  position: absolute;
  inset: 0;
}
/* Net, router & settings pages reuse the computer page background (light #f9f9ff / dark #000) */
.md-page-bg {
  background: var(--pc-bg);
}

html[data-theme='dark'] .p-dialog {
  background: rgba(12, 12, 12, 0.95) !important;
}
html[data-theme='dark'] .p-dialog-header,
html[data-theme='dark'] .p-dialog-content,
html[data-theme='dark'] .p-dialog-footer {
  background: transparent !important;
}
.overflow-y-auto {
  scrollbar-width: none;
}
.overflow-y-auto::-webkit-scrollbar {
  display: none;
}
.md-text-muted {
  color: var(--muted);
}

.md-dlg-btn {
  padding: 8px 14px;
  border: none;
  border-radius: 10px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  color: var(--accent);
  min-width: 64px;
  letter-spacing: 0.3px;
  transition:
    transform 160ms ease,
    background-color 160ms ease;
}
.md-dlg-btn:active {
  background: rgba(10, 132, 255, 0.15);
  transform: scale(0.92);
}
/* ===== 抽屉共享骨架（A4 自 scoped 提升全局：子组件抽屉 DOM 不受父 scope 限制） ===== */
@keyframes exec-fade {
  from {
    opacity: 0;
  }
}
.md-sheet-scrim {
  position: fixed;
  inset: 0;
  z-index: 220;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  animation: exec-fade 0.18s ease-out;
}
.md-sheet {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 82vh;
  padding: 10px 20px calc(16px + env(safe-area-inset-bottom, 0px));
  border-radius: 28px 28px 0 0;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface);
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.22);
  animation: sheet-in 0.24s cubic-bezier(0.2, 0, 0, 1);
}
@keyframes sheet-in {
  from {
    transform: translateY(40px);
    opacity: 0.6;
  }
}
.md-sheet-handle {
  position: relative;
  flex: none;
  width: 32px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: 2px;
  background: var(--pc-outline-var);
  touch-action: none;
  cursor: grab;
}
.md-sheet-handle::before {
  content: '';
  position: absolute;
  top: -14px;
  right: -60px;
  bottom: -14px;
  left: -60px;
}
.sheet-dragging {
  -webkit-user-select: none;
  user-select: none;
}
.md-sheet-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.md-sheet-titles {
  flex: 1;
  min-width: 0;
}
.md-sheet-title {
  font-size: 16px;
  font-weight: 600;
}
.md-sheet-sub {
  overflow: hidden;
  font-size: 12px;
  color: var(--pc-on-surface-var);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.md-sheet-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.md-sheet-dot-ok {
  background: var(--pc-good);
}
.md-sheet-dot-err {
  background: var(--pc-error);
}
.md-sheet-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}
.md-sheet-ft {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding-top: 14px;
}

.pc-tonal-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 20px;
  background: var(--n3-secondary-container);
  color: var(--n3-on-secondary-container);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.pc-tonal-btn:disabled {
  opacity: 0.38;
  cursor: default;
}
.pc-tonal-btn.pc-power-on {
  background: var(--pw-on-bg);
  color: var(--pw-on-fg);
}
html[data-theme='dark'] .pc-tonal-btn.pc-power-on {
  background: var(--pw-on-bg);
  color: var(--pw-on-fg);
}
.pc-output {
  max-height: 260px;
  margin: 0;
  padding: 10px;
  overflow: auto;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.72);
  color: #e6edf3;
  font-family: 'Roboto Mono', 'JetBrains Mono', Consolas, monospace;
  font-size: 11px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
.pc-output-err {
  color: var(--pc-error);
}
.pc-btn-filled {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 24px;
  border: 0;
  border-radius: 20px;
  background: var(--pc-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
html[data-theme='dark'] .pc-btn-filled {
  color: #002b59;
}
.pc-btn-filled.danger {
  background: var(--pc-error);
  color: #fff;
}
html[data-theme='dark'] .pc-btn-filled.danger {
  color: #410e0b;
}
.pc-btn-filled:disabled {
  opacity: 0.38;
  cursor: default;
}

.md-sheet-field {
  overflow: hidden;
  border-radius: 16px;
  background: var(--pc-surface-lowest);
}
.md-sheet-textarea {
  display: block;
  width: 100%;
  min-height: 120px;
  border: none;
  border-radius: 0;
  padding: 14px;
  background: transparent;
  color: var(--pc-on-surface);
  font-family: 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.6;
  outline: none;
  box-shadow: none;
  resize: none;
  overflow: hidden;
  box-sizing: border-box;
  -webkit-appearance: none;
  appearance: none;
}
.md-sheet-msg {
  margin: 0;
  color: var(--pc-on-surface-var);
  font-size: 14px;
  line-height: 22px;
}

.pc-cmd-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10px 0 2px;
}
.pc-pager-btn {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 32px;
  border: 0;
  border-radius: 10px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  cursor: pointer;
}
.pc-pager-btn:hover {
  background: var(--pc-surface-highest);
}
.pc-pager-text {
  font-size: 12px;
  color: var(--pc-on-surface-var);
}
.pc-pager-btn {
  transition:
    transform 150ms ease,
    background 150ms ease,
    box-shadow 150ms ease,
    color 150ms ease;
}
.pc-icon-btn {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 20px;
  background: transparent;
  color: var(--pc-on-surface-var);
  cursor: pointer;
  transition:
    transform 0.12s ease,
    background-color 0.18s ease,
    color 0.18s ease;
}
.pc-icon-btn:not(:disabled):hover {
  transform: scale(1.04);
}
.pc-icon-btn:not(:disabled):active {
  transform: scale(0.94);
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.pc-icon-btn:disabled {
  opacity: 0.38;
  cursor: default;
}
.pc-menu-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
  background: var(--pc-surface-highest);
  color: var(--pc-on-surface-var);
}.pc-command-text{
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}.pc-command-text small{
  overflow: hidden;
  color: var(--pc-on-surface-var);
  font-size: 11px;
  line-height: 16px;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-all;
}
.pc-run-error {
  margin-top: 6px;
  color: var(--pc-on-surface-var);
  font-size: 11px;
  line-height: 1.45;
}
.pc-run-error {
  color: var(--pc-error);
}
html[data-theme='dark'] .pc-run-error {
  color: var(--pc-error);
}
.pc-manager-list {
  position: relative;
  display: grid;
  gap: 4px;
  margin-left: 0;
}
.pc-manager-item {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
  padding: 6px 4px 6px 12px;
  border-radius: 12px;
  background: var(--pc-surface-high);
}
.pc-danger-icon {
  color: var(--pc-error);
}
.pc-manager-item {
  background: var(--pc-surface-highest);
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s;
}
.pc-manager-item:hover {
  background: color-mix(in srgb, var(--pc-on-surface) 8%, var(--pc-surface-highest));
}

/* ===== 帮助/关于抽屉样式（A4-4：两组件共享，故置于全局） ===== */
html[data-theme='dark'] .md-hdr {
  background: linear-gradient(180deg, rgba(18, 18, 18, 0.34), rgba(0, 0, 0, 0.1)), rgba(0, 0, 0, 0.08);
  border-bottom-color: rgba(255, 255, 255, 0.09);
  backdrop-filter: brightness(1.04) saturate(360%) contrast(1.02) blur(18px);
  -webkit-backdrop-filter: brightness(1.04) saturate(360%) contrast(1.02) blur(18px);
  box-shadow:
    0 8px 20px rgba(0, 0, 0, 0.38),
    inset 0 -1px 0 rgba(255, 255, 255, 0.075);
}
html[data-theme='dark'] .md-hdr::before {
  background: linear-gradient(180deg, var(--bg) 0%, transparent 34%);
}
html[data-theme='dark'] .md-hero-connected {
  background: linear-gradient(135deg, var(--n3-hero-green-a), var(--n3-hero-green-b)) !important;
}
.md-help-hd-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 12px 4px 18px;
}
.md-help-hd-title {
  flex: 1;
  min-width: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ink);
}
.md-help-hd-x {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.md-help-hd-x:hover {
  background: rgba(127, 127, 127, 0.16);
}
.md-help-tabs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 2px 18px 12px;
  scrollbar-width: none;
}
.md-help-tabs::-webkit-scrollbar {
  display: none;
}
.md-help-chip {
  flex: none;
  padding: 8px 18px;
  border: 0;
  border-radius: 999px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
  -webkit-tap-highlight-color: transparent;
}
.md-help-chip-on {
  background: var(--pc-primary-container);
  color: var(--pc-on-primary-container);
}
.md-help-tip {
  margin: 10px 0 12px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--pc-surface-low);
  color: var(--pc-on-surface-var);
  font-size: 0.79rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.md-hcard {
  margin-bottom: 10px;
  border-radius: 16px;
  background: var(--pc-card-bg);
  color: var(--pc-on-surface);
  overflow: hidden;
}
.md-hcard-hd {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.md-hcard-grp { flex: 1; min-width: 0; }
.md-hcard-tt {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.92rem;
  font-weight: 600;
}
.md-hcard-ts {
  margin-top: 3px;
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.4px;
}
.md-hcard-badge-instant { background: rgba(48, 209, 88, 0.16); color: #1d7a3c; }
.md-hcard-badge-long_running { background: rgba(235, 104, 52, 0.16); color: #a13c14; }
.md-hcard-badge-gui { background: rgba(124, 77, 255, 0.16); color: #5b2bd9; }
html[data-theme='dark'] .md-hcard-badge-instant { color: #7ee2a0; }
html[data-theme='dark'] .md-hcard-badge-long_running { color: #ffb59a; }
html[data-theme='dark'] .md-hcard-badge-gui { color: #c9b3ff; }
.md-hcard-ar {
  flex: none;
  color: var(--pc-on-surface-var);
  transition: transform 0.3s cubic-bezier(0.2, 0, 0, 1);
}
.md-hcard-open .md-hcard-ar { transform: rotate(180deg); }
.md-hcard-wp {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.3s cubic-bezier(0.2, 0, 0, 1);
}
.md-hcard-open .md-hcard-wp { grid-template-rows: 1fr; }
.md-hcard-in {
  min-height: 0;
  overflow: hidden;
  padding: 0 14px;
}
.md-hcard-open .md-hcard-in { padding-bottom: 12px; }
.md-hcard-li {
  margin-bottom: 7px;
  font-size: 0.81rem;
  line-height: 1.6;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-li b {
  display: block;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--pc-on-surface-var);
  opacity: 0.72;
}
.md-hcard-blk {
  margin: 10px 0 4px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--pc-on-surface-var);
  opacity: 0.78;
}
.md-hcard-cw { position: relative; margin: 6px 0; }
.md-hcard-code {
  margin: 0;
  min-height: 44px;
  padding: 10px 64px 10px 12px;
  border-radius: 12px;
  background: var(--pc-surface-high);
  color: var(--pc-on-surface);
  font-size: 0.74rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'SF Mono', 'Consolas', monospace;
}
.md-hcard-code--scroll {
  max-height: 230px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.md-hcard-code--in { margin-top: 6px; }
.md-hcard-copy {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 4px 10px;
  border: none;
  border-radius: 8px;
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
  background: var(--pc-surface-lowest);
  color: var(--pc-on-surface-var);
}
.md-hcard-warn {
  margin: 10px 0 2px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 152, 0, 0.1);
  font-size: 0.79rem;
  line-height: 1.6;
  color: var(--pc-on-surface-var);
  overflow-wrap: anywhere;
}
.md-hcard-warn-t { margin-bottom: 3px; font-weight: 700; color: var(--pc-on-surface); }
.md-hcard-adv {
  background: var(--pc-surface);
}
.md-hcard-adv .md-hcard-tt {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--pc-on-surface-var);
  opacity: 0.82;
}
.md-hcard-adv .md-hcard-ts { opacity: 0.7; }
.md-hcard-adv .md-hcard-ar { opacity: 0.45; }
.md-hcard-adv .md-hcard-in { padding-bottom: 0; }
.md-hcard-adv.md-hcard-open .md-hcard-in { padding-bottom: 10px; }
.md-help-section {
  padding: 12px 0;
}
.md-help-section + .md-help-section {
  border-top: 1px solid var(--line);
}
.md-help-divider {
  border: none;
  border-top: 1px solid var(--line);
  margin: 0;
}
.md-help-title {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 4px;
}
.md-help-desc {
  font-size: 0.82rem;
  color: var(--muted);
  line-height: 1.5;
  margin-bottom: 4px;
}
.md-help-dep {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.4;
  margin-bottom: 8px;
}
.md-help-link {
  text-decoration: none;
  margin-bottom: 10px;
}
.md-help-cfg-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.md-help-cfg-wrap {
  position: relative;
}
.md-help-code {
  font-size: 0.76rem;
  line-height: 1.55;
  padding: 10px 12px;
  margin: 0 0 4px;
  border-radius: 10px;
  background: rgba(127, 127, 127, 0.06);
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'SF Mono', 'Consolas', monospace;
}
html[data-theme='dark'] .md-help-code {
  background: rgba(255, 255, 255, 0.04);
}
.md-help-code--scroll {
  max-height: 240px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.md-help-subtitle {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink);
  opacity: 0.75;
  margin: 10px 0 2px;
}
.md-help-copy {
  position: absolute;
  top: 6px;
  right: 8px;
  padding: 3px 10px;
  border: none;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  background: rgba(127, 127, 127, 0.15);
  color: var(--muted);
  transition: opacity 0.15s;
}
.md-help-copy:active {
  opacity: 0.8;
}
html[data-theme='dark'] .md-help-copy {
  background: rgba(255, 255, 255, 0.1);
}
.md-help-param {
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.6;
  margin-bottom: 2px;
}
.md-help-param code {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--ink);
  margin-right: 8px;
}
.md-help-note {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(127, 127, 127, 0.06);
  font-size: 0.78rem;
  color: var(--muted);
  line-height: 1.5;
  margin-top: 8px;
}
html[data-theme='dark'] .md-help-note {
  background: rgba(255, 255, 255, 0.04);
}
.md-help-note code {
  font-size: 0.75rem;
  color: var(--ink);
}
html[data-theme='dark'] .md-hero {
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b));
  box-shadow: var(--md-shadow);
}
html[data-theme='dark'] .md-hero-purple {
  background: linear-gradient(135deg, var(--n3-hero-pink-a), var(--n3-hero-pink-b)) !important;
}
html[data-theme='dark'] .md-hero-blue {
  background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b)) !important;
}
html[data-theme='dark'] .md-hero-metric {
  background: #111214;
  box-shadow: none;
}
.md-help-sheet .md-help-tabs {
  flex: none;
  padding: 2px 4px 10px;
}

/* ============================================================
 * 样式全量全局化（A4 收尾决策）：视图拆分为 components/c/* 后，
 * scoped 无法覆盖子组件 DOM；本文件类名统一 md-/pc-/net-/exec-/cmd-/sheet-
 * 前缀，已核查上游 index.vue / easytier-frontend-lib 无同名类（仅 .flex-1
 * 与 tailwind 工具类语义一致）。新增样式请写本块或组件自带 style。
 * ============================================================ */
/* ===== Glass Header ===== */
.md-hdr {
position: absolute;
top: 0;
left: 0;
right: 0;
display: flex;
align-items: center;
gap: 8px;
padding: 0 12px 0 16px;
height: calc(var(--safe-top) + 56px);
padding-top: var(--safe-top);
background: linear-gradient(180deg, rgba(255, 255, 255, 0.36), rgba(238, 246, 255, 0.14)), var(--panel);
border-bottom: 1px solid rgba(38, 56, 82, 0.075);
backdrop-filter: saturate(260%) contrast(1.12) blur(22px);
-webkit-backdrop-filter: saturate(260%) contrast(1.12) blur(22px);
box-shadow:
  0 8px 20px rgba(40, 60, 90, 0.055),
  inset 0 -1px 0 rgba(255, 255, 255, 0.2);
z-index: 10;
}
.md-hdr::before {
content: '';
position: absolute;
inset: 0;
z-index: 0;
background: linear-gradient(180deg, #fcfcfc 0%, transparent 34%);
opacity: 1;
pointer-events: none;
}
.md-hdr > * {
position: relative;
z-index: 1;
}
.md-hdr-title {
/* bigger but lighter; the bar height is fixed so this cannot grow it */
font-size: 1.375rem;
font-weight: 400;
min-width: 0;
white-space: nowrap;
overflow: hidden;
text-overflow: ellipsis;
letter-spacing: -0.01em;
margin-left: 2px;
}
.md-connected-text {
font-size: 0.78rem;
color: var(--green);
font-weight: 600;
white-space: nowrap;
}
.md-hdr-btn {
display: inline-grid;
place-items: center;
width: 40px;
height: 40px;
flex: none;
padding: 0;
border: none;
border-radius: 20px;
background: transparent;
color: var(--n3-on-surface-var);
cursor: pointer;
transition:
  transform 120ms ease,
  background-color 180ms ease,
  color 180ms ease;
}
.md-hdr-btn:hover:not(:disabled) {
transform: scale(1.04);
}
.md-hdr-btn:active:not(:disabled) {
transform: scale(0.94);
background: color-mix(in srgb, currentColor 10%, transparent);
}
.md-hdr-btn-glass {
background: transparent;
backdrop-filter: none;
-webkit-backdrop-filter: none;
box-shadow: none;
}
.md-hdr-btn-glass:active:not(:disabled) {
background: color-mix(in srgb, currentColor 12%, transparent);
transform: scale(0.94);
}

/* Scroll view */
.md-scroll-view {
position: absolute;
top: 0;
bottom: 0;
left: 0;
right: 0;
overflow-y: auto;
-webkit-overflow-scrolling: touch;
overscroll-behavior: auto;
scrollbar-width: none;
}
.md-scroll-view::-webkit-scrollbar {
display: none;
}
.md-scroll-content {
padding: calc(var(--safe-top) + 66px) 12px calc(var(--safe-bottom) + 88px);
}
/* For Router tab iframe area */
.md-iframe-area {
position: absolute;
top: calc(var(--safe-top) + 56px);
bottom: calc(var(--safe-bottom) + 76px);
left: 0;
right: 0;
}
/* Connection info is now integrated into the hero card (no separate bar) */
.md-hero-head {
display: flex;
align-items: flex-start;
justify-content: space-between;
gap: 12px;
}
/* Connected hero card: green-tinted accent */
.md-hero-connected {
background: linear-gradient(135deg, var(--n3-hero-green-a), var(--n3-hero-green-b)) !important;
}
.md-status-pill {
display: inline-flex;
align-items: center;
gap: 6px;
height: 32px;
padding: 0 12px;
border-radius: 8px;
background: var(--n3-good-container);
color: var(--n3-on-good-container);
font-size: 13px;
font-weight: 500;
flex-shrink: 0;
}
.md-status-dot {
width: 8px;
height: 8px;
border-radius: 50%;
background: currentColor;
}
.md-hero-head-right {
display: inline-flex;
align-items: center;
gap: 6px;
flex-shrink: 0;
}
.md-hero-conn-info {
display: flex;
align-items: center;
flex-wrap: wrap;
gap: 6px 10px;
margin-top: 4px;
}
.md-hero-iface {
margin-top: 10px;
}
.md-hero-iface-row {
font-size: 0.72rem;
color: var(--muted);
line-height: 1.6;
word-break: break-all;
}
.md-hero-ip {
font-size: 14px;
font-weight: 400;
color: var(--n3-on-surface-var);
font-variant-numeric: tabular-nums;
}

/* Chips */
.md-chip {
display: inline-flex;
align-items: center;
gap: 6px;
height: 32px;
padding: 0 12px;
border-radius: 8px;
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
font-size: 13px;
font-weight: 500;
white-space: nowrap;
}

/* NAT colors (chip with semantic colors) */
.md-nat-g {
background: var(--n3-good-container);
color: var(--n3-on-good-container);
}
.md-nat-b {
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
}
.md-nat-o {
background: var(--n3-tertiary-container);
color: var(--n3-on-tertiary-container);
}

.md-connect-btn {
position: relative;
overflow: visible;
display: flex;
flex-direction: column;
align-items: center;
gap: 10px;
padding: 30px 44px;
border: none;
border-radius: 26px;
min-width: 140px;
background: var(--accent);
color: #fff;
font-size: 1.05rem;
font-weight: 700;
cursor: pointer;
box-shadow: var(--md-shadow);
transition:
  background 0.4s ease,
  color 0.4s ease,
  box-shadow 0.4s ease,
  transform 0.15s ease;
}
.md-connect-ico {
position: relative;
width: 32px;
height: 32px;
flex-shrink: 0;
}
.md-connect-ico svg {
position: absolute;
inset: 0;
transition: opacity 0.3s ease;
}
.ico-hidden {
opacity: 0;
pointer-events: none;
}
.md-connect-btn-bounce {
animation: connect-bounce 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards !important;
}
@keyframes connect-bounce {
0% {
  transform: scale(1) !important;
}
35% {
  transform: scale(0.88);
}
100% {
  transform: scale(1);
}
}
.md-connect-btn-loading {
background: color-mix(in srgb, var(--accent) 60%, rgba(0, 0, 0, 0.25));
color: #fff;
cursor: not-allowed;
box-shadow: none;
}
.md-connect-btn-loading::before,
.md-connect-btn-loading::after {
content: '';
position: absolute;
inset: 0;
border-radius: inherit;
pointer-events: none;
animation: connect-ripple 1.6s cubic-bezier(0, 0.6, 0.4, 1) infinite;
}
.md-connect-btn-loading::before {
background: color-mix(in srgb, var(--accent) 45%, transparent);
transform: scale(1);
opacity: 0;
}
.md-connect-btn-loading::after {
background: color-mix(in srgb, var(--accent) 45%, transparent);
transform: scale(1);
opacity: 0;
animation-delay: 0.55s;
}
html[data-theme='dark'] .md-connect-btn {
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
box-shadow: var(--md-shadow);
}
html[data-theme='dark'] .md-connect-btn-loading {
background: color-mix(in srgb, var(--n3-primary-container) 65%, rgba(0, 0, 0, 0.35));
color: var(--n3-on-primary-container);
box-shadow: none;
}
html[data-theme='dark'] .md-connect-btn-loading::before,
html[data-theme='dark'] .md-connect-btn-loading::after {
background: color-mix(in srgb, var(--n3-primary-container) 60%, transparent);
}
html[data-theme='dark'] .md-connect-btn-loading svg {
color: color-mix(in srgb, var(--n3-on-primary-container) 85%, transparent);
}
.md-connect-btn-loading svg {
color: rgba(255, 255, 255, 0.8);
}
.md-connect-btn-loading:active {
transform: none;
}
@keyframes connect-ripple {
0% {
  transform: scale(1);
  opacity: 0.45;
}
100% {
  transform: scale(1.25);
  opacity: 0;
}
}

/* Section */
.md-section {
margin-bottom: 4px;
}
.md-sec-hdr {
display: flex;
align-items: center;
gap: 8px;
padding: 2px 8px 12px;
}
.md-sec-title {
font-size: 14px;
font-weight: 500;
color: var(--pc-primary);
letter-spacing: 0.1px;
flex: 1;
}

/* Card */
.md-card {
background: var(--panel-strong);
border-radius: var(--md-radius);
box-shadow: var(--md-shadow);
margin-bottom: 10px;
cursor: pointer;
transition:
  opacity 0.3s,
  box-shadow 0.3s,
  transform 0.3s;
}
html[data-theme='dark'] .md-card {
box-shadow: var(--md-shadow);
}
.md-card-dim {
opacity: 0.55;
}
.md-card-item {
margin-bottom: 10px;
}
.md-settings-card {
margin-bottom: 10px;
}
.md-row {
display: flex;
align-items: center;
gap: 12px;
padding: 14px 16px;
}
.md-row-top {
padding-bottom: 1px;
align-items: center;
}
.md-row-bot {
padding-top: 1px;
align-items: flex-end;
}
.md-name {
font-size: 0.9rem;
font-weight: 760;
}
.md-sub {
font-size: 0.76rem;
color: var(--muted);
margin-top: 2px;
line-height: 1.3;
}
.md-chevron {
width: 18px;
height: 18px;
opacity: 0.45;
transition: transform 0.2s;
flex-shrink: 0;
color: var(--muted);
}
.md-chevron-open {
transform: rotate(180deg);
}
.md-extra {
margin: 0;
padding: 8px 16px 12px;
font-size: 0.76rem;
color: var(--muted);
line-height: 1.6;
border-top: 1px solid var(--line);
}

/* Dot */
.md-dot {
width: 11px;
height: 11px;
border-radius: 50%;
flex-shrink: 0;
}
.md-dot-on {
background: var(--green);
}
.md-dot-off {
background: rgba(127, 127, 127, 0.35);
}
.md-dot-ph {
animation: md-pulse 1s infinite;
}
.md-dot-waking {
background: #ff9f0a;
}
.md-dot-shutting {
background: #ef5350;
}
@keyframes md-pulse {
0%,
100% {
  opacity: 1;
}
50% {
  opacity: 0.3;
}
}
@keyframes pulse {
0%,
100% {
  opacity: 1;
}
50% {
  opacity: 0.4;
}
}
.animate-pulse {
animation: pulse 1.5s ease-in-out infinite;
}

/* Route tag (chip with semantic colors) */
.md-rt {
display: inline-flex;
align-items: center;
height: 28px;
padding: 0 10px;
border-radius: 8px;
font-size: 12px;
font-weight: 500;
text-transform: uppercase;
letter-spacing: 0;
flex-shrink: 0;
}
.md-rt-l {
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
}
.md-rt-p {
background: var(--n3-good-container);
color: var(--n3-on-good-container);
}
.md-rt-r {
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}

/* Switch menu — mirrors the PC-page expanded elements (pc-card + pc-cmd-row) */
@keyframes md-sw-in {
from {
  opacity: 0;
  transform: translateY(-6px) scale(0.94);
}
to {
  opacity: 1;
  transform: none;
}
}
.md-switch-menu {
position: absolute;
right: 0;
top: 48px;
z-index: 200;
min-width: 224px;
max-width: 300px;
padding: 10px;
border: 0;
border-radius: 24px;
background: var(--pc-card-bg);
color: var(--pc-on-surface);
box-shadow: var(--md-shadow);
transform-origin: top right;
animation: md-sw-in 180ms cubic-bezier(0.2, 0, 0, 1);
}
.md-sw-list {
max-height: 264px;
overflow-y: auto;
overscroll-behavior: contain;
scrollbar-width: thin;
}
.md-sw-item,
.md-sw-accent {
display: flex;
align-items: center;
gap: 10px;
padding: 11px 12px;
border: 0;
border-radius: 14px;
background: var(--pc-child-bg);
color: var(--pc-on-surface);
font-size: 14px;
font-weight: 500;
cursor: pointer;
white-space: nowrap;
user-select: none;
-webkit-user-select: none;
-webkit-tap-highlight-color: transparent;
transition:
  background-color 0.16s ease,
  color 0.16s ease;
}
.md-sw-item + .md-sw-item {
margin-top: 8px;
}
.md-sw-accent {
color: var(--pc-primary);
}
.md-sw-item:hover,
.md-sw-accent:hover {
background: var(--pc-surface-high);
}
.md-sw-item:active,
.md-sw-accent:active {
background: var(--pc-surface-highest);
}
.md-sw-item-on,
.md-sw-item-on:hover,
.md-sw-item-on:active {
background: var(--pc-primary-container);
color: var(--pc-on-primary-container);
}
.md-sw-ico {
flex: none;
width: 20px;
height: 20px;
display: inline-flex;
align-items: center;
justify-content: center;
}
.md-sw-ico svg {
display: block;
}
.md-sw-label {
flex: 1;
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
}
.md-sw-sub {
flex: none;
font-size: 11px;
font-weight: 400;
color: var(--pc-on-surface-var);
opacity: 0.62;
}
.md-sw-item-on .md-sw-sub {
color: inherit;
opacity: 0.75;
}
.md-sw-divider {
height: 1px;
border: 0;
background: var(--pc-surface-highest);
margin: 8px 4px;
}
.md-sw-del {
flex: none;
width: 32px;
height: 32px;
border: none;
border-radius: 10px;
background: transparent;
cursor: pointer;
color: var(--pc-on-surface-var);
display: flex;
align-items: center;
justify-content: center;
opacity: 0;
pointer-events: none;
-webkit-tap-highlight-color: transparent;
transition:
  opacity 0.16s ease,
  background-color 0.16s ease,
  color 0.16s ease;
}
.md-sw-item:hover .md-sw-del {
opacity: 1;
pointer-events: auto;
}
.md-sw-del:hover {
background: var(--pc-surface-high);
color: var(--pc-error);
opacity: 1;
pointer-events: auto;
}
.md-sw-del:active {
background: rgba(186, 26, 26, 0.14);
color: var(--pc-error);
opacity: 1;
pointer-events: auto;
}
@media (hover: none) {
.md-sw-del {
  opacity: 1;
  pointer-events: auto;
}
}

.md-about-ver {
font-size: 0.75rem;
font-weight: 400;
color: var(--muted);
margin-left: 8px;
}

/* Toggle switch */
.md-toggle {
width: 48px;
height: 28px;
border-radius: 999px;
background: var(--n3-surface-container-high);
border: 2px solid var(--pc-outline);
box-sizing: border-box;
flex-shrink: 0;
position: relative;
cursor: pointer;
transition:
  background 0.2s,
  border-color 0.2s;
}
.md-toggle::after {
content: '';
position: absolute;
top: 50%;
left: 4px;
width: 16px;
height: 16px;
border-radius: 50%;
background: var(--pc-outline);
transform: translateY(-50%);
transition:
  left 0.25s cubic-bezier(0.2, 0, 0, 1),
  width 0.25s cubic-bezier(0.2, 0, 0, 1),
  height 0.25s cubic-bezier(0.2, 0, 0, 1),
  background-color 0.2s;
}
.md-toggle-on {
background: var(--accent);
border-color: var(--accent);
}
.md-toggle-on::after {
left: 20px;
width: 22px;
height: 22px;
background: #fff;
}
html[data-theme='dark'] .md-toggle-on::after {
background: #0d1117;
}

/* Select dropdown — matches button style */
.md-select {
height: 34px;
padding: 0 26px 0 12px;
border: none;
border-radius: 17px;
font-size: 13px;
font-weight: 500;
cursor: pointer;
line-height: 34px;
background-color: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
flex-shrink: 0;
appearance: none;
-webkit-appearance: none;
background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24'%3E%3Cpath d='M7 10l5 5 5-5z' fill='%236f716f'/%3E%3C/svg%3E");
background-repeat: no-repeat;
background-position: right 8px center;
background-size: 9px 9px;
transition:
  transform 160ms ease,
  background-color 160ms ease;
}
.md-select::-webkit-calendar-picker-indicator {
opacity: 0;
width: 0;
height: 0;
}
.md-select:active {
transform: scale(0.95);
background-color: var(--n3-surface-container-high);
}
.md-select:focus {
outline: none;
}

/* ===== Bottom Navigation ===== */
.md-tabs {
position: absolute;
bottom: 0;
left: 0;
right: 0;
height: calc(var(--safe-bottom) + 76px);
display: grid;
grid-template-columns: repeat(4, 1fr);
padding: 6px 16px calc(var(--safe-bottom) + 8px);
overflow: hidden;
background:
  linear-gradient(180deg, rgba(252, 255, 255, 0.075), rgba(222, 244, 255, 0.018)), rgba(246, 252, 255, 0.04);
backdrop-filter: brightness(1.045) saturate(520%) contrast(1.03) blur(14px);
-webkit-backdrop-filter: brightness(1.045) saturate(520%) contrast(1.03) blur(14px);
border-top: 1px solid rgba(38, 56, 82, 0.07);
box-shadow:
  0 -5px 16px rgba(36, 52, 76, 0.038),
  inset 0 1px 0 rgba(255, 255, 255, 0.14);
z-index: 10;
}
.md-tabs::before {
content: '';
position: absolute;
inset: 0;
z-index: 0;
background:
  linear-gradient(180deg, transparent 66%, rgba(252, 252, 252, 0.96) 100%),
  linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(211, 239, 255, 0.015));
pointer-events: none;
}
.md-tabs > * {
position: relative;
z-index: 1;
}
html[data-theme='dark'] .md-tabs {
background: linear-gradient(180deg, rgba(10, 10, 10, 0.1), rgba(0, 0, 0, 0.02)), rgba(0, 0, 0, 0.06);
border-top-color: rgba(255, 255, 255, 0.085);
box-shadow:
  0 -5px 16px rgba(0, 0, 0, 0.34),
  inset 0 1px 0 rgba(255, 255, 255, 0.07);
}
html[data-theme='dark'] .md-tabs::before {
background:
  linear-gradient(180deg, transparent 66%, #000 100%),
  linear-gradient(180deg, rgba(255, 255, 255, 0.025), rgba(255, 255, 255, 0.008));
}
.md-tab {
display: flex;
flex-direction: column;
align-items: center;
justify-content: flex-start;
gap: 4px;
min-width: 0;
padding: 4px 0;
border-radius: 0;
background: transparent;
border: none;
color: var(--n3-on-surface-var);
cursor: pointer;
font-size: 12px;
font-weight: 500;
transition:
  color 180ms ease,
  transform 120ms ease;
}
.md-tab:active {
transform: scale(0.96);
}
.md-tab-active {
color: var(--n3-primary);
background: transparent;
box-shadow: none;
}
.md-tab-icon {
display: grid;
place-items: center;
width: 56px;
height: 32px;
border-radius: 16px;
transition:
  background-color 180ms ease,
  color 180ms ease;
}
.md-tab-active .md-tab-icon {
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
}
.md-tab-icon svg {
width: 22px;
height: 22px;
}
.md-tab-label {
font-size: 12px;
line-height: 16px;
font-weight: 500;
white-space: nowrap;
overflow: hidden;
text-overflow: ellipsis;
max-width: 100%;
}

@keyframes spin {
from {
  transform: rotate(0deg);
}
to {
  transform: rotate(360deg);
}
}
.animate-spin {
animation: spin 1s linear infinite;
}

/* Snackbar */
.md-snackbar {
position: fixed;
bottom: calc(var(--safe-bottom) + 80px);
left: 50%;
transform: translateX(-50%);
display: flex;
align-items: center;
gap: 9px;
padding: 10px 18px;
border-radius: 999px;
font-size: 0.84rem;
font-weight: 600;
background: var(--ink);
color: var(--bg);
box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
z-index: 999;
animation: md-snack-in 0.25s ease-out;
width: max-content;
max-width: min(88vw, 560px);
}
.md-snack-message {
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
white-space: nowrap;
}
.md-snack-indicator {
width: 8px;
height: 8px;
border-radius: 50%;
flex: 0 0 auto;
background: currentColor;
opacity: 0.82;
}
.md-snack-progress .md-snack-indicator {
animation: md-snack-pulse 1.1s ease-in-out infinite;
}
.md-snack-success {
background: #18794e;
color: #fff;
}
.md-snack-error {
background: #b3261e;
color: #fff;
}
.md-snack-info,
.md-snack-progress {
background: var(--ink);
color: var(--bg);
}
@keyframes md-snack-pulse {
0%,
100% {
  transform: scale(0.8);
  opacity: 0.55;
}
50% {
  transform: scale(1.2);
  opacity: 1;
}
}
@keyframes md-snack-in {
from {
  opacity: 0;
  transform: translateX(-50%) translateY(12px);
}
to {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
}

/* Traffic speed chart */
.md-traffic-card {
--panel: var(--panel-strong);
--muted: var(--n3-on-surface-var);
padding: 16px;
margin-top: 6px;
margin-bottom: 16px;
cursor: default;
}
/* Dark mode: list-style cards share the network list item surface */
html[data-theme='dark'] .md-settings-card,
html[data-theme='dark'] .md-traffic-card {
background: var(--n3-surface);
}
.md-traffic-hdr {
display: flex;
align-items: center;
justify-content: space-between;
gap: 12px;
font-size: 12px;
font-weight: 600;
margin-bottom: 6px;
}
.md-traffic-label {
display: inline-flex;
align-items: center;
margin: 0;
white-space: nowrap;
}
.md-traffic-total,
.md-traffic-current {
display: flex;
align-items: center;
gap: 12px;
font-size: 12px;
font-weight: 600;
flex-shrink: 0;
}
.md-traffic-total {
text-align: left;
}
.md-traffic-current {
justify-content: flex-end;
}
.md-traffic-up-sub {
color: var(--green);
font-size: 0.7rem;
}
.md-traffic-down-sub {
color: var(--accent);
font-size: 0.7rem;
}

/* Network peer / server cards: n3 list layout, no hover state. */
.net-peer-card {
margin-bottom: 12px;
overflow: hidden;
border: 0;
border-radius: 24px;
background: var(--n3-surface);
box-shadow: var(--md-shadow);
cursor: pointer;
transition:
  background-color 0.3s,
  border-color 0.3s,
  box-shadow 0.3s;
}
.net-peer-card:focus-visible {
outline: 2px solid var(--n3-primary);
outline-offset: 2px;
}
.net-peer-main {
display: flex;
align-items: center;
gap: 12px;
padding: 12px 14px;
}
.net-peer-avatar {
display: grid;
place-items: center;
width: 40px;
height: 40px;
flex: none;
border-radius: 12px;
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}
.net-peer-body {
display: flex;
flex: 1;
flex-direction: column;
gap: 4px;
min-width: 0;
}
.net-peer-row {
display: flex;
align-items: center;
justify-content: space-between;
gap: 12px;
min-width: 0;
}
.net-peer-row-bottom {
align-items: center;
}
.net-peer-title {
display: flex;
align-items: baseline;
gap: 4px;
flex: 1;
min-width: 0;
}
.net-peer-dot {
flex: none;
color: var(--n3-on-surface-var);
font-size: 12px;
line-height: 16px;
opacity: 0.6;
}
.net-peer-name {
flex: 0 1 auto;
min-width: 0;
overflow: hidden;
font-size: 15px;
line-height: 22px;
font-weight: 500;
text-overflow: ellipsis;
white-space: nowrap;
}
.net-peer-ping {
flex: none;
color: var(--n3-primary);
font-size: 12px;
line-height: 16px;
font-weight: 500;
font-variant-numeric: tabular-nums;
white-space: nowrap;
}
.net-peer-ping-muted {
color: var(--n3-on-surface-var);
}
.net-peer-ip {
flex: none;
color: var(--n3-on-surface-var);
font-size: 12px;
line-height: 16px;
font-variant-numeric: tabular-nums;
white-space: nowrap;
}
.net-peer-left {
display: flex;
align-items: center;
gap: 8px;
flex: 1;
min-width: 0;
}
.net-peer-left .md-chip {
height: 24px;
padding: 0 8px;
font-size: 11px;
}
.net-peer-left .md-chip-proto {
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
}

.net-peer-left .md-chip-prefix {
background: #eaddff;
color: #21005d;
}
html[data-theme='dark'] .net-peer-left .md-chip-prefix {
background: #4d3b78;
color: #eaddff;
}
.net-peer-row-bottom > .md-rt {
height: 24px;
padding: 0 8px;
font-size: 11px;
}
.net-peer-expand {
display: grid;
grid-template-rows: 0fr;
transition: grid-template-rows 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.net-peer-card-open .net-peer-expand {
grid-template-rows: 1fr;
}
.net-peer-expand-inner {
min-height: 0;
overflow: hidden;
}
.net-peer-info {
display: flex;
flex-wrap: wrap;
gap: 8px;
margin: 0 14px 12px;
padding-top: 10px;
border-top: 1px solid var(--n3-outline-variant);
opacity: 0;
transform: translateY(-4px);
transition:
  opacity 0.25s ease,
  transform 0.35s cubic-bezier(0.2, 0, 0, 1);
}
.net-peer-card-open .net-peer-info {
opacity: 1;
transform: none;
}
.net-peer-info span {
display: inline-flex;
align-items: center;
min-width: 0;
height: 28px;
padding: 0 12px;
border-radius: 8px;
background: var(--n3-secondary-container);
color: var(--n3-on-surface-var);
font-size: 12px;
}
.net-peer-info b {
max-width: 100%;
margin-left: 6px;
overflow: hidden;
color: var(--ink);
font-weight: 500;
text-overflow: ellipsis;
white-space: nowrap;
}

.net-peer-info .net-flow-up {
background: var(--n3-good-container);
}
.net-peer-info .net-flow-down {
background: var(--n3-primary-container);
}
/* Parent-child hierarchy: parent remains primary, children form an indented tree workspace */
.md-device-group {
position: relative;
margin-bottom: 12px;
}
.md-device-parent {
position: relative;
z-index: 1;
margin-bottom: 0;
}
.md-device-group-open > .md-device-parent {
border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
box-shadow:
  var(--md-shadow),
  inset 0 0 0 1px color-mix(in srgb, var(--accent) 12%, transparent);
}
.md-device-children {
position: relative;
margin: 0 0 2px 18px;
padding: 0 0 0 20px;
}
.md-device-children::before {
content: '';
position: absolute;
left: 5px;
top: -8px;
height: 32px;
width: 2px;
border-radius: 999px;
background: color-mix(in srgb, var(--accent) 38%, transparent);
}
.md-stats-card {
padding: 12px 16px;
margin-bottom: 8px;
cursor: default;
position: relative;
border: 1px solid var(--line);
border-radius: 16px;
background: color-mix(in srgb, var(--panel-strong) 76%, transparent);
box-shadow: none;
}
.md-device-children > .md-stats-card::before {
content: '';
position: absolute;
left: -15px;
top: 24px;
width: 15px;
border-top: 2px solid color-mix(in srgb, var(--accent) 30%, transparent);
border-radius: 999px;
}
.md-device-children > .md-stats-card:not(:last-child)::after {
content: '';
position: absolute;
left: -15px;
top: 24px;
height: calc(100% + 8px);
width: 2px;
border-radius: 999px;
background: color-mix(in srgb, var(--accent) 26%, transparent);
}
.md-device-children > .md-stats-card:last-of-type {
margin-bottom: 6px;
}
.md-stats-loading-card {
padding: 8px 16px;
}
.md-stats-info-card {
padding: 10px 16px;
}
.md-stats-info {
font-size: 0.68rem;
color: var(--muted);
opacity: 0.85;
overflow: hidden;
text-overflow: ellipsis;
white-space: nowrap;
}
.md-stats-loading {
display: flex;
align-items: center;
justify-content: center;
gap: 8px;
padding: 16px 0;
color: var(--muted);
font-size: 0.82rem;
}
.md-stats-collapse {
display: flex;
align-items: center;
justify-content: center;
gap: 4px;
margin-top: -2px;
margin-bottom: 2px;
padding: 2px 0;
color: var(--muted);
font-size: 0.75rem;
font-weight: 600;
cursor: pointer;
transition: color 0.2s;
}
.md-stats-collapse:active {
color: var(--accent);
}
.md-stats-hdr {
display: flex;
align-items: baseline;
flex-wrap: wrap;
gap: 4px 8px;
margin-bottom: 2px;
}
.md-stats-legends {
margin-left: auto;
display: flex;
flex-wrap: wrap;
justify-content: flex-end;
gap: 2px 10px;
}
.md-stats-label {
font-size: 0.76rem;
font-weight: 700;
color: var(--ink);
overflow: hidden;
text-overflow: ellipsis;
white-space: nowrap;
}
.md-stats-svg {
width: 100%;
height: 90px;
display: block;
}
.md-stats-chart-wrap {
position: relative;
}
.md-stats-legend {
font-size: 0.68rem;
font-weight: 600;
flex-shrink: 0;
}
.md-disk-total,
.md-part-row {
position: relative;
height: 20px;
border-radius: 6px;
background: rgba(127, 127, 127, 0.06);
overflow: hidden;
margin: 2px 0;
display: flex;
align-items: center;
padding: 0 6px;
}
.md-part-fill-bg {
position: absolute;
left: 0;
top: 0;
height: 100%;
border-radius: 6px;
background: var(--accent);
transition: width 0.3s;
opacity: 0.22;
}
.md-disk-total-usage,
.md-part-usage {
position: relative;
z-index: 1;
font-size: 0.64rem;
color: var(--ink);
flex-shrink: 0;
margin-left: auto;
opacity: 0.7;
}
.md-part-label {
position: relative;
z-index: 1;
font-size: 0.68rem;
color: var(--muted);
flex-shrink: 0;
}

/* LuCI iframe */
.luci-iframe {
width: 100%;
height: 100%;
border: none;
}

/* Settings action buttons (tonal-btn style) */
.md-settings-btn {
display: inline-flex;
align-items: center;
justify-content: center;
gap: 8px;
height: 40px;
padding: 0 18px;
border: none;
border-radius: 20px;
font-size: 14px;
font-weight: 500;
cursor: pointer;
flex-shrink: 0;
transition:
  transform 120ms ease,
  background-color 200ms ease,
  color 200ms ease;
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}
.md-settings-btn svg {
width: 20px;
height: 20px;
flex-shrink: 0;
}
.md-hdr .md-settings-btn {
height: 34px;
padding: 0 12px;
gap: 6px;
font-size: 0.78rem;
font-weight: 500;
border-radius: 17px;
}
.md-hdr .md-settings-btn svg {
width: 16px;
height: 16px;
}
.md-refresh-icon {
display: inline-block;
}
.md-settings-btn:hover:not(:disabled) {
transform: scale(1.02);
}
.md-settings-btn:active:not(:disabled) {
transform: scale(0.95);
}
.md-settings-btn:disabled {
opacity: 0.4;
cursor: default;
}
.md-settings-btn-export,
.md-settings-btn-green {
background: var(--n3-good-container);
color: var(--n3-on-good-container);
}
.md-settings-btn-primary {
background: var(--n3-primary-container);
color: var(--n3-on-primary-container);
}
.md-settings-btn-white {
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}
.md-settings-btn-red {
background: var(--n3-error-container);
color: var(--n3-on-error-container);
}
/* Compact tonal buttons inside hero cards and settings rows */
.md-hero .md-settings-btn,
.md-settings-card .md-settings-btn {
height: 34px;
padding: 0 12px;
gap: 6px;
border-radius: 17px;
font-size: 13px;
}
.md-hero .md-settings-btn svg,
.md-settings-card .md-settings-btn svg {
width: 16px;
height: 16px;
}

/* ==================== Help dialog: chips + accordions ==================== */

/* Help / About dialog content */
.md-about-dlg .md-help-section + .md-help-section {
border-top: none;
}
.md-about-links {
display: flex;
flex-wrap: wrap;
gap: 8px;
margin: 10px 0 2px;
}
.md-about-links .md-help-link {
margin-bottom: 0;
}
/* long blocks (command catalogue, task script) scroll instead of growing */

/* Symbol icon (settings items, list items) */
.md-symbol {
display: grid;
place-items: center;
width: 46px;
height: 46px;
border-radius: 16px;
background: var(--tint, var(--accent-soft));
color: var(--tone, var(--accent));
flex-shrink: 0;
}
.md-symbol svg {
width: 22px;
height: 22px;
stroke-width: 2.15;
}
.md-settings-card .md-symbol {
width: 40px;
height: 40px;
border-radius: 14px;
}
.md-settings-card .md-symbol svg {
width: 18px;
height: 18px;
}
.md-settings-card .md-name {
font-size: 16px;
line-height: 24px;
font-weight: 400;
}
/* Label stack (right-aligned meta info) — bordered label style */
.md-label-stack {
display: grid;
gap: 2px;
justify-items: end;
flex-shrink: 0;
padding: 4px 10px;
border-radius: 8px;
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}
.md-label-stack b {
color: currentColor;
font-size: 11px;
line-height: 14px;
font-weight: 500;
}
.md-label-stack span {
color: currentColor;
font-size: 10px;
line-height: 12px;
opacity: 0.72;
}

/* Hero card (top of each tab) */
.md-hero {
display: flex;
flex-direction: column;
gap: 12px;
padding: 20px;
margin-bottom: 16px;
border: 0;
border-radius: 28px;
box-shadow: var(--md-shadow);
background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b));
cursor: default;
}
/* Per-tab hero tints: 电脑=粉, 组网=绿, 设置=蓝 */
.md-hero-purple {
background: linear-gradient(135deg, var(--n3-hero-pink-a), var(--n3-hero-pink-b)) !important;
}
.md-hero-blue {
background: linear-gradient(135deg, var(--n3-hero-blue-a), var(--n3-hero-blue-b)) !important;
}
.md-hero-title {
margin: 0;
font-size: 20px;
font-weight: 500;
line-height: 28px;
flex: 1;
min-width: 0;
word-break: break-word;
}
.md-hero-text {
margin-top: 4px;
color: var(--n3-on-surface-var);
font-size: 13px;
line-height: 20px;
font-weight: 400;
}
.md-hero-metrics {
display: grid;
grid-template-columns: repeat(3, 1fr);
gap: 10px;
}
.md-hero-metric {
padding: 10px 14px 8px;
border-radius: 16px;
border: 0;
background: var(--n3-surface);
box-shadow: none;
}
.md-hero-mv {
font-size: 15px;
font-weight: 500;
line-height: 22px;
letter-spacing: 0.15px;
font-variant-numeric: tabular-nums;
}
.md-hero-ml {
margin-top: 2px;
color: var(--n3-on-surface-var);
font-size: 12px;
line-height: 16px;
font-weight: 400;
}

/* ===== n2 computer list ===== */
.pc-page {
color: var(--pc-on-surface);
background: var(--pc-bg);
}

.pc-page .md-scroll-content {
width: 100%;
padding-right: 16px;
padding-left: 16px;
}

.pc-empty-state {
display: flex;
min-height: min(52vh, 420px);
align-items: center;
justify-content: center;
color: var(--pc-on-surface-var);
}
/* Vertically center the empty state within the viewport when no PCs exist */
.pc-page .md-scroll-content.pc-content-center {
display: flex;
flex-direction: column;
justify-content: center;
box-sizing: border-box;
min-height: 100dvh;
}

/* Unified Material You empty state for PC / Router / Network tabs */
.md-empty {
display: flex;
flex-direction: column;
align-items: center;
justify-content: center;
gap: 16px;
padding: 24px;
text-align: center;
}
.md-iframe-area .md-empty {
height: 100%;
}
.md-empty-ico {
display: grid;
place-items: center;
width: 80px;
height: 80px;
flex: none;
border-radius: 24px;
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
}
.md-empty-text {
font-size: 15px;
line-height: 22px;
font-weight: 500;
color: var(--n3-on-surface-var);
}

.pc-head.sl {
position: relative;
overflow: hidden;
isolation: isolate;
}

.pc-list-head {
display: flex;
align-items: center;
justify-content: space-between;
gap: 12px;
padding: 2px 8px 12px;
color: var(--pc-on-surface-var);
}

.pc-list-head h2 {
margin: 0;
color: var(--pc-primary);
font-size: 14px;
font-weight: 500;
letter-spacing: 0.1px;
}

.pc-card {
--card-i: var(--pc-i, 0);
position: relative;
margin-bottom: 12px;
overflow: hidden;
border-radius: 24px;
background: var(--pc-card-bg);
box-shadow: var(--md-shadow);
transition:
  background-color 0.3s,
  box-shadow 0.3s,
  opacity 0.3s;
}

@keyframes pc-card-in {
from {
  opacity: 0;
  transform: translateY(14px);
}
to {
  transform: translateY(0);
}
}

html[data-theme='dark'] .pc-card {
background: var(--pc-card-bg);
box-shadow: var(--md-shadow);
}

.pc-card-open {
background: var(--pc-card-open-bg);
}

/* 展开时：head 让出 8px，交给面板的 padding-top（见 .pc-panel / .pc-cmd-panel）。
 IP 与展开内容之间的视觉间距仍是 6 + 8 = 14px 不变，但 .pc-body 的裁切线上移了 8px，
 面板挂载动画 translateY(-8px) 的那 8px 落进这段空白里，不再被裁成平切硬边 */
.pc-card-open .pc-head {
padding-bottom: 6px;
}

.pc-card-dim {
opacity: 0.55;
}
.pc-head {
display: flex;
gap: 6px 12px;
align-items: center;
min-width: 0;
padding: 14px 16px;
transition: padding-bottom 0.36s cubic-bezier(0.2, 0, 0, 1);
border-radius: 24px 24px 12px 12px;
cursor: pointer;
user-select: none;
-webkit-user-select: none;
}
.pc-seg {
display: inline-flex;
flex: none;
gap: 2px;
align-items: center;
padding: 3px;
border-radius: 12px;
background: var(--pc-surface-low);
}

.pc-seg-btn {
position: relative;
display: inline-flex;
align-items: center;
justify-content: center;
gap: 6px;
min-width: 40px;
height: 36px;
padding: 0 10px;
border: 0;
border-radius: 10px;
background: transparent;
color: var(--pc-on-surface-var);
font-size: 13px;
font-weight: 500;
line-height: 1;
cursor: pointer;
transition:
  background 0.2s ease,
  color 0.2s ease,
  box-shadow 0.2s ease;
-webkit-tap-highlight-color: transparent;
}

.pc-seg-btn svg {
flex: none;
}

.pc-seg-btn:disabled {
opacity: 0.42;
cursor: default;
}

.pc-seg-on {
background: var(--pc-primary-container);
color: var(--pc-on-primary-container);
box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.pc-seg-spin {
animation: pc-rotate 0.9s linear infinite;
}

@keyframes pc-rotate {
to {
  transform: rotate(360deg);
}
}

.pc-cmd-panel {
padding: 8px 10px 14px;
animation: pc-panel-in 0.3s cubic-bezier(0.2, 0, 0, 1) both;
}

.pc-cmd-head {
font-size: 12px;
font-weight: 600;
letter-spacing: 0.02em;
color: var(--pc-on-surface-var);
opacity: 0.8;
padding: 0 8px 6px;
}

.pc-cmd-note {
font-size: 12px;
color: var(--pc-on-surface-var);
opacity: 0.7;
padding: 8px;
}

.pc-cmd-row {
display: flex;
align-items: center;
gap: 10px;
width: 100%;
padding: 11px 12px;
border: 0;
border-radius: 14px;
background: var(--pc-child-bg);
color: var(--pc-on-surface);
text-align: start;
cursor: pointer;
}

.pc-cmd-row + .pc-cmd-row {
margin-top: 8px;
}

.pc-cmd-row:hover:not(:disabled) {
background: var(--pc-surface-high);
}

.pc-cmd-row:disabled {
opacity: 0.45;
cursor: default;
}

.pc-cmd-icon {
display: grid;
place-items: center;
width: 34px;
height: 34px;
flex: none;
border-radius: 10px;
background: var(--pc-child-icon-bg);
color: var(--pc-primary);
}

.pc-cmd-text {
display: flex;
flex-direction: column;
gap: 1px;
min-width: 0;
}

.pc-cmd-icon svg {
width: 18px;
height: 18px;
}

.pc-cmd-name {
font-size: 14px;
font-weight: 500;
overflow: hidden;
text-overflow: ellipsis;
white-space: nowrap;
}

.pc-cmd-text small {
font-size: 11px;
color: var(--pc-on-surface-var);
opacity: 0.62;
line-height: 14px;
display: -webkit-box;
-webkit-line-clamp: 2;
-webkit-box-orient: vertical;
overflow: hidden;
white-space: normal;
overflow-wrap: anywhere;
}

.pc-cmd-foot {
display: flex;
flex-wrap: wrap;
gap: 8px;
align-items: center;
margin-top: 12px;
justify-content: flex-start;
}

/* 命令面板底部：会话 · 后台 · 编辑（图标+文字）+ 收起（仅图标），整组不拉通 */
.pc-foot-seg {
flex: 0 0 auto;
}

.pc-foot-seg .pc-seg-btn {
flex: 0 0 auto;
}

/* 该组需要 hover（顶部三段按钮按需求保持无 hover） */
.pc-foot-seg .pc-seg-btn:hover:not(:disabled) {
background: var(--pc-surface-highest);
}

/* 窄屏也不隐藏文字 */
@media (max-width: 420px) {
.pc-foot-seg .pc-seg-label {
  display: inline;
}
}





.pc-collapse-row {
display: flex;
justify-content: center;
padding: 12px 0 0;
}

.pc-collapse-btn {
padding: 0 8px;
}

.pc-side {
display: flex;
flex: none;
gap: 8px;
align-items: center;
}

/* 开机：与三段按钮同形态，绿色（浅底 + 绿字，Material You 容器色） */
.pc-seg-wake {
background: var(--pw-on-bg);
color: var(--pw-on-fg);
}

/* 关机：红色（浅底 + 红字） */
.pc-seg-shut {
background: color-mix(in srgb, var(--pc-error) 12%, transparent);
color: var(--pc-error);
}


/* 跟手悬浮的拖动行（半透明） */
.pc-mgr-lift {
position: relative;
z-index: 3;
opacity: 0.5;
box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
background: var(--pc-card-bg);
will-change: transform;
}

/* 拖动中原位置的占位框：与原始行等高，M3 虚线描边风格 */

/* 拖动时目标槽位亮起的插入指示线 */


/* 拖动中悬停在翻页箭头上的亮起态 */

.pc-pager-btn-hot {
background: var(--accent-soft);
box-shadow: inset 0 0 0 2px var(--accent);
color: var(--accent);
transform: scale(1.12);
}

/* 名称与 IP 上下两行（在线状态改为左侧图标着色，无边框） */
.pc-avatar {
display: grid;
place-items: center;
width: 40px;
height: 40px;
flex: none;
border-radius: 12px;
background: var(--n3-secondary-container);
color: var(--n3-on-secondary-container);
transition:
  background-color 0.3s,
  color 0.3s;
}

.pc-avatar-online {
background: var(--n3-good-container);
color: var(--n3-good);
}

.pc-title {
display: flex;
flex: 1 1 auto;
flex-direction: column;
gap: 2px;
min-width: 0;
}

/* 在线（可控）：名称前绿色圆点，替代右侧状态标签；圆点始终占位，避免不同状态卡片的名称起始位置错位 */
.pc-dot {
width: 8px;
height: 8px;
flex: none;
border-radius: 50%;
background: transparent;
transition: background-color 0.3s;
}

.pc-dot-on {
background: var(--pc-good);
}

.pc-name {
margin: 0;
overflow: hidden;
color: var(--pc-on-surface);
font-size: 16px;
font-weight: 500;
line-height: 24px;
letter-spacing: 0.15px;
text-overflow: ellipsis;
white-space: nowrap;
}

.pc-meta {
display: flex;
gap: 8px;
min-width: 0;
overflow: hidden;
color: var(--pc-on-surface-var);
font-size: 13px;
white-space: nowrap;
}

.pc-ip {
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
}

.pc-os {
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
}

.pc-os::before {
content: '·';
margin-right: 8px;
}

.pc-status {
display: inline-flex;
flex: none;
gap: 6px;
align-items: center;
min-width: 0;
max-width: 100%;
height: 32px;
min-height: 32px;
max-height: 32px;
box-sizing: border-box;
overflow: hidden;
padding: 0 12px;
border: 0;
border-radius: 8px;
background: var(--n3-secondary-container);
color: var(--pc-on-surface-var);
font-size: 13px;
font-weight: 500;
line-height: 20px;
white-space: nowrap;
}

.pc-status > span:last-child {
min-width: 0;
overflow: hidden;
text-overflow: ellipsis;
}

.pc-status-dot {
width: 8px;
height: 8px;
flex: none;
border-radius: 50%;
background: var(--pc-off);
}

.pc-status-checking .pc-status-dot,
.pc-status-routerOffline .pc-status-dot {
background: var(--pc-off);
animation: pc-pulse 1.2s ease-in-out infinite;
}

.pc-status-waking .pc-status-dot,
.pc-status-shutting .pc-status-dot {
width: 10px;
height: 10px;
border: 2px solid var(--pc-warn);
border-right-color: transparent;
background: transparent;
animation: pc-spin 0.9s linear infinite;
}

/* 鉴权失败：agent 应答了但 token 不一致，机器其实是活的 */
.pc-status-authError {
background: var(--pw-off-bg);
color: var(--pw-off-fg);
}

.pc-status-authError .pc-status-dot {
background: var(--pc-error);
}

@keyframes pc-spin {
to {
  transform: rotate(360deg);
}
}

@keyframes pc-pulse {
50% {
  opacity: 0.35;
  transform: scale(0.82);
}
}



.pc-power:disabled {
background: transparent;
color: var(--pc-on-surface-var);
box-shadow: inset 0 0 0 1px var(--n3-outline-variant);
}

/* 高度过渡由 animatePcBody 写入内联样式，样式表只给两个静止端点 */
.pc-body {
overflow: hidden;
height: 0;
}

.pc-body-open {
height: auto;
}

.pc-body-inner {
min-height: 0;
}

@keyframes pc-panel-in {
from {
  opacity: 0;
  transform: translateY(-8px);
}
to {
  opacity: 1;
  transform: none;
}
}

.pc-panel {
position: relative;
padding: 8px 20px 14px;
animation: pc-panel-in 0.3s cubic-bezier(0.2, 0, 0, 1) both;
}

/* 收起时面板内容跟随包裹层一起淡出 */
.pc-body.pc-body-closing .pc-panel {
opacity: 0;
}

.pc-info {
display: flex;
flex-wrap: wrap;
gap: 8px;
margin: 0 0 12px;
}

.pc-info span {
display: inline-flex;
align-items: center;
min-width: 0;
height: 28px;
padding: 0 12px;
border-radius: 8px;
background: var(--pc-surface-high);
color: var(--pc-on-surface-var);
font-size: 12px;
}

.pc-info b {
max-width: 220px;
margin-left: 6px;
overflow: hidden;
color: var(--pc-on-surface);
font-weight: 500;
text-overflow: ellipsis;
white-space: nowrap;
}

.pc-offline-state,
.pc-loading-state,
.pc-error-state,
.pc-command-empty {
display: flex;
flex-direction: column;
align-items: center;
justify-content: center;
gap: 12px;
min-height: 150px;
padding: 28px 16px;
border-radius: 16px;
background: var(--pc-child-bg);
color: var(--pc-on-surface-var);
text-align: center;
}

.pc-offline-state p,
.pc-error-state p,
.pc-command-empty p {
margin: 0;
}

.pc-loading-state {
min-height: 96px;
flex-direction: row;
}

.pc-busy-spinner {
color: var(--pc-primary);
animation: pc-spin 0.9s linear infinite;
}

.pc-error-state {
color: var(--pc-error);
}

html[data-theme='dark'] .pc-error-state {
color: var(--pc-error);
}

.pc-inline-error {
display: flex;
grid-column: 1 / -1;
align-items: center;
justify-content: space-between;
gap: 12px;
padding: 10px 12px;
border: 1px solid color-mix(in srgb, var(--pc-error) 28%, transparent);
border-radius: 12px;
background: color-mix(in srgb, var(--pc-error) 8%, var(--pc-surface-lowest));
color: var(--pc-error);
font-size: 12px;
overflow-wrap: anywhere;
}

.pc-inline-error .pc-tonal-btn {
min-height: 32px;
flex: none;
padding: 0 12px;
font-size: 12px;
}





.pc-metrics {
display: grid;
grid-template-columns: repeat(2, minmax(0, 1fr));
gap: 12px;
}

.pc-metric {
--panel: var(--pc-child-bg);
--muted: var(--pc-on-surface-var);
--chart-grid: var(--pc-grid);
min-width: 0;
padding: 16px 16px 12px;
border-radius: 16px;
background: var(--pc-child-bg);
transition: background-color 0.3s;
}

html[data-theme='dark'] .pc-metric {
background: var(--pc-child-bg);
}

.pc-metric-head {
display: flex;
align-items: center;
gap: 12px;
min-width: 0;
}

.pc-metric-head + .computer-chart {
margin-top: 12px;
}

.pc-metric-icon {
display: grid;
place-items: center;
width: 36px;
height: 36px;
flex: none;
border-radius: 12px;
background: var(--pc-child-icon-bg);
color: var(--pc-on-surface-var);
}

.pc-metric-name {
flex: 1;
min-width: 0;
}

.pc-metric-label {
color: var(--pc-on-surface);
font-size: 14px;
font-weight: 500;
}

.pc-metric-spec {
overflow: hidden;
color: var(--pc-on-surface-var);
font-size: 12px;
line-height: 16px;
text-overflow: ellipsis;
white-space: nowrap;
}

.pc-metric-value {
flex: none;
color: var(--pc-on-surface);
font-size: 28px;
font-weight: 400;
line-height: 36px;
font-variant-numeric: tabular-nums;
white-space: nowrap;
}

.pc-metric-value small {
margin-left: 2px;
color: var(--pc-on-surface-var);
font-size: 14px;
}

.pc-metric-sub {
display: flex;
flex-wrap: wrap;
align-items: center;
gap: 6px 16px;
min-height: 20px;
margin: 8px 0;
color: var(--pc-on-surface-var);
font-size: 12px;
font-variant-numeric: tabular-nums;
}

.pc-metric-sub b {
color: var(--pc-on-surface);
font-weight: 500;
}

.pc-disk-sub {
gap: 6px 10px;
}

.pc-usage-bar {
display: block;
flex: 1 1 100%;
height: 8px;
overflow: hidden;
border-radius: 4px;
background: var(--pc-surface-highest);
}

.pc-usage-bar i {
display: block;
height: 100%;
border-radius: 4px;
background: var(--pc-series-1);
}

.pc-key {
display: inline-flex;
align-items: center;
gap: 6px;
}

.pc-key::before {
width: 12px;
height: 2px;
border-radius: 1px;
background: var(--pc-key);
content: '';
}

.pc-partitions {
display: grid;
gap: 4px;
margin-top: 8px;
}

.pc-partition {
display: grid;
grid-template-columns: minmax(48px, auto) minmax(60px, 1fr) auto;
align-items: center;
gap: 8px;
color: var(--pc-on-surface-var);
font-size: 11px;
}

.pc-debug-info {
margin: 12px 0 0;
grid-column: 1 / -1;
overflow: hidden;
padding: 10px 12px;
border-radius: 10px;
background: var(--pc-surface-high);
color: var(--pc-on-surface-var);
font-family: monospace;
font-size: 11px;
text-overflow: ellipsis;
white-space: nowrap;
}


/* Command text in the manager list: at most two lines. */













/* Shared page-entry animation: replays whenever a tab becomes active. */
.md-page.page-active .md-hero,
.md-page.page-active .md-hero-metric,
.md-page.page-active .md-settings-card,
.md-page.page-active .md-traffic-card,
.md-page.page-active .net-peer-card,
.md-page.page-active .md-empty,
.md-page.page-active .pc-card {
animation: pc-card-in 0.35s ease-out both;
animation-delay: calc(var(--card-i, 0) * 60ms);
}

.md-page.page-active .md-hero {
--card-i: 0;
}
.md-page.page-active .md-hero-metric:nth-child(2) {
--card-i: 1;
}
.md-page.page-active .md-hero-metric:nth-child(3) {
--card-i: 2;
}
.md-page.page-active .md-hero-metric:nth-child(4) {
--card-i: 3;
}
.md-page.page-active .md-settings-card:nth-child(2) {
--card-i: 1;
}
.md-page.page-active .md-settings-card:nth-child(3) {
--card-i: 2;
}
.md-page.page-active .md-settings-card:nth-child(4) {
--card-i: 3;
}
.md-page.page-active .md-settings-card:nth-child(5) {
--card-i: 4;
}
.md-page.page-active .md-settings-card:nth-child(6) {
--card-i: 5;
}
.md-page.page-active .md-settings-card:nth-child(7) {
--card-i: 6;
}
.md-page.page-active .md-settings-card:nth-child(8) {
--card-i: 7;
}
.md-page.page-active .md-settings-card:nth-child(9) {
--card-i: 8;
}
.md-page.page-active .md-traffic-card {
--card-i: 1;
}

@media (max-width: 720px) {
.pc-metrics {
  grid-template-columns: minmax(0, 1fr);
}
}

@media (max-width: 600px) {
.pc-page .md-scroll-content {
  padding-right: 12px;
  padding-left: 12px;
}

.pc-list-head {
  padding: 0 4px 8px;
}

.pc-head {
  gap: 4px 12px;
  padding: 14px 12px;
}

.pc-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
}
.pc-status {
  padding: 0 8px;
  font-size: 11px;
}

.pc-os {
  display: none;
}

.pc-panel {
  padding: 8px 12px 14px;
}

.pc-info b {
  max-width: 150px;
}

.pc-metric {
  padding: 14px 12px 10px;
}

.pc-metric-value {
  font-size: 24px;
  line-height: 32px;
}

.pc-metric-icon {
  width: 32px;
  height: 32px;
}

.pc-metric-head {
  gap: 8px;
}

.net-peer-main {
  gap: 10px;
  padding: 14px;
}

.net-peer-name {
  font-size: 15px;
}

.net-peer-left {
  gap: 6px;
}
}

@media (max-width: 420px) {
.pc-head {
  gap: 4px 12px;
}

.pc-seg-label {
  display: none;
}

.pc-seg-btn {
  padding: 9px 11px;
}

.pc-icon-btn {
  width: 36px;
  height: 36px;
  border-radius: 18px;
}

.pc-name {
  font-size: 15px;
}

.pc-meta {
  font-size: 12px;
}

.pc-metric-value {
  font-size: 21px;
  line-height: 28px;
}

.pc-info span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
}

@media (prefers-reduced-motion: reduce) {.pc-card,.md-page.page-active .md-hero,.md-page.page-active .md-hero-metric,.md-page.page-active .md-settings-card,.md-page.page-active .md-traffic-card,.md-page.page-active .net-peer-card,.net-peer-expand,.net-peer-info,.pc-head,.pc-body,.pc-panel,.pc-cmd-panel,.pc-status-dot{
  transition: none !important;
  animation: none !important;
}
}

/* ==================== Remote command execution ==================== */






/* 面板拖拽进行中：抑制文字选区，桌面端不会把下拉变成划选文本 */









/* ==================== exec flow drawer ==================== */
/* 段内内容超高时按钮行吸底，避免“执行 / 取消 / 复制”被滚出可视区 */
.exec-flow-pane > .cmd-confirm-actions,
.exec-step.done .exec-step-icon,
.exec-step.done .exec-step-check,

/* session checkbox in command manager */
.pc-mode-row {
display: flex;
align-items: center;
gap: 8px;
flex-wrap: wrap;
}
/* hint under a form field: lighter and smaller, like a subtitle */

.md-sheet-field {
overflow: hidden;
border-radius: 16px;
background: var(--pc-surface-lowest);
}
.md-sheet-textarea {
display: block;
width: 100%;
min-height: 120px;
border: none;
border-radius: 0;
padding: 14px;
background: transparent;
color: var(--pc-on-surface);
font-family: 'Courier New', monospace;
font-size: 13px;
line-height: 1.6;
outline: none;
box-shadow: none;
resize: none;
overflow: hidden;
box-sizing: border-box;
-webkit-appearance: none;
appearance: none;
}
.md-sheet-msg {
margin: 0;
color: var(--pc-on-surface-var);
font-size: 14px;
line-height: 22px;
}


.pc-manager-item-edit {
border-color: var(--pc-primary);
background: var(--pc-secondary-container);
}











/* Lists show a command in at most two lines and never widen their row. */










.cmd-confirm-scrim {
position: fixed;
inset: 0;
z-index: 240;
display: flex;
align-items: flex-end;
justify-content: center;
padding: 0;
background: rgba(0, 0, 0, 0.45);
animation: exec-fade 0.15s ease-out;
}

.cmd-confirm-card {
display: flex;
flex-direction: column;
gap: 16px;
width: min(640px, 100%);
max-height: 82vh;
padding: 8px 20px calc(14px + env(safe-area-inset-bottom, 0px));
overflow: auto;
border-radius: 28px 28px 0 0;
background: var(--pc-surface-high);
color: var(--pc-on-surface);
box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.22);
animation: cmd-confirm-in 0.25s cubic-bezier(0.2, 0, 0, 1);
}

@keyframes cmd-confirm-in {
from {
  opacity: 0;
  transform: translateY(40px);
}
}

.cmd-confirm-icon {
align-self: center;
color: var(--pc-primary);
}

.cmd-confirm-icon.danger {
color: var(--pc-error);
}

.cmd-confirm-title {
margin: 0;
font-size: 24px;
line-height: 32px;
font-weight: 400;
text-align: center;
overflow-wrap: anywhere;
}

.cmd-confirm-text {
margin: 0;
color: var(--pc-on-surface-var);
font-size: 14px;
line-height: 20px;
overflow-wrap: anywhere;
}

.cmd-confirm-code {
/* detail view: five lines at 12px / 1.5, the rest stays reachable by scrolling */
max-height: 90px;
margin: -8px 0 0;
padding: 10px 12px;
overflow: auto;
border-radius: 12px;
background: var(--pc-surface-highest);
color: var(--pc-on-surface-var);
font-size: 12px;
line-height: 1.5;
white-space: pre-wrap;
overflow-wrap: anywhere;
}

.cmd-confirm-actions {
display: flex;
flex-wrap: wrap;
gap: 8px;
justify-content: flex-end;
margin-top: 8px;
}






/* 展开 / 收起 / 面板互切的动画实现在 script 的 animatePcBody（内联 height 过渡），此处无需额外规则 */
</style>































