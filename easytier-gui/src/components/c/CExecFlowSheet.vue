<script setup lang="ts">
import { locale, tt } from '~/composables/c_common_i18n'
import { vSheetDrag } from '~/composables/c_global_sheets'
import { acceptExecConfirm, cancelCommandExecution, closeExecFlow, copyExecResult, execFlow, execPaneConfirm, execPaneProgress, execPaneResult, execSheetEl } from '~/composables/c_pc_exec_flow'
</script>

<template>
  <!-- Command execution flow drawer: confirm -> progress -> result -->
  <div v-if="execFlow.visible" class="md-sheet-scrim" @click.self="closeExecFlow">
    <div ref="execSheetEl" class="md-sheet exec-flow-sheet" role="dialog" aria-modal="true">
      <div v-sheet-drag="{ close: closeExecFlow, canClose: () => execFlow.pane !== 'progress' }" class="md-sheet-handle" aria-hidden="true" />
      <div class="exec-flow-track" :class="`exec-at-${execFlow.pane}`">
        <div ref="execPaneConfirm" class="exec-flow-pane">
          <span class="exec-confirm-icon" aria-hidden="true">
            <svg v-if="execFlow.confirmIcon === 'power'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 3h-2v10h2V3zm4.83 2.17-1.42 1.42C17.99 7.86 19 9.81 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.19 1.01-4.14 2.58-5.42L6.17 5.17C4.23 6.82 3 9.26 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.74-1.23-5.18-3.17-6.83z" /></svg>
            <svg v-else-if="execFlow.confirmIcon === 'dns'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
            <svg v-else-if="execFlow.confirmIcon === 'session'" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M13 21q-.425 0-.712-.288T12 20t.288-.712T13 19h6V5h-6q-.425 0-.712-.288T12 4t.288-.712T13 3h6q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm-1.825-8H4q-.425 0-.712-.288T3 12t.288-.712T4 11h7.175L9.3 9.125q-.275-.275-.275-.675t.275-.7t.7-.313t.725.288L14.3 11.3q.3.3.3.7t-.3.7l-3.575 3.575q-.3.3-.712.288T9.3 16.25q-.275-.3-.262-.712t.287-.688z" /></svg>
            <svg v-else width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
          </span>
          <h3 class="exec-confirm-title">
            {{ execFlow.confirmTitle }}
          </h3>
          <p v-if="execFlow.confirmSubtitle" class="cmd-confirm-text">
            {{ execFlow.confirmSubtitle }}
          </p>
          <pre v-if="execFlow.confirmCode" class="cmd-confirm-code mono">{{ execFlow.confirmCode }}</pre>
          <div class="cmd-confirm-actions">
            <button class="md-dlg-btn" type="button" @click="closeExecFlow">
              {{ execFlow.confirmBlocked ? tt('close') : tt('cancel') }}
            </button>
            <button class="pc-btn-filled" type="button" :disabled="execFlow.confirmBlocked" @click="acceptExecConfirm">
              {{ locale === 'cn' ? '执行' : 'Run' }}
            </button>
          </div>
        </div>
        <div ref="execPaneProgress" class="exec-flow-pane">
          <div class="exec-flow-head">
            <div class="exec-flow-titles">
              <div class="md-sheet-title">
                {{ locale === 'cn' ? '正在执行命令' : 'Running command' }}
              </div>
              <div class="md-sheet-sub">
                {{ execFlow.subtitle }}
              </div>
            </div>
          </div>
          <div class="exec-seg-progress" aria-hidden="true">
            <div v-for="(s, si) in execFlow.steps" :key="`seg${si}-${execFlow.runId}`" class="exec-seg">
              <div class="exec-seg-fill" :class="{ full: s.state === 'done' || s.state === 'skipped' }" />
            </div>
          </div>
          <div class="exec-steps">
            <div v-for="(s, si) in execFlow.steps" :key="`step${si}-${execFlow.runId}`" class="exec-step" :class="s.state" :style="{ animationDelay: `${si * 0.1}s` }">
              <span class="exec-step-icon"><span class="exec-step-spinner" /><span class="exec-step-check" /></span>
              <div class="exec-step-info">
                <div class="exec-step-name">
                  {{ s.name }}
                </div>
                <div class="exec-step-state">
                  {{ s.text }}
                </div>
              </div>
            </div>
          </div>
          <div class="md-sheet-ft">
            <div class="flex-1" />
            <button class="md-dlg-btn" type="button" @click="cancelCommandExecution">
              {{ locale === 'cn' ? '取消' : 'Cancel' }}
            </button>
          </div>
        </div>
        <div ref="execPaneResult" class="exec-flow-pane">
          <div class="exec-flow-head">
            <span class="md-sheet-dot" :class="execFlow.ok ? 'md-sheet-dot-ok' : 'md-sheet-dot-err'" aria-hidden="true" />
            <div class="exec-flow-titles">
              <div class="md-sheet-title">
                {{ execFlow.ok ? (locale === 'cn' ? '执行完成' : 'Completed') : (locale === 'cn' ? '执行失败' : 'Failed') }}
              </div>
              <div class="md-sheet-sub">
                {{ execFlow.subtitle }}
              </div>
            </div>
          </div>
          <pre class="pc-output mono" :class="{ 'pc-output-err': !execFlow.ok }">{{ execFlow.resultText }}</pre>
          <div class="md-sheet-ft">
            <button class="pc-tonal-btn" type="button" @click="copyExecResult">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" /></svg>
              {{ locale === 'cn' ? '复制' : 'Copy' }}
            </button>
            <div class="flex-1" />
            <button class="pc-tonal-btn" type="button" @click="closeExecFlow">
              {{ tt('close') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.exec-flow-sheet {
  overflow: hidden;
  padding-right: 0;
  padding-left: 0;
}
.exec-flow-track {
  display: flex;
  width: 300%;
  flex: none;
  align-items: flex-start;
  transition: transform 0.45s cubic-bezier(0.2, 0, 0, 1);
}
.exec-flow-track.exec-at-confirm {
  transform: translateX(0);
}
.exec-flow-track.exec-at-progress {
  transform: translateX(-33.3333%);
}
.exec-flow-track.exec-at-result {
  transform: translateX(-66.6667%);
}
.exec-flow-pane {
  width: 33.3333%;
  flex: none;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 2px 20px 4px;
}
.exec-flow-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.exec-flow-head .md-sheet-title {
  line-height: 24px;
}
.exec-flow-head .md-sheet-dot {
  /* 10px 圆点在 24px 行框内垂直居中：(24 - 10) / 2 */
  margin-top: 7px;
}
.exec-flow-pane > .md-sheet-ft {
  position: sticky;
  bottom: -4px;
  z-index: 1;
  padding-bottom: 8px;
  background: var(--pc-surface-high);
}
.exec-flow-titles {
  flex: 1;
  min-width: 0;
}
.exec-confirm-icon {
  align-self: center;
  margin-top: 4px;
  color: var(--pc-primary);
}
.exec-confirm-title {
  margin: 0;
  font-size: 20px;
  line-height: 26px;
  font-weight: 600;
  text-align: center;
  overflow-wrap: anywhere;
}
.exec-seg-progress {
  display: flex;
  width: 100%;
  gap: 6px;
  height: 6px;
}
.exec-seg {
  flex: 1;
  overflow: hidden;
  border-radius: 3px;
  background: var(--pc-surface-highest);
}
.exec-seg-fill {
  width: 0;
  height: 100%;
  border-radius: 3px;
  background: var(--pc-primary);
  transition: width 0.5s ease;
}
.exec-seg-fill.full {
  width: 100%;
}
.exec-steps {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.exec-step {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  background: var(--pc-surface-lowest);
  opacity: 0;
  transform: translateY(10px);
  animation: exec-step-in 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
}
@keyframes exec-step-in {
  to {
    opacity: 1;
    transform: none;
  }
}
.exec-step-icon {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  box-sizing: border-box;
  border: 2px solid var(--pc-outline);
  border-radius: 50%;
  transition:
    border-color 0.3s ease,
    background 0.3s ease;
}
.exec-step.running .exec-step-icon {
  border-color: var(--pc-primary);
  background: var(--pc-primary-container);
}
.exec-step.skipped .exec-step-icon {
  border-color: var(--pc-good);
  background: var(--pc-good-container);
}
.exec-step-spinner {
  display: none;
  width: 14px;
  height: 14px;
  border: 2px solid transparent;
  border-top-color: var(--pc-primary);
  border-radius: 50%;
  animation: exec-spin 0.8s linear infinite;
}
.exec-step.running .exec-step-spinner {
  display: block;
}
@keyframes exec-spin {
  to {
    transform: rotate(360deg);
  }
}
.exec-step-check {
  display: none;
  width: 10px;
  height: 5px;
  border-bottom: 2px solid var(--pc-good);
  border-left: 2px solid var(--pc-good);
  transform: rotate(-45deg) translate(1px, -1px);
}
.exec-step.skipped .exec-step-check {
  display: block;
  animation: exec-pop-check 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
@keyframes exec-pop-check {
  0% {
    transform: rotate(-45deg) translate(1px, -1px) scale(0);
  }
  50% {
    transform: rotate(-45deg) translate(1px, -1px) scale(1.3);
  }
  100% {
    transform: rotate(-45deg) translate(1px, -1px) scale(1);
  }
}
.exec-step-info {
  flex: 1;
  min-width: 0;
}
.exec-step-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--pc-on-surface);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.exec-step-state {
  margin-top: 2px;
  font-size: 12px;
  color: var(--pc-on-surface-var);
}
@media (prefers-reduced-motion: reduce) {
  .exec-step,
  .exec-step-check {
    animation-duration: 0.01ms;
  }
  .exec-flow-track {
    transition-duration: 0.01ms;
  }
}

/* actionConfirm 同款确认卡样式（本组件确认段复用同一 class；home.vue 保留一份供其自身 actionConfirm 使用） */
.pc-mode-seg button:hover {
  background: rgba(128, 128, 128, 0.12);
}
html[data-theme='dark'] .cmd-confirm-card {
  box-shadow: 0 0 0 1px #2a2c31;
}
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
.exec-flow-pane > .cmd-confirm-actions,
.exec-step.done .exec-step-icon,
.exec-step.done .exec-step-check,

/* session checkbox in command manager */
.pc-mode-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
