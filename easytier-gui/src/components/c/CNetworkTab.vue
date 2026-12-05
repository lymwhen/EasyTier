<script setup lang="ts">
// CNetworkTab（A4 视图拆分自 home.vue 外置）。依赖 home 全局块共享骨架样式。
import { locale, tt } from '~/composables/c_common_i18n'
import { activeTab, showDebug } from '~/composables/c_global_tabs'
import { TRAFFIC_DOWN_COLOR, TRAFFIC_MAX_POINTS, TRAFFIC_UP_COLOR, buildDetail, confirmDeleteNet, connectBounce, costCls, costLabel, doConnectWithBounce, doDisconnect, formatBytes, formatXLabel, natLabel, netConnecting, netDiscovering, netExpanded, netIfaceIpv4, netIfaceIpv6, netIndex, netLoading, netName, netPeerInlineIp, netPeerTitle, netPeerVersion, netPeers, netRunning, netSelfIp, netSelfNat, netServers, netTrafficSpeed, networks, openAddNet, openNetEditor, peerKey, peerPrefixes, peerProtocols, qualityText, setShowSwitchMenu, showSwitchMenu, sortedPeers, sortedServers, switchToNet, trafficChartMax, trafficChartSeries, trafficHistory } from '~/composables/c_net_tab'
import { formatSpeedBps } from '~/composables/c_pc_devices'
</script>

<template>
    <div v-show="activeTab === 'net'" class="md-page md-page-bg" :class="{ 'page-active': activeTab === 'net' }">
      <header class="md-hdr">
        <template v-if="netRunning">
          <span class="md-hdr-title">{{ locale === 'cn' ? '组网' : 'Network' }}</span>
          <div class="flex-1" />
          <button class="md-settings-btn md-settings-btn-red" @click="doDisconnect">
            <svg width="18" height="18" viewBox="0 0 1024 1024" fill="currentColor"><path d="M797.248 111.936a210.944 210.944 0 0 1 114.816 114.816c10.624 25.728 16 53.312 15.936 81.216a210.624 210.624 0 0 1-61.888 150.016L744.32 580.48a11.264 11.264 0 0 1-8.256 3.328 11.2 11.2 0 0 1-8.256-3.328l-56.768-56.768a11.264 11.264 0 0 1-3.392-8.32 11.264 11.264 0 0 1 3.392-8.192l122.24-122.24a109.12 109.12 0 0 0-118.848-177.792 108.288 108.288 0 0 0-35.392 23.68L517.12 353.088a11.392 11.392 0 0 1-8.256 3.328 11.52 11.52 0 0 1-8.256-3.328l-56.768-56.832a11.456 11.456 0 0 1 0-16.128l122.176-122.24a210.88 210.88 0 0 1 150.016-61.888c27.84-0.128 55.488 5.312 81.28 15.936zM299.584 217.664a31.04 31.04 0 0 0-44.224 0l-36.224 36.096a31.168 31.168 0 0 0-6.784 34.24 31.36 31.36 0 0 0 6.784 10.24l488.384 488.32a30.976 30.976 0 0 0 34.24 6.848 30.912 30.912 0 0 0 10.176-6.848l36.16-36.16a31.36 31.36 0 0 0 0-44.416l-488.512-488.32z m224 451.136a11.2 11.2 0 0 0-8.32-3.392 11.328 11.328 0 0 0-8.192 3.392l-122.24 122.24a108.352 108.352 0 0 1-76.992 31.808 108.16 108.16 0 0 1-77.12-31.872 109.184 109.184 0 0 1 0-154.176l122.688-122.048a11.392 11.392 0 0 0 3.328-8.32 11.52 11.52 0 0 0-3.328-8.192L296.576 441.6a11.52 11.52 0 0 0-8.256-3.328 11.392 11.392 0 0 0-8.192 3.328l-122.24 122.24a210.752 210.752 0 0 0-61.888 150.016 210.496 210.496 0 0 0 61.888 150.016 210.368 210.368 0 0 0 150.016 61.888 210.752 210.752 0 0 0 150.08-61.888l122.176-122.24a11.52 11.52 0 0 0 0-16.192l-56.576-56.704z" /></svg>
            {{ tt('disconnect') }}
          </button>
        </template>
        <template v-else>
          <div class="flex-1 flex items-center gap-2 min-w-0">
            <span class="md-hdr-title truncate">{{ netName() }}</span>
            <span v-if="netConnecting" class="md-dot md-dot-on flex-shrink-0 ml-2 animate-pulse" />
            <span v-if="netConnecting" class="md-connected-text">{{ tt('connecting') }}</span>
          </div>
          <button class="md-hdr-btn md-hdr-btn-glass" :title="tt('editConfig')" @click="openNetEditor">
            <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M714.965 128l-85.333 85.333H213.333v597.334h597.334V394.368L896 309.035v544.298A42.667 42.667 0 0 1 853.333 896H170.667A42.667 42.667 0 0 1 128 853.333V170.667A42.667 42.667 0 0 1 170.667 128h544.298z m159.062-38.4l60.373 60.416-392.192 392.192-60.245 0.128-0.086-60.459L874.027 89.6z" /></svg>
          </button>
          <div style="position:relative">
            <button class="md-hdr-btn md-hdr-btn-glass md-switch-btn" :title="tt('switchNetwork')" @click.stop="setShowSwitchMenu(!showSwitchMenu)">
              <svg width="20" height="20" viewBox="0 0 1024 1024" fill="currentColor"><path d="M900.4 424.87c19.47 0 37.03-11.73 44.49-29.73 7.46-17.98 3.33-38.7-10.43-52.48L713.97 122.19c-7.3-7.3-19.12-7.3-26.42 0l-41.69 41.69c-7.3 7.3-7.3 19.13 0 26.42l138.28 138.27H86.32c-10.19 0-18.46 8.26-18.46 18.46v59.39c0 10.19 8.26 18.46 18.46 18.46H900.4zM937.65 598.72H123.8c-19.47 0-37.03 11.73-44.49 29.73-7.46 17.98-3.33 38.7 10.43 52.48l220.49 220.48c7.3 7.3 19.12 7.3 26.42 0l41.69-41.69c7.3-7.3 7.3-19.13 0-26.42L240.06 695.02h697.59c10.32 0 18.68-8.37 18.68-18.68v-58.93c0-10.32-8.36-18.69-18.68-18.69z" /></svg>
            </button>
            <div v-if="showSwitchMenu" class="md-switch-menu" @click.stop>
              <div class="md-sw-accent" @click="openAddNet">
                <span class="md-sw-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" /></svg></span>
                <span class="md-sw-label">{{ tt('addNetwork') }}</span>
              </div>
              <template v-if="networks.length">
                <div class="md-sw-divider" />
                <div class="md-sw-list">
                  <div v-for="(n, i) in networks" :key="n.config.instance_id" class="md-sw-item" :class="{ 'md-sw-item-on': i === netIndex }" @click="switchToNet(i)">
                    <span class="md-sw-ico" aria-hidden="true">
                      <svg v-if="i === netIndex" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" /></svg>
                    </span>
                    <span class="md-sw-label">{{ (n.config as any).instance_name || n.config.network_name || tt('unnamed') }}</span>
                    <button class="md-sw-del" :title="tt('delete')" @click.stop="confirmDeleteNet(i, $event)">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41l5.59 5.59L5 17.59 6.41 19l5.59-5.59L17.59 19 19 17.59 13.41 12z" /></svg>
                    </button>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </template>
      </header>

      <!-- No networks configured -->
      <div v-if="!networks.length && !netRunning && !netConnecting" class="md-scroll-view" style="display:flex;align-items:center;justify-content:center">
        <div class="md-empty">
          <div class="md-empty-ico" aria-hidden="true">
            <svg width="44" height="44" viewBox="-4 -4 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></svg>
          </div>
          <div class="md-empty-text">
            {{ tt('emptyNet') }}
          </div>
        </div>
      </div>

      <!-- Connect button (disconnected / connecting) -->
      <div v-if="(networks.length && !netRunning && !netConnecting) || (netConnecting && !netRunning)" class="md-scroll-view" style="display:flex;align-items:center;justify-content:center">
        <button class="md-connect-btn" :class="{ 'md-connect-btn-bounce': connectBounce, 'md-connect-btn-loading': netConnecting && !netRunning }" :disabled="netConnecting" @click="doConnectWithBounce">
          <div class="md-connect-ico">
            <svg class="md-connect-icon" :class="{ 'ico-hidden': netConnecting }" width="32" height="32" viewBox="0 0 1024 1024" fill="currentColor"><path d="M594.6 716.6a10.68 10.68 0 0 0-15 0l-154.9 154.9c-71.75 71.67-192.79 79.35-272 0-79.35-79.35-71.67-200.25 0-272l154.9-154.9a10.68 10.68 0 0 0 0-15.07l-53.02-53.1a10.68 10.68 0 0 0-15.07 0L84.62 531.41a288.23 288.23 0 0 0 0 407.96 288.3 288.3 0 0 0 407.96 0l154.9-154.9a10.68 10.68 0 0 0 0-15.07l-52.8-52.8z m344.84-631.97a288.16 288.16 0 0 0-407.96 0l-155.05 154.9a10.68 10.68 0 0 0 0 15.07l52.95 52.95a10.68 10.68 0 0 0 15 0l154.97-154.98c71.67-71.67 192.79-79.28 271.92 0 79.35 79.35 71.75 200.32 0 272.07L716.37 579.46a10.68 10.68 0 0 0 0 15.07l53.1 53.02a10.68 10.68 0 0 0 15.07 0l154.9-154.9a288.67 288.67 0 0 0 0-408.1zM642.8 325.82a10.68 10.68 0 0 0-15.07 0L325.75 627.66a10.68 10.68 0 0 0 0 15.07l52.8 52.8a10.68 10.68 0 0 0 15.07 0l301.84-301.9a10.68 10.68 0 0 0 0-15.07l-52.66-52.73z" /></svg>
            <svg class="animate-spin" :class="{ 'ico-hidden': !netConnecting }" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z" /></svg>
          </div>
          <span>{{ netConnecting ? tt('connecting') : tt('connect') }}</span>
        </button>
      </div>

      <!-- Connected -->
      <template v-if="netRunning">
        <div class="md-scroll-view">
          <div class="md-scroll-content">
            <!-- Network Hero Card (integrates connection info + green accent) -->
            <div class="md-card md-hero md-hero-connected">
              <div class="md-hero-head">
                <div class="flex-1 min-w-0">
                  <div class="md-hero-title">
                    {{ netName() }}
                  </div>
                  <div class="md-hero-conn-info">
                    <span class="md-hero-ip">{{ netSelfIp || '...' }}</span>
                  </div>
                </div>
                <div class="md-hero-head-right">
                  <span v-if="natLabel(netSelfNat).text" class="md-chip md-chip-nat" :class="natLabel(netSelfNat).cls">{{ natLabel(netSelfNat).text }}</span>
                  <span class="md-status-pill"><span class="md-status-dot" />{{ tt('connected') }}</span>
                </div>
              </div>
              <div v-if="showDebug && (netIfaceIpv4.length || netIfaceIpv6.length)" class="md-hero-iface">
                <div v-for="ip in netIfaceIpv4" :key="`v4-${ip}`" class="md-hero-iface-row">
                  {{ ip }}
                </div>
                <div v-for="ip in netIfaceIpv6" :key="`v6-${ip}`" class="md-hero-iface-row">
                  {{ ip }}
                </div>
              </div>
              <div class="md-hero-metrics">
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netPeers.length }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '节点' : 'Peers' }}
                  </div>
                </div>
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netServers.length }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '服务器' : 'Servers' }}
                  </div>
                </div>
                <div class="md-hero-metric">
                  <div class="md-hero-mv">
                    {{ netTrafficSpeed.totalBytes ? formatBytes(netTrafficSpeed.totalBytes) : '--' }}
                  </div>
                  <div class="md-hero-ml">
                    {{ locale === 'cn' ? '流量' : 'Traffic' }}
                  </div>
                </div>
              </div>
            </div>

            <!-- Traffic Chart -->
            <div v-if="trafficHistory.length" class="md-card md-traffic-card">
              <div class="md-traffic-hdr">
                <div class="md-traffic-total">
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_UP_COLOR }">&#8593; {{ netTrafficSpeed.upTotal }}</span>
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_DOWN_COLOR }">&#8595; {{ netTrafficSpeed.downTotal }}</span>
                </div>
                <div class="md-traffic-current">
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_UP_COLOR }">&#8593; {{ netTrafficSpeed.up || '--' }}</span>
                  <span class="md-traffic-label" :style="{ color: TRAFFIC_DOWN_COLOR }">&#8595; {{ netTrafficSpeed.down || '--' }}</span>
                </div>
              </div>
              <CComputerChart
                :series="trafficChartSeries()"
                :max="trafficChartMax()"
                :name="locale === 'cn' ? '组网流量' : 'Network traffic'"
                :format="formatSpeedBps"
                :area="false"
                :x-start-label="formatXLabel(trafficHistory.length, 0)"
                :sample-interval-secs="3"
                :capacity="TRAFFIC_MAX_POINTS"
                :locale="locale"
              />
            </div>

            <!-- Network Devices -->
            <div v-if="netPeers.length" class="md-section">
              <div class="md-sec-hdr">
                <span class="md-sec-title">{{ tt('networkDevices') }} ({{ netPeers.length }})</span>
              </div>
              <article
                v-for="(p, pi) in sortedPeers"
                :key="peerKey(p)"
                class="net-peer-card"
                :class="{ 'net-peer-card-open': netExpanded[peerKey(p)] }"
                :style="{ '--card-i': pi + 2 }"
                role="button"
                tabindex="0"
                :aria-expanded="!!netExpanded[peerKey(p)]"
                @click="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.enter.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.space.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
              >
                <div class="net-peer-main">
                  <div class="net-peer-avatar" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21l3.5-4.36c-.9-.56-1.94-.9-3.5-.9s-2.6.34-3.5.9L12 21zm0-8c1.8 0 3.4.72 4.6 1.88l1.4-1.76C16.9 11.9 14.6 11 12 11s-4.9.9-6 2.12l1.4 1.76C8.6 13.72 10.2 13 12 13zm0-5c3.03 0 5.78 1.21 7.78 3.17l1.42-1.76C18.22 7.22 15.32 6 12 6S5.78 7.22 2.8 9.41l1.42 1.76C6.22 9.21 8.97 8 12 8z" /></svg>
                  </div>
                  <div class="net-peer-body">
                    <div class="net-peer-row">
                      <div class="net-peer-title">
                        <span class="net-peer-name" :title="netPeerTitle(p, false)">{{ netPeerTitle(p, false) }}</span>
                        <template v-if="netPeerInlineIp(p)">
                          <span class="net-peer-dot" aria-hidden="true">·</span>
                          <span class="net-peer-ip mono">{{ netPeerInlineIp(p) }}</span>
                        </template>
                      </div>
                      <span v-if="buildDetail(p).lat" class="net-peer-ping">{{ qualityText(buildDetail(p).lat, buildDetail(p).loss) }}</span>
                      <span v-else class="net-peer-ping net-peer-ping-muted">--</span>
                    </div>
                    <div class="net-peer-row net-peer-row-bottom">
                      <div class="net-peer-left">
                        <span v-if="natLabel(p.route?.stun_info).text" class="md-chip md-chip-nat" :class="natLabel(p.route?.stun_info).cls">{{ natLabel(p.route?.stun_info).text }}</span>
                        <span v-for="px in peerPrefixes(p)" :key="px" class="md-chip md-chip-prefix">{{ px }}</span>
                        <span v-if="peerProtocols(p)" class="md-chip md-chip-proto">{{ peerProtocols(p) }}</span>
                      </div>
                      <span class="md-rt" :class="costCls(p.route?.cost)">{{ costLabel(p.route?.cost) }}</span>
                    </div>
                  </div>
                </div>
                <div class="net-peer-expand" :inert="!netExpanded[peerKey(p)]">
                  <div class="net-peer-expand-inner">
                    <div class="net-peer-info">
                      <span v-if="buildDetail(p).up" class="net-flow-up">&#8593; <b class="mono">{{ buildDetail(p).up }}</b></span>
                      <span v-if="buildDetail(p).down" class="net-flow-down">&#8595; <b class="mono">{{ buildDetail(p).down }}</b></span>
                      <span>{{ tt('version') }} <b class="mono">{{ netPeerVersion(p) }}</b></span>
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <!-- Servers -->
            <div v-if="netServers.length" class="md-section">
              <div class="md-sec-hdr">
                <span class="md-sec-title">{{ tt('servers') }} ({{ netServers.length }})</span>
              </div>
              <article
                v-for="(p, si) in sortedServers"
                :key="peerKey(p)"
                class="net-peer-card net-peer-card-server"
                :class="{ 'net-peer-card-open': netExpanded[peerKey(p)] }"
                :style="{ '--card-i': si + 2 }"
                role="button"
                tabindex="0"
                :aria-expanded="!!netExpanded[peerKey(p)]"
                @click="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.enter.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
                @keydown.space.prevent="netExpanded[peerKey(p)] = !netExpanded[peerKey(p)]"
              >
                <div class="net-peer-main">
                  <div class="net-peer-avatar" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 6q-.625 0-1.062.438T6 7.5t.438 1.063T7.5 9t1.063-.437T9 7.5t-.437-1.062T7.5 6m0 10q-.625 0-1.062.438T6 17.5t.438 1.063T7.5 19t1.063-.437T9 17.5t-.437-1.062T7.5 16M4 3h16q.425 0 .713.288T21 4v7q0 .425-.288.713T20 12H4q-.425 0-.712-.288T3 11V4q0-.425.288-.712T4 3m0 10h16q.425 0 .713.288T21 14v7q0 .425-.288.713T20 22H4q-.425 0-.712-.288T3 21v-7q0-.425.288-.712T4 13" /></svg>
                  </div>
                  <div class="net-peer-body">
                    <div class="net-peer-row">
                      <span class="net-peer-name" :title="netPeerTitle(p, true)">{{ netPeerTitle(p, true) }}</span>
                      <span v-if="buildDetail(p).lat" class="net-peer-ping">{{ qualityText(buildDetail(p).lat, buildDetail(p).loss) }}</span>
                      <span v-else class="net-peer-ping net-peer-ping-muted">--</span>
                    </div>
                    <div class="net-peer-row net-peer-row-bottom">
                      <div class="net-peer-left">
                        <span v-if="natLabel(p.route?.stun_info).text" class="md-chip md-chip-nat" :class="natLabel(p.route?.stun_info).cls">{{ natLabel(p.route?.stun_info).text }}</span>
                        <span v-for="px in peerPrefixes(p)" :key="px" class="md-chip md-chip-prefix">{{ px }}</span>
                        <span v-if="peerProtocols(p)" class="md-chip md-chip-proto">{{ peerProtocols(p) }}</span>
                      </div>
                      <span class="md-rt" :class="costCls(p.route?.cost)">{{ costLabel(p.route?.cost) }}</span>
                    </div>
                  </div>
                </div>
                <div class="net-peer-expand" :inert="!netExpanded[peerKey(p)]">
                  <div class="net-peer-expand-inner">
                    <div class="net-peer-info">
                      <span v-if="buildDetail(p).up" class="net-flow-up">&#8593; <b class="mono">{{ buildDetail(p).up }}</b></span>
                      <span v-if="buildDetail(p).down" class="net-flow-down">&#8595; <b class="mono">{{ buildDetail(p).down }}</b></span>
                      <span>{{ tt('version') }} <b class="mono">{{ netPeerVersion(p) }}</b></span>
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <div v-if="!netPeers.length && !netServers.length" class="flex flex-col items-center justify-center py-12 gap-3 opacity-50">
              <template v-if="netDiscovering || netLoading">
                <i class="pi pi-spin pi-spinner text-xl md-text-muted" /><div class="text-base md-text-muted">
                  {{ tt('discoveringPeers') }}
                </div>
              </template>
              <template v-else>
                <div class="text-base md-text-muted">
                  {{ tt('noPeersConnected') }}
                </div>
              </template>
            </div>
          </div>
        </div>
      </template>
    </div>
</template>



