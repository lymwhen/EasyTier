<script setup lang="ts">
// CPcTab（A4 视图拆分自 home.vue 外置）。依赖 home 全局块共享骨架样式。
import { locale, tt } from '~/composables/c_common_i18n'
import { activeTab, showDebug } from '~/composables/c_global_tabs'
import { getWolPathType } from '~/composables/c_net_tab'
import { cmdPageIndex, cmdPagesOf, curCommands, openCommandManager, stepCmdPage } from '~/composables/c_pc_command_manager'
import { STATS_MAX_POINTS, canRunComputerCommands, canWakeDevice, cancelDeviceLongPress, checkAllWolStatus, checkingWol, collapseDevicePanel, cpuChartSeries, cpuCores, cpuModel, curCpuPct, curDiskSpeed, curGpuPct, curMemPct, curNetSpeed, devicePanel, diskChartMax, diskChartSeries, diskFillColor, diskList, dkTotalPct, doShutdown, doWake, fetchStats, formatChartMemory, formatChartPercent, formatSpeedBps, formatSystemUptime, getWolEffectiveState, getWolPhaseLabel, gpuChartSeries, gpuModel, hasGPU, historyStartLabel, isWolBusyState, memGBChartSeries, memLabel, memTotal, memUsed, moveDeviceLongPress, netChartMax, netChartSeries, netList, onDeviceHeadClick, onPcBodyTransitionEnd, openCommandsPanel, openWolEditorFn, pcHeadMode, sessionBusy, setPcBodyRef, sortedWol, startDeviceLongPress, statsError, statsHistory, statsLoading, toggleDevicePanel, wolDebug, wolOnlineCount, wolOnlineRouterCount, wolRouterIps } from '~/composables/c_pc_devices'
import { confirmRunCommand } from '~/composables/c_pc_exec_flow'
import { canCreateSession, doCreateSession } from '~/composables/c_pc_session_flow'
import { openTasksSheet } from '~/composables/c_pc_tasks'
</script>

<template>
    <div v-show="activeTab === 'wol'" class="md-page pc-page" :class="{ 'page-active': activeTab === 'wol' }">
      <header class="md-hdr">
        <span class="md-hdr-title">{{ tt('pcManagement') }}</span>
        <div class="flex-1" />
        <button class="md-settings-btn md-settings-btn-white" @click="openWolEditorFn">
          <svg width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M714.965 128l-85.333 85.333H213.333v597.334h597.334V394.368L896 309.035v544.298A42.667 42.667 0 0 1 853.333 896H170.667A42.667 42.667 0 0 1 128 853.333V170.667A42.667 42.667 0 0 1 170.667 128h544.298z m159.062-38.4l60.373 60.416-392.192 392.192-60.245 0.128-0.086-60.459L874.027 89.6z" /></svg>
          {{ locale === 'cn' ? '编辑' : 'Edit' }}
        </button>
      </header>
      <div v-if="showDebug && wolDebug && sortedWol.length" class="px-4 py-1 text-xs opacity-60" style="color:var(--md-secondary);font-family:monospace;word-break:break-all;position:absolute;top:calc(var(--safe-top) + 56px);left:0;right:0;z-index:5">
        {{ wolDebug }}
      </div>
      <div class="md-scroll-view">
        <div class="md-scroll-content" :class="{ 'pc-content-center': !sortedWol.length }">
          <!-- WOL Hero Card -->
          <div v-if="sortedWol.length" class="md-card md-hero md-hero-purple">
            <div class="md-hero-head">
              <div class="flex-1 min-w-0">
                <div class="md-hero-title">
                  {{ tt('wolDevices') }}
                </div>
                <div class="md-hero-text">
                  {{ tt('wolDesc') }}
                </div>
              </div>
              <button class="md-settings-btn md-settings-btn-green" @click="checkAllWolStatus">
                <svg class="md-refresh-icon" :class="{ 'animate-spin': checkingWol }" width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M128 170.666667l92.330667 92.330666A382.378667 382.378667 0 0 1 512 128c211.754667 0 384 172.288 384 384h-85.333333c0-164.693333-134.016-298.666667-298.666667-298.666667a297.557333 297.557333 0 0 0-231.125333 110.208L384 426.666667H128V170.666667z m768 682.666666v-256h-256l103.125333 103.125334A297.514667 297.514667 0 0 1 512 810.666667c-164.650667 0-298.666667-134.016-298.666667-298.666667H128c0 211.754667 172.245333 384 384 384a382.378667 382.378667 0 0 0 291.669333-134.997333L896 853.333333z" /></svg>
                {{ locale === 'cn' ? '刷新' : 'Refresh' }}
              </button>
            </div>
            <div class="md-hero-metrics">
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolOnlineCount }} / {{ sortedWol.length }}
                </div>
                <div class="md-hero-ml">
                  {{ tt('pcs') }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ wolRouterIps.length ? `${wolOnlineRouterCount} / ${wolRouterIps.length}` : '--' }}
                </div>
                <div class="md-hero-ml">
                  {{ locale === 'cn' ? '路由器' : 'Router' }}
                </div>
              </div>
              <div class="md-hero-metric">
                <div class="md-hero-mv">
                  {{ getWolPathType() === 'tunnel' ? (locale === 'cn' ? '组网' : 'Network') : (locale === 'cn' ? '局域网' : 'LAN') }}
                </div>
                <div class="md-hero-ml">
                  {{ tt('channel') }}
                </div>
              </div>
            </div>
          </div>

          <div v-if="!sortedWol.length" class="pc-empty-state">
            <div class="md-empty">
              <div class="md-empty-ico" aria-hidden="true">
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M7 9h10" /><path d="M7 13h6" /></svg>
              </div>
              <div class="md-empty-text">
                {{ tt('emptyWol') }}
              </div>
            </div>
          </div>
          <div v-if="sortedWol.length" class="pc-list-head">
            <h2>{{ locale === 'cn' ? `设备 (${sortedWol.length})` : `Devices (${sortedWol.length})` }}</h2>
          </div>

          <div
            v-for="(w, i) in sortedWol"
            :key="w.deviceId"
            class="pc-card"
            :style="{ '--pc-i': i }"
            :class="{
              'pc-card-open': !!devicePanel[w.deviceId],
              'pc-card-dim': getWolEffectiveState(w) === 'routerOffline',
            }"
          >
            <article>
              <div
                class="pc-head sl"
                @click="onDeviceHeadClick(w)"
                @contextmenu.prevent="openCommandsPanel(w)"
                @pointerdown="startDeviceLongPress($event, w)"
                @pointermove="moveDeviceLongPress($event)"
                @pointercancel="cancelDeviceLongPress"
                @pointerup="cancelDeviceLongPress"
              >
                <div
                  class="pc-avatar"
                  :class="{ 'pc-avatar-online': getWolEffectiveState(w) === 'online' }"
                  :aria-label="getWolEffectiveState(w) === 'online' ? (locale === 'cn' ? '在线' : 'Online') : undefined"
                  :aria-hidden="getWolEffectiveState(w) === 'online' ? undefined : true"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H3V4h18v12z" /></svg>
                </div>
                <div class="pc-title">
                  <h3 class="pc-name" :title="w.name">
                    {{ w.name }}
                  </h3>
                  <div class="pc-meta">
                    <span class="pc-ip mono">{{ w.ip || tt('noIpConfigured') }}</span>
                    <span v-if="w.status.os" class="pc-os">{{ w.status.os }}</span>
                  </div>
                </div>
                <div class="pc-side">
                  <div
                    v-if="pcHeadMode(w) === 'online'"
                    class="pc-seg"
                    role="group"
                    :aria-label="locale === 'cn' ? `${w.name} 的面板` : `Panels for ${w.name}`"
                  >
                    <button
                      class="pc-seg-btn sl"
                      type="button"
                      :class="{ 'pc-seg-on': devicePanel[w.deviceId] === 'stats' }"
                      :aria-pressed="devicePanel[w.deviceId] === 'stats'"
                      :title="tt('panelStats')"
                      @click.stop="toggleDevicePanel(w, 'stats')"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
                      <span class="pc-seg-label">{{ tt('panelStats') }}</span>
                    </button>
                    <button
                      class="pc-seg-btn sl"
                      type="button"
                      :class="{ 'pc-seg-on': devicePanel[w.deviceId] === 'commands' }"
                      :aria-pressed="devicePanel[w.deviceId] === 'commands'"
                      :title="tt('panelCommands')"
                      @click.stop="toggleDevicePanel(w, 'commands')"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
                      <span class="pc-seg-label">{{ tt('panelCommands') }}</span>
                    </button>
                    <button
                      class="pc-seg-btn sl pc-seg-shut"
                      type="button"
                      :title="tt('shutdown')"
                      :aria-label="`${tt('shutdown')}：${w.name}`"
                      @click.stop="doShutdown(w)"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" /></svg>
                      <span class="pc-seg-label">{{ tt('powerOff') }}</span>
                    </button>
                  </div>
                  <div v-else-if="pcHeadMode(w) === 'wake'" class="pc-seg">
                    <button
                      class="pc-seg-btn sl pc-seg-wake"
                      type="button"
                      :title="tt('wake')"
                      :aria-label="`${tt('wake')}：${w.name}`"
                      @click.stop="doWake(w)"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3c3.87 0 7 3.13 7 7 0 2.42-1.22 4.55-3.08 5.81l-1.15-1.64A4.79 4.79 0 0 0 16 10a4 4 0 1 0-8 0c0 1.29.59 2.44 1.51 3.2l-1.27 1.55A6.98 6.98 0 0 1 5 10c0-3.87 3.13-7 7-7m0 6h2l-3 8v-5H9z" /></svg>
                      <span class="pc-seg-label">{{ tt('powerOn') }}</span>
                    </button>
                  </div>
                  <span
                    v-else
                    class="pc-status"
                    :class="`pc-status-${getWolEffectiveState(w)}`"
                    role="status"
                  >
                    <span class="pc-status-dot" />
                    <span>{{ getWolPhaseLabel(w) }}</span>
                  </span>
                </div>
              </div>

              <div
                :ref="(el) => setPcBodyRef(w.deviceId, el)"
                class="pc-body"
                :class="{ 'pc-body-open': !!devicePanel[w.deviceId] }"
                :data-pc-body="w.deviceId"
                :inert="!devicePanel[w.deviceId]"
                @transitionend="onPcBodyTransitionEnd"
              >
                <div class="pc-body-inner">
                  <div v-if="devicePanel[w.deviceId] === 'commands'" class="pc-cmd-panel">
                    <div class="pc-cmd-head">
                      {{ locale === 'cn' ? `在 ${w.name} 上执行` : `Run on ${w.name}` }}
                    </div>
                    <div v-if="!canRunComputerCommands(w)" class="pc-cmd-note">
                      {{ locale === 'cn' ? '设备未在线，暂不能执行命令' : 'Device is offline, commands unavailable' }}
                    </div>
                    <div v-if="!(w.commands || []).length" class="pc-cmd-note">
                      {{ locale === 'cn' ? '还没有自定义命令' : 'No custom commands yet' }}
                    </div>
                    <button
                      v-for="(command, cIdx) in curCommands(w)"
                      :key="command.id || `${w.deviceId}-${cmdPageIndex(w)}-${cIdx}`"
                      class="pc-cmd-row sl"
                      type="button"
                      :disabled="!canRunComputerCommands(w)"
                      :title="command.command"
                      @click="confirmRunCommand(w, command)"
                    >
                      <span class="pc-cmd-icon" aria-hidden="true">
                        <svg v-if="command.mode === 'LONG_RUNNING'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                        <svg v-else-if="command.mode === 'INTERACTIVE'" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7l-1 2H7v2h10v-2h-2l-1-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m0 14H3V4h18v12" /></svg>
                        <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M9 15H5.9q-.6 0-.888-.537t.063-1.038l7.475-10.75q.25-.35.65-.487t.825.012t.625.525t.15.8L14 10h3.875q.65 0 .913.575t-.163 1.075L10.4 21.5q-.275.325-.675.425t-.775-.075t-.587-.537t-.163-.788z" /></svg>
                      </span>
                      <span class="pc-cmd-text">
                        <span class="pc-cmd-name">{{ command.name }}</span>
                        <small class="mono">{{ command.command }}</small>
                      </span>
                    </button>
                    <div v-if="cmdPagesOf(w).length > 1" class="pc-cmd-pager">
                      <button class="pc-pager-btn sl" type="button" :aria-label="locale === 'cn' ? '上一页' : 'Previous page'" @click.stop="stepCmdPage(w, -1)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
                      </button>
                      <span class="pc-pager-text mono">{{ cmdPageIndex(w) + 1 }} / {{ cmdPagesOf(w).length }}</span>
                      <button class="pc-pager-btn sl" type="button" :aria-label="locale === 'cn' ? '下一页' : 'Next page'" @click.stop="stepCmdPage(w, 1)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                      </button>
                    </div>
                    <div class="pc-cmd-foot">
                      <div class="pc-seg pc-foot-seg" role="group" :aria-label="locale === 'cn' ? `${w.name} 的任务` : `Tasks on ${w.name}`">
                        <button
                          class="pc-seg-btn sl"
                          type="button"
                          :disabled="!canCreateSession(w) || sessionBusy[w.deviceId]"
                          :title="tt('panelSession')"
                          @click.stop="doCreateSession(w)"
                        >
                          <svg v-if="!sessionBusy[w.deviceId]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
                          <svg v-else class="pc-seg-spin" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
                          <span class="pc-seg-label">{{ tt('panelSession') }}</span>
                        </button>
                        <button class="pc-seg-btn sl" type="button" :title="tt('tasksLedger')" @click.stop="openTasksSheet(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 21q-.825 0-1.412-.587T3 19V5q0-.825.588-1.412T5 3h4.2q.325-.9 1.088-1.45T12 1t1.713.55T14.8 3H19q.825 0 1.413.588T21 5v14q0 .825-.587 1.413T19 21zm3-4h5q.425 0 .713-.288T14 16t-.288-.712T13 15H8q-.425 0-.712.288T7 16t.288.713T8 17m0-4h8q.425 0 .713-.288T17 12t-.288-.712T16 11H8q-.425 0-.712.288T7 12t.288.713T8 13m0-4h8q.425 0 .713-.288T17 8t-.288-.712T16 7H8q-.425 0-.712.288T7 8t.288.713T8 9m4.538-4.962q.212-.213.212-.538t-.213-.537T12 2.75t-.537.213t-.213.537t.213.538t.537.212t.538-.213" /></svg>
                          <span class="pc-seg-label">{{ locale === 'cn' ? '后台' : tt('tasksLedger') }}</span>
                        </button>
                        <button class="pc-seg-btn sl" type="button" :title="tt('manageCommands')" @click.stop="openCommandManager(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 21q-.425 0-.712-.288T3 20v-2.425q0-.4.15-.763t.425-.637L16.2 3.575q.3-.275.663-.425t.762-.15t.775.15t.65.45L20.425 5q.3.275.437.65T21 6.4q0 .4-.138.763t-.437.662l-12.6 12.6q-.275.275-.638.425t-.762.15zM17.6 7.8L19 6.4L17.6 5l-1.4 1.4z" /></svg>
                          <span class="pc-seg-label">{{ locale === 'cn' ? '编辑' : tt('manageCommands') }}</span>
                        </button>
                        <button class="pc-seg-btn sl pc-collapse-btn" type="button" :title="locale === 'cn' ? '收起' : 'Collapse'" :aria-label="locale === 'cn' ? '收起' : 'Collapse'" @click.stop="collapseDevicePanel(w)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                  <div v-else-if="devicePanel[w.deviceId] === 'stats'" class="pc-panel">
                    <div class="pc-info">
                      <span>{{ locale === 'cn' ? '系统' : 'System' }} <b>{{ w.status.os || '--' }}</b></span>
                      <span>{{ locale === 'cn' ? '已运行' : 'Uptime' }} <b>{{ formatSystemUptime(w.status.systemUptimeSecs) }}</b></span>
                      <span v-if="showDebug">{{ tt('macLabel') }} <b class="mono">{{ w.mac }}</b></span>
                    </div>

                    <div v-if="getWolEffectiveState(w) !== 'online'" class="pc-offline-state">
                      <svg v-if="isWolBusyState(w)" class="pc-busy-spinner" width="36" height="36" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
                      <svg v-else width="40" height="40" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H3V4h18v12zM8.7 13.3 11 11 8.7 8.7l1.4-1.4L12.4 9.6l2.3-2.3 1.4 1.4-2.3 2.3 2.3 2.3-1.4 1.4-2.3-2.3-2.3 2.3z" /></svg>
                      <p>{{ getWolPhaseLabel(w) }}</p>
                      <button v-if="canWakeDevice(w)" class="pc-tonal-btn pc-power-on" type="button" @click="doWake(w)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" /></svg>
                        {{ tt('wake') }}
                      </button>
                    </div>

                    <div v-else-if="statsLoading[w.deviceId] && !statsHistory[w.deviceId]?.length" class="pc-loading-state">
                      <i class="pi pi-spin pi-spinner" />
                      <span>{{ tt('loadingStats') }}</span>
                    </div>

                    <div v-else-if="statsError[w.deviceId] && !statsHistory[w.deviceId]?.length" class="pc-error-state">
                      <p>{{ statsError[w.deviceId] }}</p>
                      <button class="pc-tonal-btn" type="button" @click="fetchStats(w.deviceId, w.ip, w.agent_port || 32249, w.token?.trim() || '')">
                        {{ tt('retry') }}
                      </button>
                    </div>

                    <div v-else class="pc-metrics">
                      <div v-if="statsError[w.deviceId]" class="pc-inline-error">
                        <span>{{ statsError[w.deviceId] }}</span>
                        <button class="pc-tonal-btn" type="button" @click="fetchStats(w.deviceId, w.ip, w.agent_port || 32249, w.token?.trim() || '')">
                          {{ tt('retry') }}
                        </button>
                      </div>
                      <section class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M15 9H9v6h6V9zm-2 4h-2v-2h2v2zm8-2V9h-2V7c0-1.1-.9-2-2-2h-2V3h-2v2H9V3H7v2H5c-1.1 0-2 .9-2 2v2H1v2h2v2H1v2h2v2c0 1.1.9 2 2 2h2v-2h2v2h2v-2h2v2h2c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2zm-4 6H7V7h10v10z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              CPU
                            </div>
                            <div class="pc-metric-spec" :title="cpuModel(w.deviceId)">
                              {{ cpuModel(w.deviceId) }}<template v-if="cpuCores(w.deviceId)">
                                · {{ cpuCores(w.deviceId) }} {{ locale === 'cn' ? '核' : 'cores' }}
                              </template>
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curCpuPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <CComputerChart
                          :series="cpuChartSeries(w.deviceId)"
                          :max="100"
                          :name="locale === 'cn' ? 'CPU 使用率' : 'CPU usage'"
                          :format="formatChartPercent"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section v-if="hasGPU(w.deviceId)" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M22 9V7h-2V5c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2v-2h-2V9h2zm-4 10H4V5h14v14zM6 13h5v4H6v-4zm6-6h4v3h-4V7zM6 7h5v5H6V7zm6 4h4v6h-4v-6z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              GPU
                            </div>
                            <div class="pc-metric-spec" :title="gpuModel(w.deviceId)">
                              {{ gpuModel(w.deviceId) }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curGpuPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <CComputerChart
                          :series="gpuChartSeries(w.deviceId)"
                          :max="100"
                          :name="locale === 'cn' ? 'GPU 使用率' : 'GPU usage'"
                          :format="formatChartPercent"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3 7h18c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1h-1v2h-2v-2h-3v2h-2v-2H8v2H6v-2H3c-.55 0-1-.45-1-1V8c0-.55.45-1 1-1zm1 2v6h16V9H4zm2 1h2v4H6v-4zm4 0h2v4h-2v-4zm4 0h2v4h-2v-4z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ tt('memoryUsage') }}
                            </div>
                            <div class="pc-metric-spec" :title="memLabel(w.deviceId)">
                              {{ memLabel(w.deviceId) }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ curMemPct(w.deviceId).toFixed(0) }}<small>%</small>
                          </div>
                        </div>
                        <div class="pc-metric-sub">
                          <span>{{ locale === 'cn' ? '已用' : 'Used' }} <b>{{ memUsed(w.deviceId) }}G / {{ memTotal(w.deviceId) }}G</b></span>
                          <span>{{ locale === 'cn' ? '可用' : 'Available' }} <b>{{ Math.max(0, Number(memTotal(w.deviceId)) - Number(memUsed(w.deviceId))).toFixed(1) }}G</b></span>
                        </div>
                        <CComputerChart
                          :series="memGBChartSeries(w.deviceId)"
                          :max="Math.max(0.1, Number(memTotal(w.deviceId)) || 1)"
                          :name="locale === 'cn' ? '内存占用' : 'Memory usage'"
                          :format="formatChartMemory"
                          :area="true"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>

                      <section v-for="dk in diskList(w.deviceId)" :key="`disk-${dk.name}`" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H4V5h16v14zM6 7h5v5H6V7zm6 0h6v2h-6V7zm0 4h6v2h-6v-2z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ tt('disk') }}
                            </div>
                            <div class="pc-metric-spec" :title="dk.model || dk.name">
                              {{ dk.model || dk.name }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ dkTotalPct(w.deviceId, dk) }}<small>%</small>
                          </div>
                        </div>
                        <div class="pc-metric-sub pc-disk-sub">
                          <span>{{ dk.used }}GB / {{ dk.total }}GB</span>
                          <span class="pc-usage-bar"><i :style="{ width: `${dkTotalPct(w.deviceId, dk)}%` }" /></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-1)">{{ locale === 'cn' ? '读取' : 'Read' }} <b>{{ formatSpeedBps(curDiskSpeed(w.deviceId, dk.name).r) }}</b></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-2)">{{ locale === 'cn' ? '写入' : 'Write' }} <b>{{ formatSpeedBps(curDiskSpeed(w.deviceId, dk.name).w) }}</b></span>
                        </div>
                        <CComputerChart
                          :series="diskChartSeries(w.deviceId, dk.name)"
                          :max="diskChartMax(w.deviceId, dk.name)"
                          :name="locale === 'cn' ? '硬盘读写速度' : 'Disk throughput'"
                          :format="formatSpeedBps"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                        <div v-if="dk.parts?.length" class="pc-partitions">
                          <div v-for="part in dk.parts" :key="part.name" class="pc-partition">
                            <span>{{ part.name }}</span>
                            <span class="pc-usage-bar"><i :style="{ width: `${part.pct}%`, background: diskFillColor(part.pct) }" /></span>
                            <span>{{ part.used }}GB / {{ part.total }}GB</span>
                          </div>
                        </div>
                      </section>

                      <section v-for="nc in netList(w.deviceId)" :key="`net-${nc.name}`" class="pc-metric">
                        <div class="pc-metric-head">
                          <span class="pc-metric-icon" aria-hidden="true">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" /></svg>
                          </span>
                          <div class="pc-metric-name">
                            <div class="pc-metric-label">
                              {{ locale === 'cn' ? '网络' : 'Network' }}
                            </div>
                            <div class="pc-metric-spec" :title="nc.desc">
                              {{ nc.desc }}
                            </div>
                          </div>
                          <div class="pc-metric-value">
                            {{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).r) }}
                          </div>
                        </div>
                        <div class="pc-metric-sub">
                          <span class="pc-key" style="--pc-key: var(--pc-series-1)">{{ locale === 'cn' ? '下行' : 'Down' }} <b>{{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).r) }}</b></span>
                          <span class="pc-key" style="--pc-key: var(--pc-series-2)">{{ locale === 'cn' ? '上行' : 'Up' }} <b>{{ formatSpeedBps(curNetSpeed(w.deviceId, nc.name).s) }}</b></span>
                        </div>
                        <CComputerChart
                          :series="netChartSeries(w.deviceId, nc.name)"
                          :max="netChartMax(w.deviceId, nc.name)"
                          :name="locale === 'cn' ? '网络流量' : 'Network traffic'"
                          :format="formatSpeedBps"
                          :x-start-label="historyStartLabel(w.deviceId)"
                          :sample-interval-secs="5"
                          :capacity="STATS_MAX_POINTS"
                          :locale="locale"
                        />
                      </section>
                    </div>

                    <div v-if="showDebug" class="pc-debug-info">
                      {{ w.mac }} · {{ w.router_ip }} · {{ w.interface || 'br-lan' }} · {{ w.agent_port || 32249 }}
                    </div>
                    <div class="pc-collapse-row">
                      <button class="pc-tonal-btn" type="button" @click="collapseDevicePanel(w)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                        <span>{{ locale === 'cn' ? '收起' : 'Collapse' }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
</template>



