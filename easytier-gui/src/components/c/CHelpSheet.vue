<script setup lang="ts">
// 帮助抽屉（A4-4 自 home.vue 外置）。依赖 home.vue 全局块中的 .md-sheet* 共享骨架样式。
import { tt } from '~/composables/c_common_i18n'
import { vSheetDrag } from '~/composables/c_global_sheets'
import { HELP_CMD_SAMPLES, HELP_DOC, copyHelpCfg, copiedIdx, helpCardsOf, helpCfgOf, helpOpen, helpTab, hl, openHelpUrl, setShowHelpDlg, showHelpDlg, toggleHelpCard } from '~/composables/c_common_help_doc'
</script>

<template>
    <div v-if="showHelpDlg" class="md-sheet-scrim" @click.self="setShowHelpDlg(false)">
      <div class="md-sheet md-help-sheet" role="dialog" aria-modal="true" :aria-label="tt('help')">
        <div v-sheet-drag="{ close: () => setShowHelpDlg(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('help') }}
            </div>
          </div>
        </div>
        <div class="md-help-tabs" role="tablist">
          <button v-for="t in HELP_DOC" :key="t.id" type="button" role="tab" class="md-help-chip" :class="{ 'md-help-chip-on': helpTab === t.id }" :aria-selected="helpTab === t.id" @click="setHelpTab(t.id)">
            {{ hl(t.tab) }}
          </button>
        </div>
        <div class="md-sheet-body">
          <!-- Tab tip -->
          <div class="md-help-tip">
            {{ helpTipOf(helpTab) }}
          </div>

          <!-- Cards -->
          <div v-for="c in helpCardsOf(helpTab)" :key="c.id" class="md-hcard" :class="[{ 'md-hcard-open': helpOpen[c.id] }, c.adv ? 'md-hcard-adv' : '']">
            <div class="md-hcard-hd" @click="toggleHelpCard(c.id)">
              <div class="md-hcard-grp">
                <div class="md-hcard-tt">
                  {{ hl(c.title) }}
                  <span v-if="c.badge" class="md-hcard-badge" :class="`md-hcard-badge-${c.badge.toLowerCase()}`">{{ c.badge }}</span>
                </div>
                <div v-if="c.sub" class="md-hcard-ts">
                  {{ hl(c.sub) }}
                </div>
              </div>
              <svg class="md-hcard-ar" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
            </div>
            <div class="md-hcard-wp">
              <div class="md-hcard-in">
                <div v-for="(it, i) in c.items ?? []" :key="`i${i}`" class="md-hcard-li">
                  <b>{{ hl(it.l) }}</b><template v-if="it.t[0] || it.t[1]">{{ hl(it.t) }}</template>
                </div>
                <div v-for="(cd, i) in c.codes ?? []" :key="`c${i}`" class="md-hcard-cw">
                  <pre class="md-hcard-code">{{ cd }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(cd, `${c.id}-${i}`)">
                    {{ copiedIdx === `${c.id}-${i}` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.catalogue" class="md-hcard-blk">
                  {{ tt('helpSamplesLabel') }}
                </div>
                <div v-if="c.catalogue" class="md-hcard-cw md-hcard-cw--scroll">
                  <pre class="md-hcard-code md-hcard-code--scroll">{{ HELP_CMD_SAMPLES }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(HELP_CMD_SAMPLES, `${c.id}-cat`)">
                    {{ copiedIdx === `${c.id}-cat` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.cfg" class="md-hcard-blk">
                  {{ tt('helpFieldsLabel') }}
                </div>
                <div v-if="c.cfg" class="md-hcard-cw md-hcard-cw--scroll">
                  <pre class="md-hcard-code md-hcard-code--scroll">{{ helpCfgOf(c) }}</pre>
                  <button class="md-hcard-copy" @click="copyHelpCfg(helpCfgOf(c), `${c.id}-cfg`)">
                    {{ copiedIdx === `${c.id}-cfg` ? tt('copiedCode') : tt('copyCode') }}
                  </button>
                </div>
                <div v-if="c.warn" class="md-hcard-warn">
                  <div class="md-hcard-warn-t">
                    {{ hl(c.warn.l) }}
                  </div>
                  <div>
                    {{ hl(c.warn.t) }}
                  </div>
                  <div v-for="(wc, i) in c.warn.codes ?? []" :key="`w${i}`" class="md-hcard-cw">
                    <pre class="md-hcard-code md-hcard-code--in">{{ wc }}</pre>
                    <button class="md-hcard-copy" @click="copyHelpCfg(wc, `${c.id}-w${i}`)">
                      {{ copiedIdx === `${c.id}-w${i}` ? tt('copiedCode') : tt('copyCode') }}
                    </button>
                  </div>
                </div>
                <div v-if="c.links" class="md-about-links">
                  <a v-for="(lk, i) in c.links" :key="`l${i}`" class="md-settings-btn md-settings-btn-primary md-help-link" @click.prevent="openHelpUrl(lk.url)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                    {{ hl(lk.label) }}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowHelpDlg(false)">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>
</template>
