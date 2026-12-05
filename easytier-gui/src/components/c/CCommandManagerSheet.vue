<script setup lang="ts">
import { locale } from '~/composables/c_common_i18n'
import { vSheetDrag } from '~/composables/c_global_sheets'
import { cmdInputEl, commandManager, deleteManagerCommand, managerDevice, managerDirty, managerFormValid, mgrLifted, mgrPageItems, mgrPages, mgrPlaceholder, resetManagerForm, startEditCommand, startMgrDrag, stepMgrPage, submitManagerCommand, modeHintText } from '~/composables/c_pc_command_manager'
</script>

<template>
    <div v-if="commandManager.visible" class="md-sheet-scrim" @click.self="commandManager.visible = false">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="locale === 'cn' ? '管理自定义命令' : 'Manage custom commands'">
        <div v-sheet-drag="{ close: () => commandManager.visible = false }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ locale === 'cn' ? '管理自定义命令' : 'Manage custom commands' }}
            </div>
            <div class="md-sheet-sub">
              {{ managerDevice?.name }} · {{ managerDevice?.status.os || '--' }}
            </div>
          </div>
        </div>

        <div class="md-sheet-body">
          <div v-if="!managerCommands.length" class="pc-command-empty">
            <p>{{ locale === 'cn' ? '暂无命令' : 'No commands' }}</p>
          </div>
          <div v-else class="pc-manager-list">
            <div
              v-if="mgrPlaceholder()"
              class="pc-mgr-placeholder"
              :style="{ top: `${mgrDrag.phTop}px`, height: `${mgrDrag.phHeight}px` }"
              aria-hidden="true"
            />
            <div
              v-if="mgrDrag.active && mgrDrag.dropTop !== null"
              class="pc-mgr-drop-line"
              :style="{ top: `${mgrDrag.dropTop}px` }"
              aria-hidden="true"
            />
            <div
              v-for="(row, i) in mgrPageItems"
              :key="row.cmd.id || row.idx"
              class="pc-manager-item"
              :class="{ 'pc-manager-item-edit': commandManager.editingIndex === row.idx, 'pc-mgr-lift': mgrLifted(i) }"
              :style="mgrLifted(i) ? { transform: `translateY(${mgrDrag.dy}px)` } : null"
              role="button"
              tabindex="0"
              @click="startEditCommand(row.cmd, row.idx)"
              @keydown.enter.prevent="startEditCommand(row.cmd, row.idx)"
            >
              <span class="pc-mgr-grip" aria-hidden="true" @pointerdown.prevent.stop="startMgrDrag(i, $event)" @click.stop>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" /></svg>
              </span>
              <span class="pc-menu-icon" aria-hidden="true">
                <svg v-if="row.cmd.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                <svg v-else-if="row.cmd.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
              </span>
              <div class="pc-command-text">
                <span>{{ row.cmd.name }}</span>
                <small class="mono" :title="row.cmd.command">{{ row.cmd.command }}</small>
              </div>
              <button class="pc-icon-btn pc-danger-icon" type="button" :aria-label="locale === 'cn' ? `删除 ${row.cmd.name}` : `Delete ${row.cmd.name}`" @click.stop="deleteManagerCommand(row.idx)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
              </button>
            </div>
          </div>

          <div v-if="mgrPages().length > 1" class="pc-cmd-pager pc-mgr-pager">
            <button class="pc-pager-btn sl" :class="{ 'pc-pager-btn-hot': mgrDrag.active && mgrDrag.hotPager === 'prev' }" type="button" data-mgr-dir="-1" :aria-label="locale === 'cn' ? '上一页' : 'Previous page'" @click.stop="stepMgrPage(-1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
            </button>
            <span class="pc-pager-text mono">{{ mgrPageIndex() + 1 }} / {{ mgrPages().length }}</span>
            <button class="pc-pager-btn sl" :class="{ 'pc-pager-btn-hot': mgrDrag.active && mgrDrag.hotPager === 'next' }" type="button" data-mgr-dir="1" :aria-label="locale === 'cn' ? '下一页' : 'Next page'" @click.stop="stepMgrPage(1)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </div>

          <div class="pc-manager-title">
            {{ commandManager.editingIndex >= 0 ? (locale === 'cn' ? '编辑命令' : 'Edit command') : (locale === 'cn' ? '新建命令' : 'New command') }}
          </div>
          <div v-if="commandManager.error" class="pc-run-error">
            {{ commandManager.error }}
          </div>

          <label class="pc-field">
            <span>{{ locale === 'cn' ? '名称' : 'Name' }}</span>
            <input v-model="commandManager.name" maxlength="24" autocomplete="off" :placeholder="locale === 'cn' ? '例如：重启资源管理器' : 'Example: Flush DNS cache'">
          </label>

          <div class="pc-field">
            <span>{{ locale === 'cn' ? '执行模式' : 'Execution mode' }}</span>
            <div class="pc-mode-row">
              <div class="pc-mode-seg" role="group" :aria-label="locale === 'cn' ? '执行模式' : 'Execution mode'">
                <button type="button" :aria-checked="commandManager.mode === 'INSTANT'" @click="commandManager.mode = 'INSTANT'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
                  {{ locale === 'cn' ? '即时' : 'Instant' }}
                </button>
                <button type="button" :aria-checked="commandManager.mode === 'LONG_RUNNING'" @click="commandManager.mode = 'LONG_RUNNING'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                  {{ locale === 'cn' ? '长期' : 'Long-running' }}
                </button>
                <button type="button" :aria-checked="commandManager.mode === 'INTERACTIVE'" @click="commandManager.mode = 'INTERACTIVE'">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                  {{ locale === 'cn' ? '应用' : 'App' }}
                </button>
              </div>
            </div>
            <div class="pc-field-hint">{{ modeHintText }}</div>
          </div>

          <div class="pc-field">
            <span>{{ locale === 'cn' ? '用户会话' : 'User session' }}</span>
            <div class="pc-mode-row">
              <label class="pc-session-check" :class="{ on: commandManager.session }">
                <input v-model="commandManager.session" type="checkbox">
                <span class="pc-session-box" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg></span>
                <span>{{ locale === 'cn' ? '需要用户会话' : 'Requires user session' }}</span>
              </label>
            </div>
            <div class="pc-field-hint">{{ locale === 'cn' ? '勾选后命令将在 rdp_user 的桌面会话里执行（必要时先创建）。应用类命令与本选项都要求设备已配置 rdp_user，否则无法执行。' : 'The command then runs inside the rdp_user desktop session, created first when needed. App commands and this option both require rdp_user, otherwise the command cannot run.' }}</div>
          </div>

          <label class="pc-field">
            <span>{{ locale === 'cn' ? '命令' : 'Command' }}</span>
            <textarea ref="cmdInputEl" v-model="commandManager.command" rows="2" maxlength="300" class="mono" spellcheck="false" :placeholder="locale === 'cn' ? '例如：taskkill /f /im explorer.exe & start explorer.exe' : 'Example: ping -n 4 127.0.0.1'" />
          </label>
        </div>

        <div class="md-sheet-ft">
          <button v-if="commandManager.editingIndex >= 0" class="md-dlg-btn" type="button" @click="resetManagerForm">
            {{ locale === 'cn' ? '取消修改' : 'Discard edits' }}
          </button>
          <button v-else-if="managerDirty" class="md-dlg-btn" type="button" @click="resetManagerForm">
            {{ locale === 'cn' ? '清空' : 'Clear' }}
          </button>
          <div class="flex-1" />
          <button v-if="commandManager.editingIndex >= 0" class="pc-btn-filled" type="button" :disabled="!managerFormValid()" @click="submitManagerCommand">
            {{ locale === 'cn' ? '保存修改' : 'Save changes' }}
          </button>
          <button v-else-if="managerDirty" class="pc-btn-filled" type="button" :disabled="!managerFormValid()" @click="submitManagerCommand">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z" /></svg>
            {{ locale === 'cn' ? '新增' : 'Add' }}
          </button>
          <button v-else class="pc-btn-filled" type="button" @click="commandManager.visible = false">
            {{ locale === 'cn' ? '完成' : 'Done' }}
          </button>
        </div>
      </div>
    </div>
</template>

<style scoped>
.pc-mgr-grip {
  display: grid;
  place-items: center;
  width: 24px;
  height: 36px;
  flex: none;
  margin-left: -4px;
  color: var(--pc-on-surface-var);
  opacity: 0.5;
  cursor: grab;
  touch-action: none;
}
.pc-mgr-placeholder {
  position: absolute;
  left: 0;
  right: 0;
  box-sizing: border-box;
  z-index: 1;
  border: 2px dashed color-mix(in srgb, var(--accent) 45%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  pointer-events: none;
}
.pc-mgr-drop-line {
  position: absolute;
  left: 30px;
  right: 8px;
  height: 3px;
  margin-top: -1.5px;
  border-radius: 999px;
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
  pointer-events: none;
  z-index: 4;
  transition: top 120ms ease;
}
.pc-mgr-drop-line::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 50%;
  width: 7px;
  height: 7px;
  transform: translateY(-50%);
  border-radius: 50%;
  background: var(--accent);
}
.pc-command-text small {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.pc-manager-title {
  color: var(--pc-primary);
  font-size: 13px;
  font-weight: 700;
}
.pc-field {
  display: grid;
  gap: 5px;
  min-width: 0;
  color: var(--pc-on-surface-var);
  font-size: 12px;
  font-weight: 600;
}
.pc-field input,
.pc-field select {
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--pc-outline);
  border-radius: 10px;
  outline: none;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pc-on-surface);
  font-size: 14px;
}
html[data-theme='dark'] .pc-field input,
html[data-theme='dark'] .pc-field select {
  background: rgba(255, 255, 255, 0.06);
}
.pc-field input:focus,
.pc-field select:focus {
  border-color: var(--pc-primary);
}
.pc-field-hint {
  font-size: 12px;
  line-height: 1.5;
  font-weight: 400;
  color: var(--pc-on-surface-var);
  opacity: 0.78;
}
.pc-session-check {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border-radius: 20px;
  cursor: pointer;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition: color 0.15s ease;
}
.pc-session-check input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.pc-session-box {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  box-sizing: border-box;
  border: 2px solid var(--pc-outline);
  border-radius: 5px;
  color: transparent;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.pc-session-check.on {
  color: var(--pc-on-surface);
}
.pc-session-check.on .pc-session-box {
  border-color: var(--pc-primary);
  background: var(--pc-primary);
  color: #fff;
}
html[data-theme='dark'] .pc-session-check.on .pc-session-box {
  color: #002b59;
}
.pc-session-check:active .pc-session-box {
  transform: scale(0.92);
}
.pc-mode-seg {
  display: inline-flex;
  width: fit-content;
  overflow: hidden;
  border: 1px solid var(--pc-outline-var);
  border-radius: 999px;
}
.pc-mode-seg button {
  padding: 8px 18px;
  border: none;
  border-radius: 0 !important;
  background: transparent;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s;
}
.pc-mode-seg button + button {
  border-left: 1px solid var(--pc-outline-var) !important;
}
.pc-mode-seg button:hover {
  background: rgba(128, 128, 128, 0.12);
}html[data-theme='dark'] .cmd-confirm-card{
  box-shadow: 0 0 0 1px #2a2c31;
}
.pc-field textarea {
  width: 100%;
  min-width: 0;
  min-height: 64px;
  resize: none;
  padding: 10px 12px;
  border: 1px solid var(--pc-outline);
  border-radius: 10px;
  outline: none;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pc-on-surface);
  font-size: 14px;
  line-height: 1.5;
  resize: vertical;
}
html[data-theme='dark'] .pc-field textarea {
  background: rgba(255, 255, 255, 0.06);
}
.pc-field textarea:focus {
  border-color: var(--pc-primary);
}
.pc-mode-seg {
  display: inline-flex;
  height: 40px;
  overflow: hidden;
  border: 1px solid var(--pc-outline);
  border-radius: 20px;
}
.pc-mode-seg button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 16px;
  border: none;
  border-radius: 0 !important;
  background: transparent;
  color: var(--pc-on-surface-var);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.pc-mode-seg button + button {
  border-left: 1px solid var(--pc-outline) !important;
}
.pc-mode-seg button:hover {
  background: rgba(128, 128, 128, 0.12);
}
.pc-mode-seg [aria-checked='true'] {
  background: var(--pc-secondary-container) !important;
  color: var(--pc-on-secondary-container) !important;
}
</style>
