<script setup lang="ts">
// 版本信息来自 package.json（与 home 壳层同源）
import pkg from '~/../package.json'
import { I18nUtils } from 'easytier-frontend-lib'
import { showSnack } from '~/composables/c_global_snack'
import { locale, tt } from '~/composables/c_common_i18n'
// CSettingsTab（A4 视图拆分自 home.vue 外置）。依赖 home 全局块共享骨架样式。
import { setShowAboutDlg, setShowHelpDlg } from '~/composables/c_common_help_doc'
import { doExport, openImportDlg } from '~/composables/c_global_config_io'
import { Tab, activeTab, defaultTab, setDefaultTab, setShowDebug, settingsIconStyle, showDebug } from '~/composables/c_global_tabs'
import { setThemeMode, themeMode } from '~/composables/c_global_theme'
import { networks } from '~/composables/c_net_tab'
import { wolDevices } from '~/composables/c_pc_devices'
import { luciRouters } from '~/composables/c_router_tab'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { locale: i18nLocale } = useI18n()
const router = useRouter()

async function toggleLang() {
  const next = i18nLocale.value === 'cn' ? 'en' : 'cn'
  await I18nUtils.loadLanguageAsync(next)
  i18nLocale.value = next
  showSnack(next === 'cn' ? tt('chinese') : tt('english'))
}
</script>

<template>
    <div v-show="activeTab === 'settings'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'settings' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ tt('settings') }}</span>
        <div class="flex-1" />
        <div style="width:36px" />
      </header>
      <div class="md-scroll-view">
        <div class="md-scroll-content">
          <!-- Settings Hero Card -->
          <div class="md-card md-hero md-hero-blue">
            <div class="md-hero-head">
              <div class="flex-1 min-w-0">
                <div class="md-hero-title">
                  EasyTier
                </div>
                <div class="md-hero-text">
                  {{ locale === 'cn' ? '异地组网和远程设备管理' : 'Virtual networking & remote device management' }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-primary" style="white-space:nowrap" @click="setShowAboutDlg(true)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                v{{ pkg.version }}
              </button>
            </div>
            <div class="md-hero-metrics">
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolDevices.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '电脑' : 'PCs' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ luciRouters.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '路由器' : 'Routers' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ networks.length }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '网络' : 'Networks' }}
                </div>
              </div>
            </div>
          </div>

          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('home')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('defaultHome') }}
                </div>
                <div class="md-sub">
                  {{ tt('defaultHomeDesc') }}
                </div>
              </div>
              <select class="md-select" :value="defaultTab" @change="setDefaultTab(($event.target as HTMLSelectElement).value as Tab)" @click.stop>
                <option value="wol">
                  {{ tt('wolTab') }}
                </option>
                <option value="luci">
                  {{ tt('luciTab') }}
                </option>
                <option value="net">
                  {{ tt('netTab') }}
                </option>
              </select>
            </div>
          </div>
          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('theme')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('theme') }}
                </div>
                <div class="md-sub">
                  {{ tt('themeDesc') }}
                </div>
              </div>
              <select class="md-select" :value="themeMode" @change="setThemeMode(($event.target as HTMLSelectElement).value)" @click.stop>
                <option value="auto">
                  {{ tt('themeAuto') }}
                </option>
                <option value="light">
                  {{ tt('themeLight') }}
                </option>
                <option value="dark">
                  {{ tt('themeDark') }}
                </option>
              </select>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="toggleLang">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('lang')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('language') }}
                </div>
                <div class="md-sub">
                  {{ tt('languageDesc') }}
                </div>
              </div>
              <span class="md-label-stack"><b>{{ locale === 'cn' ? '中文' : 'English' }}</b><span>{{ locale === 'cn' ? 'Chinese' : '英文' }}</span></span>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="setShowDebug(!showDebug)">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('debug')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('debug') }}
                </div>
                <div class="md-sub">
                  {{ tt('debugDesc') }}
                </div>
              </div>
              <span class="md-toggle" :class="{ 'md-toggle-on': showDebug }" />
            </div>
          </div>
          <div v-if="showDebug" class="md-card md-settings-card" @click="router.push('/')">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('advanced')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('advancedSettings') }}
                </div>
                <div class="md-sub">
                  {{ tt('advancedSettingsDesc') }}
                </div>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"><path d="M9 18l6-6-6-6" /></svg>
            </div>
          </div>
          <div class="md-card md-settings-card">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('config')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('oneClickConfig') }}
                </div>
                <div class="md-sub">
                  {{ tt('oneClickConfigDesc') }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-export" @click.stop="doExport">
                {{ tt('exportLabel') }}
              </button>
              <button class="md-settings-btn md-settings-btn-primary" @click.stop="openImportDlg">
                {{ tt('importLabel') }}
              </button>
            </div>
          </div>
          <div class="md-card md-settings-card" @click="setShowHelpDlg(true)">
            <div class="md-row">
              <div class="md-symbol" :style="settingsIconStyle('help')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
              </div>
              <div class="flex-1">
                <div class="md-name">
                  {{ tt('help') }}
                </div>
                <div class="md-sub">
                  {{ tt('helpDesc') }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
</template>



