<script setup lang="ts">
import { tt } from '~/composables/c_common_i18n'
import { acceptActionConfirm, actionConfirm, closeActionConfirm, vSheetDrag } from '~/composables/c_global_sheets'
</script>

<template>
    <div v-if="actionConfirm.visible" class="cmd-confirm-scrim" @click.self="closeActionConfirm">
      <div class="cmd-confirm-card" role="alertdialog" aria-modal="true" :aria-label="actionConfirm.title">
        <div v-sheet-drag="{ close: closeActionConfirm }" class="md-sheet-handle" aria-hidden="true" />
        <span class="cmd-confirm-icon" :class="{ danger: actionConfirm.danger }" aria-hidden="true">
          <svg v-if="actionConfirm.iconKind === 'power'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3h-2v10h2V3zm4.83 2.17-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'dns'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'session'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 21q-.425 0-.712-.288T12 20t.288-.712T13 19h6V5h-6q-.425 0-.712-.288T12 4t.288-.712T13 3h6q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm-1.825-8H4q-.425 0-.712-.288T3 12t.288-.712T4 11h7.175L9.3 9.125q-.275-.275-.275-.675t.275-.7t.7-.313t.725.288L14.3 11.3q.3.3.3.7t-.3.7l-3.575 3.575q-.3.3-.712.288T9.3 16.25q-.275-.3-.262-.712t.287-.688z" /></svg>
          <svg v-else-if="actionConfirm.iconKind === 'trash'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" /></svg>
          <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
        </span>
        <h3 class="cmd-confirm-title">
          {{ actionConfirm.title }}
        </h3>
        <p v-if="actionConfirm.subtitle" class="cmd-confirm-text">
          {{ actionConfirm.subtitle }}
        </p>
        <pre v-if="actionConfirm.code" class="cmd-confirm-code mono">{{ actionConfirm.code }}</pre>
        <div class="cmd-confirm-actions">
          <button class="md-dlg-btn" type="button" @click="closeActionConfirm">
            {{ tt('cancel') }}
          </button>
          <button class="pc-btn-filled" :class="{ danger: actionConfirm.danger }" type="button" @click="acceptActionConfirm">
            {{ actionConfirm.okText }}
          </button>
        </div>
      </div>
    </div>
</template>

<style scoped>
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
</style>
