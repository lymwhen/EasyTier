<script setup lang="ts">
import { tt } from '~/composables/c_common_i18n'
import { vSheetDrag } from '~/composables/c_global_sheets'
import { confirmStopTask, formatTaskElapsed, refreshAgentTasks, taskName, tasksSheet } from '~/composables/c_pc_tasks'
</script>

<template>
    <div v-if="tasksSheet.visible" class="md-sheet-scrim" @click.self="closeTasksSheet">
      <div class="md-sheet" role="dialog" aria-modal="true" :aria-label="locale === 'cn' ? '后台任务' : 'Background tasks'">
        <div v-sheet-drag="{ close: closeTasksSheet }" class="md-sheet-handle" aria-hidden="true" />
        <div class="md-sheet-head">
          <div class="md-sheet-titles">
            <div class="md-sheet-title">
              {{ locale === 'cn' ? '后台任务' : 'Background tasks' }}
            </div>
            <div class="md-sheet-sub">
              {{ tasksSheet.deviceName }} · {{ locale === 'cn' ? '每 3 秒自动刷新' : 'auto-refreshes every 3s' }}
            </div>
          </div>
        </div>

        <div class="md-sheet-body">
          <div v-if="tasksSheet.error" class="pc-run-error">
            {{ tasksSheet.error }}
          </div>
          <div v-if="!tasksSheet.tasks.length" class="pc-command-empty">
            <p>{{ locale === 'cn' ? '没有运行中的任务' : 'No running tasks' }}</p>
          </div>
          <div v-else class="pc-manager-list">
            <div v-for="task in tasksSheet.tasks" :key="task.taskId" class="pc-manager-item pc-task-item">
              <span class="pc-menu-icon" aria-hidden="true">
                <svg v-if="task.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                <svg v-else-if="task.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
              </span>
              <div class="pc-task-main">
                <span v-if="taskName(task)" class="pc-task-name">{{ taskName(task) }}</span>
                <span class="pc-task-cmd mono" :title="task.command">{{ task.command }}</span>
                <span class="pc-task-sub">PID {{ task.pid }} · {{ locale === 'cn' ? '已运行' : 'up' }} {{ formatTaskElapsed(task.elapsedSecs) }}</span>
              </div>
              <button class="pc-icon-btn pc-danger-icon" type="button" :aria-label="locale === 'cn' ? '停止该任务' : 'Stop task'" @click.stop="confirmStopTask(task)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16h6q.425 0 .713-.288T16 15V9q0-.425-.288-.712T15 8H9q-.425 0-.712.288T8 9v6q0 .425.288.713T9 16m3 6q-2.075 0-3.9-.788t-3.175-2.137T2.788 15.9T2 12t.788-3.9t2.137-3.175T8.1 2.788T12 2t3.9.788t3.175 2.137T21.213 8.1T22 12t-.788 3.9t-2.137 3.175t-3.175 2.138T12 22" /></svg>
              </button>
            </div>
          </div>
        </div>

        <div class="md-sheet-ft">
          <button class="pc-tonal-btn" type="button" :disabled="tasksSheet.loading" @click="refreshAgentTasks()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.65 6.35a7.95 7.95 0 0 0-6.48-2.31c-4.24.37-7.57 3.9-7.14 8.14.35 3.86 3.61 6.84 7.48 6.84 1.24 0 2.41-.32 3.44-.87l-1.43-1.43a5.1 5.1 0 0 1-7.27-4.94c.24-2.71 2.49-4.86 5.21-4.93.27-.01.52 0 .77.03 1.1.16 2.1.67 2.88 1.42L12 13h8V5z" /></svg>
            {{ locale === 'cn' ? '刷新' : 'Refresh' }}
          </button>
          <div class="flex-1" />
          <button class="pc-btn-filled" type="button" @click="closeTasksSheet">
            {{ tt('close') }}
          </button>
        </div>
      </div>
    </div>
</template>

<style scoped>
.pc-task-item {
  cursor: default;
}
.pc-task-item:hover {
  background: var(--pc-surface-highest);
}
.pc-task-main {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}
.pc-task-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pc-task-cmd {
  display: -webkit-box;
  overflow: hidden;
  font-size: 13px;
  line-height: 18px;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  overflow-wrap: anywhere;
}
.pc-task-sub {
  font-size: 11px;
  line-height: 16px;
  color: var(--pc-on-surface-var);
}
</style>
