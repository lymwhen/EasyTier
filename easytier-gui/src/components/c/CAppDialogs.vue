<script setup lang="ts">
import { tt } from '~/composables/c_common_i18n'
import { growSheetTextarea } from '~/composables/c_global_sheets'
import { doDeleteNet, setShowDeleteConfirm, showDeleteConfirm } from '~/composables/c_net_tab'
import { executeImport, confirmImport, doImportFromClipboard, importText, importTextareaRef, setShowImportConfirm, setShowImportDlg, showImportConfirm, showImportDlg } from '~/composables/c_global_config_io'
</script>

<template>
    <div v-if="showDeleteConfirm" class="md-sheet-scrim" @click.self="setShowDeleteConfirm(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('delete')">
        <div v-sheet-drag="{ close: () => setShowDeleteConfirm(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('delete') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <p class="md-sheet-msg">
            {{ tt('deleteNetworkConfirm') }}
          </p>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowDeleteConfirm(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled danger" @click="doDeleteNet">
            {{ tt('confirm') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="showImportDlg" class="md-sheet-scrim" @click.self="setShowImportDlg(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('importConfig')">
        <div v-sheet-drag="{ close: () => setShowImportDlg(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('importConfig') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="importTextareaRef" v-model="importText" rows="16" class="md-sheet-textarea" spellcheck="false" placeholder="{ &quot;v&quot;: 1, &quot;wol&quot;: &quot;...&quot;, &quot;luci&quot;: &quot;...&quot;, &quot;net&quot;: [&quot;...&quot;] }" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="doImportFromClipboard">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowImportDlg(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="confirmImport">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="showImportConfirm" class="md-sheet-scrim" @click.self="setShowImportConfirm(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('importConfig')">
        <div v-sheet-drag="{ close: () => setShowImportConfirm(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('importConfig') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <p class="md-sheet-msg">
            {{ tt('importConfirmMsg') }}
          </p>
        </div>
        <div class="md-sheet-ft">
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowImportConfirm(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="executeImport">
            {{ tt('confirm') }}
          </button>
        </div>
      </div>
    </div>
</template>
