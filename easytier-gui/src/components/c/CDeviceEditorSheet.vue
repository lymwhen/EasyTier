<script setup lang="ts">
// 电脑配置编辑抽屉（A4-5 自 home.vue 外置）。依赖 home 全局 .md-sheet* 骨架样式。
import { tt } from '~/composables/c_common_i18n'
import { growSheetTextarea, vSheetDrag } from '~/composables/c_global_sheets'
import { importFromClipboard, saveWolConfig, setShowWolEditor, showWolEditor, wolTextareaRef, wolToml } from '~/composables/c_pc_devices'
</script>

<template>
    <div v-if="showWolEditor" class="md-sheet-scrim" @click.self="setShowWolEditor(false)">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="tt('editDevicesToml')">
        <div v-sheet-drag="{ close: () => setShowWolEditor(false) }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ tt('editDevicesToml') }}
            </div>
          </div>
        </div>
        <div class="md-sheet-body">
          <div class="md-sheet-field">
            <textarea ref="wolTextareaRef" v-model="wolToml" rows="14" class="md-sheet-textarea" spellcheck="false" placeholder="[[device]]&#10;name = &quot;My PC&quot;&#10;mac = &quot;AA:BB:CC:DD:EE:FF&quot;&#10;ip = &quot;192.168.2.2&quot;&#10;interface = &quot;br-lan&quot;&#10;router_ip = &quot;192.168.2.1&quot;&#10;agent_port = 32249&#10;token = &quot;pc-agent-token&quot;&#10;rdp_user = &quot;user&quot;&#10;rdp_password = &quot;pass&quot;&#10;commands = [&#10; { name = &quot;Ping&quot;, command = &quot;ping -n 4 127.0.0.1&quot;, mode = &quot;INSTANT&quot; },&#10;]" @focus="growSheetTextarea($event.target)" @input="growSheetTextarea($event.target)" />
          </div>
        </div>
        <div class="md-sheet-ft">
          <button class="md-dlg-btn" @click="importFromClipboard('wol')">
            {{ tt('importFromClipboard') }}
          </button>
          <div class="flex-1" />
          <button class="md-dlg-btn" @click="setShowWolEditor(false)">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" @click="saveWolConfig">
            {{ tt('save') }}
          </button>
        </div>
      </div>
    </div>
</template>
