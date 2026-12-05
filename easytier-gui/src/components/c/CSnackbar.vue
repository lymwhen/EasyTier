<script setup lang="ts">
import { snackMsg, snackShow, snackType } from '~/composables/c_global_snack'
</script>

<template>
    <div v-if="snackShow" class="md-snackbar" :class="`md-snack-${snackType}`">
      <span class="md-snack-indicator" aria-hidden="true" />
      <span class="md-snack-message">{{ snackMsg }}</span>
    </div>
</template>

<style scoped>
.md-snackbar {
  position: fixed;
  bottom: calc(var(--safe-bottom) + 80px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 0.84rem;
  font-weight: 600;
  background: var(--ink);
  color: var(--bg);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
  z-index: 999;
  animation: md-snack-in 0.25s ease-out;
  width: max-content;
  max-width: min(88vw, 560px);
}
.md-snack-message {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.md-snack-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: currentColor;
  opacity: 0.82;
}
.md-snack-progress .md-snack-indicator {
  animation: md-snack-pulse 1.1s ease-in-out infinite;
}
.md-snack-success {
  background: #18794e;
  color: #fff;
}
.md-snack-error {
  background: #b3261e;
  color: #fff;
}
.md-snack-info,
.md-snack-progress {
  background: var(--ink);
  color: var(--bg);
}
</style>
