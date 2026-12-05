<script setup lang="ts">
// 路由器配置编辑抽屉（A4-5 自 home.vue 外置）。
import { tt } from '~/composables/c_common_i18n'
import { growSheetTextarea, vSheetDrag } from '~/composables/c_global_sheets'
import { luciToml, saveLuciConfig, setShowLuciEditor, showLuciEditor } from '~/composables/c_router_tab'
import { importFromClipboard } from '~/composables/c_pc_devices'
</script>

<template>
    <div v-if="showLuciEditor" class="md-sheet-scrim" @click.self="setShowLuciEditor(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editRoutersToml')">
        <div v-sheet-drag="{ close: () => setShowLuciEditor(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editRoutersToml') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea v-model="luciToml" rows="12" class="md-sheet-textarea" spellcheck="false" placeholder="[[router]]&#10;name = &quot;Home Router&quot;&#10;ip = &quot;192.168.2.1&quot;&#10;username = &quot;root&quot;&#10;password = &quot;admin&quot;&#10;rtoken = &quot;app-api-token&quot;" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('luci')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowLuciEditor(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="saveLuciConfig">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>
</template>
