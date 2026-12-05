<script setup lang="ts">
// CRouterTab（A4 视图拆分自 home.vue 外置）。依赖 home 全局块共享骨架样式。
import { tt } from '~/composables/c_common_i18n'
import { activeTab } from '~/composables/c_global_tabs'
import { getWolPathType } from '~/composables/c_net_tab'
import { currentLuciRouter, luciIdx, luciIframeKey, luciIframeSrc, luciRouters, openLuciEditorFn, proxyUrl, refreshLuciIframe, setShowLuciMenu, showLuciMenu, switchLuciRouter } from '~/composables/c_router_tab'
</script>

<template>
    <div v-show="activeTab === 'luci'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'luci' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ currentLuciRouter?.ip || tt('routers') }}</span>
        <span v-if="currentLuciRouter && getWolPathType() === 'tunnel'" class="md-chip">{{ tt('etLan') }}</span>
        <span v-else-if="currentLuciRouter && getWolPathType() === 'lan'" class="md-chip">{{ tt('lanDirect') }}</span>
        <div class="flex-1" />
        <button v-if="proxyUrl" class="md-hdr-btn md-hdr-btn-glass" :title="tt('refresh')" @click="refreshLuciIframe">
          <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M128 170.666667l92.330667 92.330666A382.378667 382.378667 0 0 1 512 128c211.754667 0 384 172.288 384 384h-85.333333c0-164.693333-134.016-298.666667-298.666667-298.666667a297.557333 297.557333 0 0 0-231.125333 110.208L384 426.666667H128V170.666667z m768 682.666666v-256h-256l103.125333 103.125334A297.514667 297.514667 0 0 1 512 810.666667c-164.650667 0-298.666667-134.016-298.666667-298.666667H128c0 211.754667 172.245333 384 384 384a382.378667 382.378667 0 0 0 291.669333-134.997333L896 853.333333z" /></svg>
        </button>
        <div style="position:relative">
          <button class="md-hdr-btn md-hdr-btn-glass md-switch-btn" :title="tt('switchRouter')" @click.stop="setShowLuciMenu(!showLuciMenu)">
            <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M900.4 424.87c19.47 0 37.03-11.73 44.49-29.73 7.46-17.98 3.33-38.7-10.43-52.48L713.97 122.19c-7.3-7.3-19.12-7.3-26.42 0l-41.69 41.69c-7.3 7.3-7.3 19.13 0 26.42l138.28 138.27H86.32c-10.19 0-18.46 8.26-18.46 18.46v59.39c0 10.19 8.26 18.46 18.46 18.46H900.4zM937.65 598.72H123.8c-19.47 0-37.03 11.73-44.49 29.73-7.46 17.98-3.33 38.7 10.43 52.48l220.49 220.48c7.3 7.3 19.12 7.3 26.42 0l41.69-41.69c7.3-7.3 7.3-19.13 0-26.42L240.06 695.02h697.59c10.32 0 18.68-8.37 18.68-18.68v-58.93c0-10.32-8.36-18.69-18.68-18.69z" /></svg>
          </button>
          <div v-if="showLuciMenu" class="md-switch-menu" @click.stop>
            <div class="md-sw-accent" @click="openLuciEditorFn">
              <span class="md-sw-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" /></svg></span>
              <span class="md-sw-label">{{ tt('editRouter') }}</span>
            </div>
            <template v-if="luciRouters.length">
              <div class="md-sw-divider" />
              <div class="md-sw-list">
                <div v-for="(r, i) in luciRouters" :key="r.ip" class="md-sw-item" :class="{ 'md-sw-item-on': i === luciIdx }" @click="switchLuciRouter(i)">
                  <span class="md-sw-ico" aria-hidden="true">
                    <svg v-if="i === luciIdx" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" /></svg>
                  </span>
                  <span class="md-sw-label">{{ r.name || r.ip }}</span>
                  <span v-if="r.name" class="md-sw-sub mono">{{ r.ip }}</span>
                </div>
              </div>
            </template>
          </div>
        </div>
      </header>
      <div class="md-iframe-area">
        <div v-if="!luciRouters.length" class="md-empty">
          <div class="md-empty-ico" aria-hidden="true">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8" /><path d="m15.2 8.8-1.7 4.7-4.7 1.7 1.7-4.7 4.7-1.7Z" /></svg>
          </div>
          <div class="md-empty-text">
            {{ tt('emptyRouter') }}
          </div>
        </div>
        <iframe v-else-if="luciIframeSrc" :key="luciIframeKey" :src="luciIframeSrc" class="luci-iframe" />
        <div v-else class="flex flex-col items-center justify-center h-full gap-3">
          <svg class="animate-spin" width="32" height="32" viewBox="0 0 24 24" fill="var(--muted)"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
          <div class="text-base md-text-muted">
            {{ tt('connectingRouter') }}
          </div>
        </div>
      </div>
    </div>
</template>



