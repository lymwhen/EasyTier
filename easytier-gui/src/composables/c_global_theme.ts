import { ref, watch } from 'vue'

export type Theme = 'light' | 'dark'

export function resolveTheme(themeMode: string): Theme {
  const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolvedDark = themeMode === 'dark' || (themeMode === 'auto' && sysDark)
  return resolvedDark ? 'dark' : 'light'
}

export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.classList.toggle('app-dark', theme !== 'light')

  const w = window as any
  if (w._easytier_theme) {
    w._easytier_theme.setStatusBarStyle(theme !== 'light')
  }
}

// --- fork shell state (结构调整 A3a 自 home.vue 外置，行为一致) ---
export const themeMode = ref(localStorage.getItem('themeMode') || 'auto')

export function applyStoredTheme() {
  applyTheme(resolveTheme(themeMode.value))
}

watch(themeMode, () => {
  localStorage.setItem('themeMode', themeMode.value)
  applyStoredTheme()
})

// Follow system dark mode changes
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode.value === 'auto')
      applyStoredTheme()
  })
}

// 模板写入专用 setter（script-setup 导入 ref 在模板中只读）
export function setThemeMode(v: string) {
  themeMode.value = v
}
