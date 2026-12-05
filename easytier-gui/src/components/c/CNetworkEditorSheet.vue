<script setup lang="ts">
// 组网配置编辑抽屉（A4-5 自 home.vue 外置）。
import { tt } from '~/composables/c_common_i18n'
import { growSheetTextarea, vSheetDrag } from '~/composables/c_global_sheets'
import { editingNetToml, saveNetConfig, setShowNetEditor, showNetEditor } from '~/composables/c_net_tab'
import { importFromClipboard, netTextareaRef } from '~/composables/c_pc_devices'
</script>

<template>
    <div v-if="showNetEditor" class="md-sheet-scrim" @click.self="setShowNetEditor(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editConfigDialog')">
        <div v-sheet-drag="{ close: () => setShowNetEditor(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editConfigDialog') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="netTextareaRef" v-model="editingNetToml" rows="16" class="md-sheet-textarea" spellcheck="false" placeholder="instance_name = &quot;my-network&quot;&#10;..." @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('net')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowNetEditor(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" :disabled="savingNet" @click="saveNetConfig">
            {{ savingNet ? '...' : tt('save') }}
          </button>
        </div>
      </div>
    </div>
</template>
