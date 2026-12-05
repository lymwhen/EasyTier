<script setup lang="ts">
// 关于抽屉（A4-4 自 home.vue 外置）。文案键位于 c_common_i18n。
import pkg from '~/../package.json'
import { vSheetDrag } from '~/composables/c_global_sheets'
import { tt } from '~/composables/c_common_i18n'
import { ABOUT_APP_RELEASE_URL, ABOUT_ASSISTANT_URL, ABOUT_DEPS_RELEASE_URL, ABOUT_EASYTIER_URL, ABOUT_THIS_URL, ABOUT_WOLPLUS_DEP_URL, ABOUT_WOLPLUS_URL, openHelpUrl, setShowAboutDlg, showAboutDlg } from '~/composables/c_common_help_doc'
</script>

<template>
    <div v-if="showAboutDlg" class="md-sheet-scrim" @click.self="setShowAboutDlg(false)">
      <div class="md-sheet md-about-dlg" role="dialog" aria-modal="true" :aria-label="tt('about')">
        <div v-sheet-drag="{ close: () => setShowAboutDlg(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('about') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <!-- Positioning -->
          <div class="md-help-section">
            <div class="md-help-title">
              EasyTier + WOLPlus <span class="md-about-ver">v{{ pkg.version }}</span>
            </div>
            <div class="md-help-desc">
              {{ tt('aboutDesc') }}
            </div>
          </div>

          <!-- What it does -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutFeatTitle') }}
            </div>
            <div v-for="(p, i) in tt('aboutFeatures').split('\n')" :key="`af${i}`" class="md-help-param">
              <code>{{ p.split(' — ')[0] }}</code> — {{ p.split(' — ').slice(1).join(' — ') }}
            </div>
          </div>

          <!-- Where to go next -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutGuideTitle') }}
            </div>
            <div v-for="(p, i) in tt('aboutGuide').split('\n')" :key="`ag${i}`" class="md-help-param">
              <code>{{ p.split(' — ')[0] }}</code> — {{ p.split(' — ').slice(1).join(' — ') }}
            </div>
            <div class="md-about-links">
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="setShowHelpDlg(true); setShowAboutDlg(false)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-2.9 2.5-2.9 4" /><line x1="12" y1="17.5" x2="12.01" y2="17.5" /></svg>
                {{ tt('aboutHelpBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_DEPS_RELEASE_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {{ tt('aboutDepsBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_APP_RELEASE_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {{ tt('aboutAppBtn') }}
              </a>
              <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_ASSISTANT_URL)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                {{ tt('aboutAssistantBtn') }}
              </a>
            </div>
          </div>

          <!-- 项目地址 -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutLinks') }}
            </div>
            <div class="md-help-desc" style="margin-bottom:4px">
              {{ tt('aboutThisProject') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_THIS_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/lymwhen/EasyTier
            </a>
            <div class="md-help-desc" style="margin-top:10px;margin-bottom:4px">
              {{ tt('aboutWolplusDep') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_WOLPLUS_DEP_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/lymwhen/luci-app-wolplus
            </a>
          </div>

          <!-- 致谢与许可 -->
          <hr class="md-help-divider">
          <div class="md-help-section">
            <div class="md-help-title">
              {{ tt('aboutThanks') }}
            </div>
            <div class="md-help-desc" style="margin-bottom:4px">
              <b>EasyTier</b> — {{ tt('aboutEasyTierDesc') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_EASYTIER_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/EasyTier/EasyTier
            </a>
            <div class="md-help-desc" style="margin-top:10px;margin-bottom:4px">
              <b>luci-app-wolplus</b> — {{ tt('aboutWolplusDesc') }}
            </div>
            <a class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(ABOUT_WOLPLUS_URL)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              github.com/animegasan/luci-app-wolplus
            </a>
            <div class="md-help-desc" style="margin-top:12px">
              <b>{{ tt('aboutLicense') }}</b> — {{ tt('aboutLicenseDesc') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowAboutDlg(false)">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>
</template>
